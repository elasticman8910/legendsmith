import { died } from "./reactions";
import { z } from "zod";
import type { SavedStory, Story } from "./schema";
import type { Recap } from "./noteSchema";

export const pinLimit = 20;
const position = z.strictObject({ scene_id: z.string(), line_index: z.int().nonnegative() });
const snapshot = position.extend({ chapter: z.string(), speaker: z.string().nullable(), text: z.string() });
type Position = z.infer<typeof position>;
export type Pin = z.infer<typeof snapshot>;

function unique(lines: Position[]) {
  return new Set(lines.map(l => JSON.stringify([l.scene_id, l.line_index]))).size === lines.length;
}

export const pinFields = {
  pins: z.array(snapshot).max(pinLimit).refine(unique),
  attempted_pins: z.array(position).refine(unique),
};

export function sameLine(a: Position, b: Position) {
  return a.scene_id === b.scene_id && a.line_index === b.line_index;
}

function source(story: Story, at: Position) {
  const scene = story.scenes.find(s => s.id === at.scene_id);
  const line = scene?.lines[at.line_index];
  if (!scene || !line) return;
  return { scene, line };
}

export function pinsFit(story: Story, save: SavedStory) {
  return save.attempted_pins.every(p => source(story, p)?.line.pin) && save.pins.every(p => {
    const original = source(story, p);
    return original && original.scene.chapter === p.chapter &&
      original.line.speaker === p.speaker && original.line.text === p.text;
  });
}

// The choice prompt keeps displaying the last line, one index past the lines array.
export function displayedPosition(story: Story, save: SavedStory): Position | undefined {
  const scene = story.scenes.find(s => s.id === save.scene_id);
  if (!scene || save.after || save.finished) return;
  let index = save.line_index;
  while (index < scene.lines.length && died(save, scene.lines[index].speaker)) index++;
  if (index >= scene.lines.length) {
    if (scene.next.type !== "choices") return;
    index = scene.lines.findLastIndex(line => !died(save, line.speaker));
    if (index < 0) return;
  }
  return { scene_id: scene.id, line_index: index };
}

export function unpin(save: SavedStory, at: Position): SavedStory {
  const pins = save.pins.filter(p => !sameLine(p, at));
  return pins.length === save.pins.length ? save : { ...save, pins };
}

function remember(save: SavedStory, pin: Pin): SavedStory {
  if (save.pins.length >= pinLimit || save.pins.some(p => sameLine(p, pin))) return save;
  return { ...save, pins: [pin, ...save.pins] };
}

export function pinDisplayed(story: Story, save: SavedStory, automatic: boolean): SavedStory {
  const at = displayedPosition(story, save);
  if (!at) return save;
  const { scene, line } = source(story, at)!;
  const pin = { ...at, chapter: scene.chapter, speaker: line.speaker, text: line.text };
  if (!automatic) return remember(save, pin);
  if (!line.pin || save.attempted_pins.some(p => sameLine(p, at))) return save;
  // A full list consumes the one automatic attempt too.
  return remember({ ...save, attempted_pins: [...save.attempted_pins, at] }, pin);
}

export function personPins(save: SavedStory, character?: string) {
  return save.pins.filter(p => p.speaker === character);
}

type Chapter = { title: string; recap?: Recap; lines: Pin[] };

export function storyChapters(save: SavedStory) {
  const groups = new Map<number | string, Chapter>();
  for (const recap of save.recaps) {
    const title = `Chapter ${recap.chapter} - ${recap.finished ? recap.title : "so far"}`;
    groups.set(recap.chapter, { title, recap, lines: [] });
  }
  for (const pin of save.pins) {
    const number = /^Chapter (\d+)\b/i.exec(pin.chapter);
    const key = number ? Number(number[1]) : pin.chapter;
    if (!groups.has(key)) groups.set(key, { title: pin.chapter, lines: [] });
    groups.get(key)!.lines.push(pin);
  }
  return [...groups].sort(([a, left], [b, right]) =>
    Number(left.recap?.finished === false) - Number(right.recap?.finished === false) ||
    String(a).localeCompare(String(b), "en", { numeric: true })
  ).map(([, group]) => group);
}
