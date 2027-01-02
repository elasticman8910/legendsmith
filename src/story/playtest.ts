import { destinations } from "./reactions";
import { repairTravel } from "./trips";
import { daysBetween, storyPlaces } from "./places";
import { pieces, slots, wornAt } from "./gear";
import { roadHistory } from "./road";
import { atEntry, expectedLevel } from "./progress";
import { readPlaytestBattle } from "./storage";
import { TEST_TOOLS } from "./testTools";
import { z } from "zod";
import { destination, currentScene, readScene, replayParty, enterStoryScene, fitsStory, startStory } from "./reader";
import type { SavedStory, Story } from "./schema";

const rows = z.array(z.looseObject({ id: z.string().trim().min(1) }));
const source = z.looseObject({
  schema_version: z.string(), start: z.string(), scenes: rows, characters: rows, places: rows.optional(),
});
const pack = z.strictObject({ scenes: rows.optional(), characters: rows.optional(), places: rows.optional() })
  .refine(value => value.scenes || value.characters || value.places);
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

function mergePlaces(original: Rows = [], incoming: Rows) {
  if (original.length && !incoming.length) throw Error("A pack cannot remove places.");
  for (const place of incoming) {
    const existing = original.find(p => p.id === place.id);
    if (existing && (existing.name !== place.name || existing.kind !== place.kind)) {
      throw Error("Keep the name and kind of place " + place.id + " in a pack.");
    }
  }
  return mergeRows(original, incoming);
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
    if (!result.success) throw Error("Paste a whole story or a pack of scenes, characters or places with ids.");
    if (!previous) throw Error("Paste a whole story first.");
    incoming = result.data.scenes ?? [];
    story = {
      ...previous, id: "playtest",
      scenes: mergeRows(previous.scenes, incoming),
      characters: mergeRows(previous.characters, result.data.characters),
      ...(result.data.places && { places: mergePlaces(previous.places, result.data.places) }),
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
  z.object({ type: z.enum(["goto", "chapter_end"]), scene: exit }),
  z.object({ type: z.literal("choices"), choices: z.array(target) }),
  z.object({ type: z.literal("battle"), victory: exit, defeat: exit }),
]);

function linksFrom(value: unknown) {
  const next = links.safeParse(value).data;
  if (!next) return [];
  if ("scene" in next) return destinations(next.scene);
  if (next.type === "choices") return next.choices.map(choice => choice.goto);
  return [next.victory, next.defeat].flatMap(destinations);
}

export function withOpenEnds(raw: unknown) {
  const openEnds: string[] = [];
  const input = source.safeParse(raw).data;
  if (!input) return { story: raw, openEnds };
  const scenes = [...input.scenes];
  const known = new Set(scenes.map(scene => scene.id));
  for (const scene of input.scenes) {
    for (const destination of linksFrom(scene.next)) {
      const id = destination.trim();
      if (!id || known.has(id)) continue;
      known.add(id);
      openEnds.push(id);
      scenes.push({
        id, chapter: scene.chapter, place: scene.place,
        ...(scene.at !== undefined && { at: scene.at }),
        lines: [{ speaker: null, text: "The story is not written past this point yet." }],
        next: { type: "end", ending: "Waiting for the storyteller." },
      });
    }
  }
  return { story: { ...input, scenes }, openEnds };
}

export function resumePaste(story: Story, previousEnds: string[], openEnds: string[], save: SavedStory, now: string,
  previousChapter?: string) {
  const filled = previousEnds.includes(save.scene_id) && !openEnds.includes(save.scene_id)
    && story.scenes.some(scene => scene.id === save.scene_id);
  let next = save;
  if (filled) {
    // Quests at the placeholder preceded any party changes in the new pack.
    const quest_log = save.quest_log.map(q => q.scene_id === save.scene_id
      && q.choices === save.choices.length && q.battles === save.battles.length ? { ...q, before: true as const } : q);
    const { after, ...ready } = save;
    const from = replayParty(story, { ...save, quest_log })?.previous;
    next = enterStoryScene(story, { ...ready, quest_log, line_index: 0, updated_at: now }, previousChapter, from);
  }
  const pastEnd = openEnds.includes(next.scene_id) && (next.finished || next.line_index !== 0);
  const entered = new Set<string>();
  if (pastEnd || !fitsStory(story, next, undefined, entered)) return { save: { ...startStory(story, now, save.mode, save.story_mode, save.storyteller), mode_changed: save.mode_changed }, restarted: true };
  const placed = story.places || next.place ? repairTravel(story, next, entered) : next;
  return { save: !filled && !next.after && !next.battles.length ? atEntry(story, placed, placed) : placed, restarted: false };
}

export function cleanAction(text: string) {
  return text.replace(/\s+/g, " ").trim().slice(0, 200).trimEnd();
}

const prompt = z.object({
  type: z.literal("choices"),
  choices: z.array(z.object({ id: z.string(), text: z.string(), goto: z.string() })),
});

export function appendAction(raw: unknown, sceneId: string, input: string) {
  const text = cleanAction(input);
  const story = source.safeParse(raw).data;
  if (!text || story?.id !== "playtest") return null;
  const scene = story.scenes.find(s => s.id === sceneId);
  const next = prompt.safeParse(scene?.next).data;
  if (!scene || !next || next.choices.length < 2 || next.choices.length >= 4) return null;

  // A destination already waiting for a pack also owns its scene id.
  const used = new Set<string>();
  for (const item of story.scenes) {
    used.add(item.id);
    for (const id of linksFrom(item.next)) used.add(id.trim());
    for (const choice of prompt.safeParse(item.next).data?.choices ?? []) used.add(choice.id.trim());
  }
  const prefix = "own_" + sceneId + "_";
  let number = 1;
  while (used.has(prefix + number)) number++;
  const id = prefix + number;
  next.choices.push({ id, text, goto: id });
  scene.next = next;
  return { story, id };
}

function arrival(story: Story, save: SavedStory) {
  const record = save.battles.at(-1);
  const fight = story.scenes.find(scene => scene.id === record?.scene_id)?.next;
  if (record && fight?.type === "battle") {
    const { outcome, turns, down, dead, lineup, told, wounded, words, enemy_shift, xp } = record;
    const target = destination(fight[outcome], record);
    if (target === save.scene_id) {
      const remembered = TEST_TOOLS && !told ? readPlaytestBattle() : null;
      const result = remembered?.story_id === save.story_id && remembered.count === save.battles.length
        ? remembered.result : undefined;
      return { type: "battle", scene: record.scene_id, battle: fight.battle, title: fight.encounter?.title, difficulty: fight.encounter?.difficulty, outcome, turns, down, dead, lineup, result, told, wounded, words, enemy_shift, xp };
    }
  }
  const pick = save.choices.at(-1);
  const prompt = story.scenes.find(scene => scene.id === pick?.scene_id)?.next;
  if (pick && prompt?.type === "choices") {
    const choice = prompt.choices.find(option => option.id === pick.choice_id);
    if (choice?.goto === save.scene_id) {
      return {
        type: "choice", scene: pick.scene_id, choice_id: choice.id, text: choice.text,
        ...(choice.id.startsWith("own_") && { typed: true }),
      };
    }
  }
  return { type: "jump" };
}

export function turnText(story: Story, save: SavedStory, openEnds: string[]) {
  const scene = currentScene(story, save);
  const places = storyPlaces(story);
  const names = new Map(story.characters.map(c => [c.id, c.name]));
  const labels = new Map<string, string>();
  for (const { next } of story.scenes) {
    if (next.type === "choices") for (const choice of next.choices) labels.set(choice.id, choice.text);
  }
  const turn = {
    mode: save.mode, storyteller: save.storyteller,
    requests: save.requests.map(({ chapter, scene_id, text }) => ({ chapter, scene: scene_id, text })),
    day: save.day, gold: save.gold, story_mode: save.story_mode, resting: save.resting, days_rested: save.rest_days.length,
    quests: save.quest_log.slice(-5).reverse().map(({title,outcome,day,down,dead,told,wounded,words,enemy_shift,xp,piece}) => ({ piece: pieces.get(piece ?? "")?.name, title,outcome,day,down,dead,told,wounded,words,enemy_shift,xp })),
    expected_level: expectedLevel(story, save),
    waiting_for: save.scene_id,
    arrived_by: arrival(story, save),
    chapter: readScene(story, save).chapter,
    ...(places.length && {
      ...(save.after && { entered: false }),
      places: places.map(({ picture, ...place }) => place),
      at: scene.at, spot: scene.spot, party_at: save.place, known: save.known,
      days_from_party: places.map(({ id }) => ({ id, days: daysBetween(story, save.place!, id) })),
      encounters: roadHistory(save),
      days_travelled: save.trips?.reduce((sum, t) => sum + t.days, 0) ?? 0,
    }),
    party: save.party.map(({ character, unit, protagonist }) => ({
      ...turnGear(save,character),
      level: save.progress.find(p => p.character === character)!.level,
      character, name: protagonist ? "You" : names.get(character), unit, protagonist: !!protagonist,
    })),
    bag: save.bag,
    pins: save.pins.map(({ chapter, speaker, text }) => ({ chapter, speaker, text })),
    player_notes: [
      ...save.notes.filter(n => n.locked).map(n => ({
        id: n.id, kind: n.kind, name: n.name, text: n.text, ...(n.kind === "thread" && { status: n.status }),
      })),
      ...save.recaps.filter(r => r.locked || r.finished).map(({ chapter, title, text }) => ({ chapter, title, text })),
    ],
    choices: save.choices.map(({ scene_id, choice_id }) => ({
      scene: scene_id, choice_id, text: labels.get(choice_id), typed: choice_id.startsWith("own_"),
    })),
    open_ends: openEnds,
  };
  return "LEGENDSMITH TURN v1\n" + JSON.stringify(turn, null, 2);
}

export function loadMessage(added: number, replaced: number, ends: number) {
  const scenes = added === 1 ? "scene" : "scenes";
  const destinations = ends === 1 ? "open end" : "open ends";
  return `Loaded. ${added} ${scenes} added, ${replaced} replaced. ${ends} ${destinations}.`;
}

function turnGear(save: SavedStory, id: string) {
  const worn = save.setups.find(row => row.character === id)?.worn;
  const gear = slots.map(slot => wornAt(worn,slot)?.name).filter(Boolean);
  return gear.length ? { gear } : {};
}
