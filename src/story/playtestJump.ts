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
    const falls = [[], ...skipLineup(story, save, next).map(member => [member.character])];
    for (const outcome of ["victory", "defeat"] as const) {
      for (const fallen of falls) {
        const after = skipBattle(story, save, outcome, 5, fallen, now);
        if (after !== save) yield after;
      }
    }
  }
}

export function jumpToScene(story: Story, target: string, now: string): SavedStory | null {
  const start = startStory(story, now);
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
