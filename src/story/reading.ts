import { closeRoad } from "./road";
import { isCarried } from "./places";
import { arrive, waitingAt } from "./trips";
import { newDay } from "./quests";
import { atEntry } from "./progress";
import { survivors } from "./party";
import { enterScene, startingMemory, writeRecap } from "./notes";
import type { SavedStory, Story, StoryLine } from "./schema";
import { died, sceneDestination } from "./reactions";
import { displayedPosition, pinDisplayed } from "./pins";

function enter(story: Story, save: SavedStory, previousChapter?: string, from?: string): SavedStory {
  save = closeRoad(save);
  const scene = currentScene(story, save);
  if (from && scene.at && save.place && scene.at !== save.place && !isCarried(scene)) {
    const { tried, ...stop } = save;
    return { ...stop, after: from };
  }
  save = arrive(story, save, scene);
  const entered = enterScene(story, save);
  const gone = [...save.quest_log.flatMap(q => q.dead), ...save.battles.flatMap(b => b.told ? b.dead.filter(id => b.lineup.includes(id)) : [])];
  const present = gone.length ? { ...entered, party: survivors(entered.party, gone) } : entered;
  const resting = save.resting.filter(r => present.party.some(m => m.character === r.character));
  const next = atEntry(story, save, { ...present, resting }, previousChapter);
  const setups = next.setups.map(row => (row.worn || row.locked) && !next.party.some(m => m.character === row.character)
    ? { ...row, worn: undefined, locked: undefined } : row);
  const chapter = currentScene(story, next).chapter;
  const quests = next.quests.chapter === chapter ? next.quests :
    { ...next.quests, chapter, board: next.quests.board.filter(o => o.quest === next.quests.pinned) };
  const { tried, ...arrived } = next;
  return { ...arrived, setups, quests };
}

export function startStory(story: Story, now: string, mode: SavedStory["mode"] = "standard", story_mode = false,
  storyteller: SavedStory["storyteller"] = "dawn"): SavedStory {
  return enterStoryScene(story, {
    ...startingMemory(story), ...newDay(story.id,now), gear: [],
    schema_version: "1.19", gold: 0, storyteller, requests: [], mode_changed: false, story_mode, resting: [], rest_days: [], progress: [], mode, setups: [], party: story.party ?? [], bag: story.bag ?? [],
    pins: [], attempted_pins: [], battles: [], story_id: story.id, scene_id: story.start,
    line_index: 0, choices: [], finished: false, updated_at: now,
  });
}

export function currentScene(story: Story, save: SavedStory) {
  return story.scenes.find(scene => scene.id === save.scene_id)!;
}

// The map follows scene_id immediately. The text and chapter stay with the reader.
export function readScene(story: Story, save: SavedStory) {
  return story.scenes.find(s => s.id === (save.after ?? save.scene_id))!;
}

export function currentLine(story: Story, save: SavedStory): StoryLine | null {
  const at = displayedPosition(story, save);
  return at ? currentScene(story, save).lines[at.line_index] : null;
}

export function earlierLines(story: Story, save: SavedStory): StoryLine[] {
  const { lines, id } = readScene(story, save);
  const at = displayedPosition(story, save);
  const history = lines.slice(0, at?.line_index ?? lines.length).filter(line => !died(save, line.speaker));
  const last = save.choices.at(-1);
  if (last) {
    const next = story.scenes.find(scene => scene.id === last.scene_id)?.next;
    if (next?.type === "choices") {
      const choice = next.choices.find(option => option.id === last.choice_id);
      if (choice?.goto === id) {
        history.unshift({ speaker: "char_player", expression: "neutral", text: choice.text });
      }
    }
  }
  return history;
}

export function visibleChoices(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return !save.after && next.type === "choices" && save.line_index === lines.length ? next.choices : [];
}

export function ending(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  return save.finished && next.type === "end" ? next.ending : null;
}

// A read position is always a file index. Never pin a line on the way past it.
function settle(story: Story, save: SavedStory): SavedStory {
  const seen = new Set<string>();
  while (!save.after) {
    const { id, lines, next, chapter } = currentScene(story, save);
    let index = save.line_index;
    while (index < lines.length && died(save, lines[index].speaker)) index++;
    if (index < lines.length) return pinDisplayed(story, { ...save, line_index: index }, true);
    if (next.type === "goto") {
      // A silent loop can still end if a one-time party change opens another route.
      const key = JSON.stringify([id, save.remembered.length]);
      if (seen.has(key)) return { ...save, line_index: 0 };
      seen.add(key);
      const target = sceneDestination(next.scene, save);
      save = enter(story, { ...save, scene_id: target, line_index: 0 }, chapter, id);
      continue;
    }
    const card = { ...save, line_index: index, finished: next.type === "end" };
    if ((next.type === "end" || next.type === "chapter_end") && next.recap)
      return writeRecap(card, next.recap, true);
    return card;
  }
  return save;
}

export function enterStoryScene(story: Story, save: SavedStory, previousChapter?: string, from?: string) {
  return settle(story, enter(story, save, previousChapter, from));
}

// Arrival alone is not entry. Only opening the reader commits the new scene.
export function openStory(story: Story, save: SavedStory): SavedStory {
  save = closeRoad(save);
  if (!save.after || waitingAt(story, save)) return save;
  const { after, ...ready } = save;
  return enterStoryScene(story, ready, readScene(story, save).chapter);
}

// A quest can take the current speaker away while the reader is closed.
export function resumeReading(story: Story, save: SavedStory) {
  if (save.after || waitingAt(story, save)) return save;
  const line = currentScene(story, save).lines[save.line_index];
  return line && died(save, line.speaker) ? settle(story, save) : save;
}

export function advance(story: Story, save: SavedStory, now: string): SavedStory {
  if (save.after || waitingAt(story, save)) return save;
  const at = displayedPosition(story, save);
  if (!at) return resumeReading(story, save);
  if (save.line_index >= currentScene(story, save).lines.length) return save;
  return settle(story, { ...closeRoad(save), line_index: at.line_index + 1, updated_at: now });
}

export function chapterCard(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  if (save.after || waitingAt(story, save) || next.type !== "chapter_end" || save.line_index !== lines.length) return;
  return save.recaps.find(r => r.chapter === next.recap.chapter) ?? next.recap;
}

export function nextChapter(story: Story, save: SavedStory, now: string) {
  const { next, chapter } = currentScene(story, save);
  if (save.after || waitingAt(story, save) || next.type !== "chapter_end" || !chapterCard(story, save)) return save;
  const scene_id = sceneDestination(next.scene, save);
  return enterStoryScene(story, { ...save, scene_id, line_index: 0, updated_at: now }, chapter, save.scene_id);
}

export function choose(story: Story, save: SavedStory, id: string, now: string): SavedStory {
  if (save.after || waitingAt(story, save)) return save;
  const choice = visibleChoices(story, save).find(option => option.id === id);
  if (!choice) return save;
  return enterStoryScene(story, {
    ...save, scene_id: choice.goto, line_index: 0, updated_at: now,
    choices: [...save.choices, { scene_id: save.scene_id, choice_id: id }],
  }, currentScene(story, save).chapter, save.scene_id);
}

export function endingRecap(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  if (!save.finished || next.type !== "end") return undefined;
  return save.recaps.find(r => r.chapter === next.recap?.chapter);
}

export function pendingBattle(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return !save.after && !waitingAt(story, save) && next.type === "battle" && save.line_index === lines.length && !save.finished ? next : null;
}
