import { readPlaytestBattle } from "./storage";
import { TEST_TOOLS } from "./testTools";
import { z } from "zod";
import { currentScene, enterStoryScene, fitsStory, startStory } from "./reader";
import type { SavedStory, Story } from "./schema";

const rows = z.array(z.looseObject({ id: z.string().trim().min(1) }));
const source = z.looseObject({ schema_version: z.string(), start: z.string(), scenes: rows, characters: rows });
const pack = z.strictObject({ scenes: rows.optional(), characters: rows.optional() })
  .refine(value => value.scenes || value.characters);
type Rows = z.infer<typeof rows>;

function mergeRows(original: Rows, incoming: Rows = []) {
  const changes = new Map(incoming.map(row => [row.id, row]));
  if (changes.size !== incoming.length) throw Error("Use each id only once in a pack.");
  const result = original.map(row => {
    const replacement = changes.get(row.id);
    changes.delete(row.id);
    return replacement ?? row;
  });
  return [...result, ...changes.values()];
}

export function pasteStory(text: string, stored: unknown) {
  let input: unknown;
  try {
    input = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
  } catch {
    throw Error("Check the JSON for missing quotes, commas or braces.");
  }
  const previous = source.safeParse(stored).data;
  const whole = source.safeParse(input);
  let story;
  let incoming;
  if (whole.success) {
    story = { ...whole.data, id: "playtest" };
    incoming = story.scenes;
  } else {
    const result = pack.safeParse(input);
    if (!result.success) throw Error("Paste a whole story or a pack containing only scenes or characters with ids.");
    if (!previous) throw Error("Paste a whole story first.");
    incoming = result.data.scenes ?? [];
    story = {
      ...previous, id: "playtest",
      scenes: mergeRows(previous.scenes, incoming),
      characters: mergeRows(previous.characters, result.data.characters),
    };
  }
  const known = new Set(previous?.scenes.map(scene => scene.id));
  const replaced = incoming.filter(scene => known.has(scene.id)).length;
  return { story, added: incoming.length - replaced, replaced };
}

// Inspect only links here. Leave every other field for the normal server validator.
const target = z.object({ goto: z.string() });
const exit = z.union([z.string(), z.array(target)]);
const links = z.discriminatedUnion("type", [
  z.object({ type: z.literal("goto"), scene: z.string() }),
  z.object({ type: z.literal("choices"), choices: z.array(target) }),
  z.object({ type: z.literal("battle"), victory: exit, defeat: exit }),
]);

function destinations(value: unknown) {
  const next = links.safeParse(value).data;
  if (!next) return [];
  if (next.type === "goto") return [next.scene];
  if (next.type === "choices") return next.choices.map(choice => choice.goto);
  return [next.victory, next.defeat].flatMap(route =>
    typeof route === "string" ? [route] : route.map(entry => entry.goto));
}

export function withOpenEnds(raw: unknown) {
  const openEnds: string[] = [];
  const input = source.safeParse(raw).data;
  if (!input) return { story: raw, openEnds };
  const scenes = [...input.scenes];
  const known = new Set(scenes.map(scene => scene.id));
  for (const scene of input.scenes) {
    for (const destination of destinations(scene.next)) {
      const id = destination.trim();
      if (!id || known.has(id)) continue;
      known.add(id);
      openEnds.push(id);
      scenes.push({
        id, chapter: scene.chapter, place: scene.place,
        lines: [{ speaker: null, text: "The story is not written past this point yet." }],
        next: { type: "end", ending: "Waiting for the storyteller." },
      });
    }
  }
  return { story: { ...input, scenes }, openEnds };
}

export function resumePaste(story: Story, previousEnds: string[], openEnds: string[], save: SavedStory, now: string) {
  const filled = previousEnds.includes(save.scene_id) && !openEnds.includes(save.scene_id)
    && story.scenes.some(scene => scene.id === save.scene_id);
  const next = filled ? enterStoryScene(story, { ...save, line_index: 0, updated_at: now }) : save;
  const pastEnd = openEnds.includes(next.scene_id) && (next.finished || next.line_index !== 0);
  if (pastEnd || !fitsStory(story, next)) return { save: startStory(story, now), restarted: true };
  return { save: next, restarted: false };
}

function arrival(story: Story, save: SavedStory) {
  const record = save.battles.at(-1);
  const fight = story.scenes.find(scene => scene.id === record?.scene_id)?.next;
  if (record && fight?.type === "battle") {
    const { outcome, turns, fallen, lineup } = record;
    const route = fight[outcome];
    const target = typeof route === "string" ? route :
      route.find(entry => !entry.if_fallen || fallen.includes(entry.if_fallen))?.goto;
    if (target === save.scene_id) {
      const remembered = TEST_TOOLS ? readPlaytestBattle() : null;
      const result = remembered?.story_id === save.story_id && remembered.count === save.battles.length
        ? remembered.result : undefined;
      return { type: "battle", scene: record.scene_id, battle: fight.battle, outcome, turns, fallen, lineup, result };
    }
  }
  const pick = save.choices.at(-1);
  const prompt = story.scenes.find(scene => scene.id === pick?.scene_id)?.next;
  if (pick && prompt?.type === "choices") {
    const choice = prompt.choices.find(option => option.id === pick.choice_id);
    if (choice?.goto === save.scene_id) {
      return { type: "choice", scene: pick.scene_id, choice_id: choice.id, text: choice.text };
    }
  }
  return { type: "jump" };
}

export function turnText(story: Story, save: SavedStory, openEnds: string[]) {
  const names = new Map(story.characters.map(c => [c.id, c.name]));
  const turn = {
    waiting_for: save.scene_id,
    arrived_by: arrival(story, save),
    chapter: currentScene(story, save).chapter,
    party: save.party.map(({ character, unit, protagonist }) => ({
      character, name: protagonist ? "You" : names.get(character), unit, protagonist: !!protagonist,
    })),
    bag: save.bag,
    pins: save.pins.map(({ chapter, speaker, text }) => ({ chapter, speaker, text })),
    player_notes: [
      ...save.notes.filter(n => n.locked).map(n => ({
        id: n.id, kind: n.kind, name: n.name, text: n.text, ...(n.kind === "thread" && { status: n.status }),
      })),
      ...save.recaps.filter(r => r.locked).map(({ chapter, title, text }) => ({ chapter, title, text })),
    ],
    open_ends: openEnds,
  };
  return "LEGENDSMITH TURN v1\n" + JSON.stringify(turn, null, 2);
}

export function loadMessage(added: number, replaced: number, ends: number) {
  const scenes = added === 1 ? "scene" : "scenes";
  const destinations = ends === 1 ? "open end" : "open ends";
  return `Loaded. ${added} ${scenes} added, ${replaced} replaced. ${ends} ${destinations}.`;
}
