import { advance, choose, currentScene, fitsStory, startStory, visibleChoices } from "./reader";
import { skipBattle, skipLineup } from "./playtestBattle";
import type { SavedStory, Story } from "./schema";

function* arrivals(story: Story, entry: SavedStory, now: string) {
  const { lines, next } = currentScene(story, entry);
  // An ending has no exits. This also keeps open ends on their first line.
  if (next.type === "end") return;
  let save = entry;
  for (let i = 0; i < lines.length; i++) save = advance(story, save, now);

  if (next.type === "goto") {
    yield save;
  } else if (next.type === "choices") {
    for (const choice of visibleChoices(story, save)) yield choose(story, save, choice.id, now);
  } else {
    const members = skipLineup(story, save, next);
    for (const outcome of ["victory", "defeat"] as const) {
      if (outcome === "defeat" && save.mode !== "easy") break;
      yield skipBattle(story, save, outcome, 5, [], now);
      for (const m of members) yield skipBattle(story, save, outcome, 5, [m.character], now);
      if (save.mode === "easy") continue;
      for (const m of members) {
        if (m.id !== "hero") yield skipBattle(story, save, outcome, 5, [], now, [m.character]);
      }
    }
  }
}

export function jumpToScene(story: Story, target: string, now: string, mode?: SavedStory["mode"]): SavedStory | null {
  const start = startStory(story, now, mode);
  if (start.scene_id === target) return fitsStory(story, start) ? start : null;
  const seen = new Set([start.scene_id]);
  const queue = [start];
  // Mark on arrival so forks and cycles cannot enqueue another route to the same scene.
  for (let i = 0; i < queue.length; i++) {
    for (const save of arrivals(story, queue[i], now)) {
      if (seen.has(save.scene_id)) continue;
      if (save.scene_id === target) return fitsStory(story, save) ? save : null;
      seen.add(save.scene_id);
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
