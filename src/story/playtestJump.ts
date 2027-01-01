import { travel } from "./trips";
import { matches } from "./reactions";
import { advance, choose, nextChapter, currentScene, openStory, fitsStory, startStory, visibleChoices } from "./reader";
import { skipBattle, skipLineup, otherFighters } from "./playtestBattle";
import type { SavedStory, Story } from "./schema";

function* arrivals(story: Story, entry: SavedStory, now: string) {
  if (entry.after) {
    yield entry;
    return;
  }
  const { lines, next } = currentScene(story, entry);
  // An ending has no exits. This also keeps open ends on their first line.
  if (next.type === "end") return;
  let save = entry;
  for (let i = 0; i < lines.length && save.line_index < lines.length; i++) {
    save = advance(story, save, now);
    if (save.scene_id !== entry.scene_id) break;
  }

  if (next.type === "goto") {
    yield save;
  } else if (next.type === "chapter_end") {
    yield nextChapter(story, save, now);
  } else if (next.type === "choices") {
    for (const choice of visibleChoices(story, save)) yield choose(story, save, choice.id, now);
  } else {
    const members = skipLineup(story, save, next);
    for (const outcome of ["victory", "defeat"] as const) {
      if (outcome === "defeat" && save.mode !== "easy") break;
      const fight = next.encounter;
      const leader = outcome === "victory" && fight?.goal.type === "defeat_leader"
        && fight.cast?.find(e => e.leader)?.character;
      const required = leader ? [leader] : [];
      yield skipBattle(story, save, outcome, 5, required, now);
      for (const { character } of [...members, ...otherFighters(next)]) {
        if (character !== leader) yield skipBattle(story, save, outcome, 5, [...required, character], now);
        yield skipBattle(story, save, outcome, 5, character === leader ? [] : required, now, [character]);
      }
    }
  }
}

export function jumpToScene(story: Story, target: string, now: string, mode?: SavedStory["mode"], storyMode = false, changed = false,
  storyteller?: SavedStory["storyteller"]): SavedStory | null {
  const start = { ...startStory(story, now, mode, storyMode, storyteller), mode_changed: changed };
  if (!start.after && start.scene_id === target) return fitsStory(story, start) ? start : null;
  // At a merge, only histories that can affect a later jump need separate visits.
  const conditions = story.scenes.flatMap(({ next }) => "scene" in next && Array.isArray(next.scene) ? next.scene : []);
  function key(save: SavedStory) {
    if (!conditions.length && !save.after) return save.scene_id;
    return JSON.stringify([save.scene_id, save.after, conditions.map(c => matches(c, save))]);
  }
  const seen = new Set([key(start)]);
  const queue = [start];
  // Mark on arrival so forks and cycles cannot enqueue another route to the same scene.
  for (let i = 0; i < queue.length; i++) {
    for (let save of arrivals(story, queue[i], now)) {
      if (save.after) {
        const to = currentScene(story, save).at!;
        save = openStory(story, travel(story, save, to, now));
      }
      if (seen.has(key(save))) continue;
      if (!save.after && save.scene_id === target) return fitsStory(story, save) ? save : null;
      seen.add(key(save));
      queue.push(save);
    }
  }
  return null;
}

export function saveText(save: SavedStory) {
  return "LEGENDSMITH SAVE v1\n" + JSON.stringify(save, null, 2);
}

export function parseSaveText(text: string): unknown {
  try {
    return JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}
