import { enterScene, startingMemory, writeRecap } from "./notes";
import type { BattleState } from "../engine/core/battleState";
import type { BattleSummary } from "../translate/battleSummary";
import battles from "../../data/battles/index.json";
import type { BattleInstruction, SavedStory, Story, StoryLine } from "./schema";

import { pinDisplayed, pinsFit } from "./pins";

function enter(story: Story, save: SavedStory) {
  return pinDisplayed(story, enterScene(story, save), true);
}

export function startStory(story: Story, now: string): SavedStory {
  return enter(story, {
    ...startingMemory(story), schema_version: "1.5", bag: story.bag ?? [],
    pins: [], attempted_pins: [], battles: [], story_id: story.id, scene_id: story.start,
    line_index: 0, choices: [], finished: false, updated_at: now,
  });
}

export function currentScene(story: Story, save: SavedStory) {
  return story.scenes.find(scene => scene.id === save.scene_id)!;
}

// One past the last line denotes a prompt, battle or end card.
export function currentLine(story: Story, save: SavedStory): StoryLine | null {
  if (save.finished || pendingBattle(story, save)) return null;
  const { lines } = currentScene(story, save);
  return lines[save.line_index] ?? lines.at(-1)!;
}

export function earlierLines(story: Story, save: SavedStory): StoryLine[] {
  const { lines } = currentScene(story, save);
  const count = save.finished || pendingBattle(story, save) ? lines.length : Math.min(save.line_index, lines.length - 1);
  const history = lines.slice(0, count);
  const last = save.choices.at(-1);
  if (last) {
    const next = story.scenes.find(scene => scene.id === last.scene_id)?.next;
    if (next?.type === "choices") {
      const choice = next.choices.find(option => option.id === last.choice_id);
      if (choice?.goto === save.scene_id) {
        history.unshift({ speaker: "char_player", expression: "neutral", text: choice.text });
      }
    }
  }
  return history;
}

export function visibleChoices(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return next.type === "choices" && save.line_index === lines.length ? next.choices : [];
}

export function ending(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  return save.finished && next.type === "end" ? next.ending : null;
}

export function advance(story: Story, save: SavedStory, now: string): SavedStory {
  const { lines, next } = currentScene(story, save);
  if (save.line_index >= lines.length) return save;
  const index = save.line_index + 1;
  if (index === lines.length && next.type === "goto") {
    return enter(story, { ...save, scene_id: next.scene, line_index: 0, updated_at: now });
  }
  const advanced = {
    ...save, line_index: index, updated_at: now,
    finished: index === lines.length && next.type === "end",
  };
  if (advanced.finished && next.type === "end" && next.recap) return writeRecap(advanced, next.recap, true);
  return pinDisplayed(story, advanced, true);
}

export function choose(story: Story, save: SavedStory, id: string, now: string): SavedStory {
  const choice = visibleChoices(story, save).find(option => option.id === id);
  if (!choice) return save;
  return enter(story, {
    ...save, scene_id: choice.goto, line_index: 0, updated_at: now,
    choices: [...save.choices, { scene_id: save.scene_id, choice_id: id }],
  });
}

export function endingRecap(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  if (!save.finished || next.type !== "end") return undefined;
  return save.recaps.find(r => r.chapter === next.recap?.chapter);
}

export function pendingBattle(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return next.type === "battle" && save.line_index === lines.length && !save.finished ? next : null;
}

// A retry or return to the card always starts from the unspent saved bag.
export function startStoryFight(initial: BattleState, save: SavedStory): BattleState {
  return { ...initial, bag: save.bag };
}

function destination(route: BattleInstruction["victory"], fallen: string[]) {
  if (typeof route === "string") return route;
  return route.find(entry => !entry.if_fallen || fallen.includes(entry.if_fallen))!.goto;
}

export function continueStory(
  story: Story, save: SavedStory, summary: Pick<BattleSummary, "outcome" | "turns" | "unit_fates"> & { items_left?: SavedStory["bag"] }, now: string,
): SavedStory {
  const battle = pendingBattle(story, save);
  if (!battle) return save;
  const { outcome, turns, unit_fates } = summary;
  const fallen = [...new Set(Object.entries(battle.cast ?? {})
    .filter(([unit]) => unit_fates[unit] === "dead").map(([, character]) => character))];
  const title = battles.find(entry => entry.id === battle.battle)!.title;
  const chapter = battle.chapter;
  const notes = save.notes.map(note => {
    if (!chapter || note.kind !== "person" || !note.character_id || !fallen.includes(note.character_id)) return note;
    const line = { chapter, text: `Was struck down in the battle at ${title}.` };
    return { ...note, history: [line, ...note.history] };
  });
  return enter(story, {
    ...save, notes, bag: summary.items_left ?? save.bag, scene_id: destination(battle[outcome], fallen), line_index: 0, updated_at: now,
    battles: [...save.battles, { scene_id: save.scene_id, outcome, turns, fallen }],
  });
}

// The scene determines which history to consume. Only jumps can loop without consuming a record.
export function fitsStory(story: Story, save: SavedStory) {
  if (save.story_id !== story.id || !pinsFit(story, save)) return false;
  const scenes = new Map(story.scenes.map(scene => [scene.id, scene]));
  if (save.remembered.some(id => !scenes.has(id))) return false;
  for (const note of save.notes) {
    if (save.deleted.includes(note.id)) return false;
    if (note.kind === "person" && note.character_id &&
        !story.characters.some(c => c.id === note.character_id)) return false;
  }
  let id = story.start;
  let choices = 0;
  let battles = 0;
  const jumps = new Set<string>();
  while (id !== save.scene_id || choices < save.choices.length || battles < save.battles.length) {
    const next = scenes.get(id)?.next;
    if (!next || next.type === "end") return false;
    if (next.type === "goto") {
      if (jumps.has(id)) return false;
      jumps.add(id);
      id = next.scene;
      continue;
    }
    jumps.clear();
    if (next.type === "battle") {
      const record = save.battles[battles++];
      if (record?.scene_id !== id) return false;
      const cast = Object.values(next.cast ?? {});
      if (record.fallen.some(character => !cast.includes(character))) return false;
      id = destination(next[record.outcome], record.fallen);
    } else {
      const record = save.choices[choices++];
      if (record?.scene_id !== id) return false;
      const choice = next.choices.find(option => option.id === record.choice_id);
      if (!choice) return false;
      id = choice.goto;
    }
  }
  const { lines, next } = currentScene(story, save);
  if (save.line_index < lines.length) return !save.finished;
  if (save.line_index !== lines.length) return false;
  return save.finished ? next.type === "end" : next.type === "choices" || next.type === "battle";
}
