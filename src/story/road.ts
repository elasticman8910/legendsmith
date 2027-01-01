import { z } from "zod";
import raw from "../../data/road.json";
import { encounterSchema } from "../translate/encounter";
import { itemsById, stackSchema } from "../translate/itemRegistry";
import { neighbours } from "./places";
import { dusk, fillBoard, notice, questScale, type Notice, type Offer, type Quest } from "./quests";
import type { SavedStory, Story } from "./schema";
import { afterBattle, draw } from "./telling";

const text = z.string().trim().min(1);
const entry = z.strictObject({
  id: text, title: text, text, button: text, day: z.literal(true).optional(),
  cost: stackSchema.shape.id.optional(), give: stackSchema.shape.id.optional(),
  effect: z.enum(["recover", "reveal", "notice"]).optional(), then: text.optional(),
  from: z.int().min(1).max(40).optional(),
  fight: z.strictObject({
    difficulty: z.enum(["easy", "even", "hard"]), goal: z.strictObject({ type: z.literal("defeat_all") }),
    cast: encounterSchema.shape.cast,
  }).optional(),
}).refine(e => e.fight ? e.from && e.day && !e.then && !e.effect : !e.from && e.then && (!!e.effect !== !!e.give))
  .transform(e => ({ ...e, fight: e.fight && encounterSchema.parse({
    ...e.fight, title: e.title, description: e.text, ambush: false,
  }) }));

export const events = z.array(entry).refine(rows => new Set(rows.map(e => e.id)).size === rows.length).parse(raw);
type Event = typeof events[number];
type Trip = NonNullable<SavedStory["trips"]>[number];
const find = (id: string) => events.find(e => e.id === id);

function discoveries(story: Story, save: SavedStory) {
  const star = story.scenes.find(s => s.id === save.scene_id)?.at;
  const known = save.known ?? [];
  return story.places?.filter(p => !known.includes(p.id) && p.id !== star
    && neighbours(story, p.id).some(n => known.includes(n.id))) ?? [];
}

function fits(e: Event, save: SavedStory, unknown: number, pool?: Notice[], story?: Story) {
  if (e.cost && !save.bag.some(s => s.id === e.cost)) return false;
  if (e.effect === "recover") return !!save.resting.length;
  if (e.effect === "reveal") return unknown > 0;
  if (e.effect === "notice") {
    if (!save.battles.length || !save.party.length || save.quests.board.length >= 6) return false;
    return !pool || fillBoard(save, save.quests.chapter, pool, story, 6).board.length > save.quests.board.length;
  }
  return !e.fight || (!!save.battles.length && save.party.length > save.resting.length);
}

function replaceLast(save: SavedStory, trip: Trip): SavedStory {
  return { ...save, trips: [...save.trips!.slice(0,-1), trip] };
}

// Only the previous encounter anchors the next interval. Its entire trip,
// including any extra day spent helping, is outside that interval.
export function roadInterval(seed: number, previousDay?: number) {
  const stream = "road/" + seed + (previousDay === undefined ? "" : "/" + previousDay);
  return 3 + Math.floor(draw(stream, "days") * 4);
}

export function meetOnRoad(story: Story, save: SavedStory, pool?: Notice[], catalogue = events) {
  const trips = save.trips!;
  const trip = trips.at(-1)!;
  if (trip.story || trip.sent || trip.encounter) return save;
  const walks = trips.filter(t => !t.story && !t.sent);
  const index = walks.findLastIndex(t => t.encounter !== undefined);
  const previous = walks[index];
  const walked = walks.slice(index + 1).reduce((sum, t) => sum + t.days, 0);
  if (walked < roadInterval(save.quests.seed, previous?.day)) return save;

  const seed = "road/" + save.quests.seed + "/" + trip.day;
  const unseen = discoveries(story, save);
  const scale = save.party.length ? questScale(save, 4) : undefined;
  const available = catalogue.filter(e => (!e.from || (scale && scale.level >= e.from))
    && fits(e, save, unseen.length, pool, story));
  if (!available.length) return save;
  const wantFight = !previous?.encounter || !find(previous.encounter.id)?.fight;
  const preferred = available.filter(e => !!e.fight === wantFight);
  const eligible = preferred.length ? preferred : available;
  const last = (e: Event) => walks.findLast(t => t.encounter?.id === e.id)?.day ?? 0;
  const oldest = Math.min(...eligible.map(last));
  const choices = eligible.filter(e => last(e) === oldest);
  const e = choices[Math.floor(draw(seed, "choice") * choices.length)];
  const encounter = { id:e.id, ...(e.fight && scale),
    ...(e.effect === "reveal" && { reveal: unseen[Math.floor(draw(seed,"place") * unseen.length)].id }) };
  return replaceLast(save, { ...trip, encounter });
}

export function pendingRoad(save: SavedStory) {
  const encounter = save.trips?.at(-1)?.encounter;
  if (encounter && encounter.stopped === undefined) return find(encounter.id);
}

export function closeRoad(save: SavedStory, stopped = false): SavedStory {
  const trip = save.trips?.at(-1);
  if (!trip?.encounter || trip.encounter.stopped !== undefined) return save;
  return replaceLast(save, { ...trip, encounter: { ...trip.encounter, stopped } });
}

export function repairRoad(story: Story, save: SavedStory) {
  if (!story.places) delete save.random_encounters;
  if (!save.trips?.some(t => t.encounter)) return save;
  const trips = save.trips.map((trip,i) => {
    const { encounter, ...plain } = trip;
    if (!encounter) return trip;
    const e = find(encounter.id);
    if (!story.places || !e || trip.story || trip.sent) return plain;
    if (encounter.stopped !== undefined) return trip;
    if (i !== save.trips!.length - 1 || !save.random_encounters || trip.to !== save.place ||
      trip.day + trip.days !== save.day) return { ...trip, encounter:{...encounter, stopped:false} };
    const unseen = discoveries(story, save);
    if (!fits(e,save,unseen.length) || (e.effect === "reveal" && !unseen.some(p => p.id === encounter.reveal))) return plain;
    if (e.fight && (!encounter.level || !encounter.size || encounter.size > save.party.length))
      return { ...trip, encounter:{id:e.id,...questScale(save,4)} };
    return trip;
  });
  return { ...save, trips };
}

// The minimum level gates new draws only. Preparation uses the level saved on the trip.
export function roadQuest(id: string): Quest | undefined {
  const e = find(id);
  if (e?.fight) return { id, text:e.text, fight:e.fight, max:4, from:1, at:[], kind:"Hunt", item:e.give };
}

export function roadFight(save: SavedStory, id: string) {
  const pending = save.trips?.at(-1)?.encounter;
  if (!pending || pending.id !== id || pending.stopped !== undefined || !pending.level || !pending.size) return;
  const quest = roadQuest(id);
  if (!quest) return;
  const offer: Offer = { quest:id, days:1, level:pending.level, size:pending.size, at:save.place };
  return { notice:notice(quest), offer };
}

export function stopOnRoad(story: Story, save: SavedStory, pool: Notice[], now: string) {
  const e = pendingRoad(save);
  if (!e || e.fight) return;
  const next = closeRoad(save,true);
  next.updated_at = now;
  const trip = next.trips!.at(-1)!;
  if (e.day) {
    trip.days++;
    next.day++;
    next.resting = afterBattle(save.resting,[],[],[]);
    next.quests = dusk(save.quests);
    next.quests = fillBoard(next,next.quests.chapter,pool,story);
  }
  let gain = "";
  if (e.effect === "recover") {
    next.resting = [];
    gain = "Everybody is well again";
  } else if (e.effect === "reveal") {
    const place = discoveries(story,save).find(p => p.id === trip.encounter!.reveal);
    if (!place) return;
    next.known = [...save.known!,place.id];
    gain = place.name + " is on your map";
  } else if (e.effect === "notice") {
    next.quests = fillBoard(save,save.quests.chapter,pool,story,6);
    const added = next.quests.board.find(o => !save.quests.board.some(old => old.quest === o.quest));
    if (!added) return;
    gain = pool.find(q => q.id === added.quest)!.title + " is on your board";
  } else if (e.give) {
    if (e.cost && !save.bag.some(s => s.id === e.cost)) return;
    next.bag = save.bag.map(s => ({id:s.id,count:s.count - Number(s.id === e.cost)})).filter(s => s.count);
    const stack = next.bag.find(s => s.id === e.give);
    if (stack) stack.count = Math.min(99,stack.count + 1);
    else next.bag.push({id:e.give,count:1});
    gain = itemsById.get(e.give)!.name;
  }
  return { next, gain, title:e.title, text:e.then };
}

export function roadHistory(save: SavedStory) {
  const rows = save.trips?.flatMap(({day,encounter}) => {
    const e = encounter && find(encounter.id);
    return e && encounter?.stopped !== undefined ? [{title:e.title,day,stopped:encounter.stopped}] : [];
  });
  return rows?.length ? rows.slice(-3).reverse() : undefined;
}
