import { balance, goldLost, questGold } from "./trade";
import { closeRoad, roadFight } from "./road";
import { travel } from "./trips";
import { daysBetween, placesSchema } from "./places";
import { prize, rewardGrade } from "./gear";
import { recovery, type BattleReport } from "./telling";
import type { BattleSummary } from "../translate/battleSummary";
import type { SavedStory, Story } from "./schema";
import { memberChoices } from "../translate/storyField";
import { classes, fieldMember, memberName } from "./lineupBattle";
import { recordOptions, rewards, type BattleOptions } from "./progress";
import { survivors, unitId } from "./party";
import { z } from "zod";
import { encounterSchema } from "../translate/encounter";
import { stackSchema } from "../translate/itemRegistry";
import { battleLevel, partySize } from "../translate/fixedBattle";

const text = z.string().trim().min(1);
const quest = z.strictObject({
  at: z.array(placesSchema.element.shape.kind).min(1).max(2),
  id: text, kind: z.enum(["Hunt","Great Hunt","Watch","Rescue","Bounty","Ambush"]),
  max: partySize, from: battleLevel, text, item: stackSchema.shape.id.optional(),
  named: text.optional(), guest: text.optional(), fight: encounterSchema,
}).refine(q => q.id === q.fight.title.toLowerCase().replaceAll("’","").replace(/[^a-z0-9]+/g,"-"), "Use the title slug")
  .refine(q => !q.fight.cast.some(e => e.flees) && q.fight.ambush === (q.kind === "Ambush"), "Invalid quest encounter")
  .refine(q => q.fight.guests.length === Number(!!q.guest) &&
    q.fight.guests.every(g => g.must_stand && g.character === "quest_guest"), "Invalid rescue guest")
  .refine(q => q.fight.cast.filter(e => e.character).length === Number(!!q.named) &&
    q.fight.cast.every(e => !e.character || e.character === "quest_named"), "Invalid named enemy");
export const questSchema = z.array(quest).refine(rows => new Set(rows.map(q => q.id)).size === rows.length, "Duplicate quest");
export type Quest = z.infer<typeof quest>;

// Only these fields cross the layout boundary. The catalogue itself stays on the server.
export function notice({ id, at, kind, max, from, text, guest, item, fight }: Quest) {
  const { title, description, difficulty, goal } = fight;
  return { id, at, kind, max, from, text, guest, item, title, hook: description, difficulty, goal,
    paw: (kind === "Hunt" || kind === "Great Hunt") && fight.cast.some(c => c.beast) };
}
export type Notice = ReturnType<typeof notice>;

export const offerSchema = z.strictObject({
  at: text.optional().catch(undefined), piece: z.string().optional(), quest: text, level: battleLevel, size: partySize, days: z.int().min(1).max(18),
});
export type Offer = z.infer<typeof offerSchema>;
export const boardSchema = z.strictObject({
  pinned: text.optional(), seed: z.uint32(), draws: z.int().nonnegative(), chapter: z.string(),
  board: z.array(offerSchema).max(6).refine(rows => new Set(rows.map(r => r.quest)).size === rows.length),
  seen: z.record(text,z.int().nonnegative()),
});
type Board = z.infer<typeof boardSchema>;

export function newDay(id: string, time: string) {
  let seed = 2166136261;
  for (const c of id + "/" + time) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
  const quests: Board = { seed: seed >>> 0, draws: 0, chapter: "", board: [], seen: {} };
  return { day: 1, quests, quest_log: [] };
}

// Indexing the stream by draw avoids replaying a long history when loading.
function draw(state: Board, count: number) {
  let x = state.seed + Math.imul(++state.draws, 0x9e3779b9);
  x = Math.imul(x ^ x >>> 16, 0x21f0aaad);
  x = Math.imul(x ^ x >>> 15, 0x735a2d97);
  return Math.floor(((x ^ x >>> 15) >>> 0) * count / 4294967296);
}

const family = (q: Notice) => q.kind === "Great Hunt" ? "Hunt" : q.kind;

function candidates(pool: Notice[], shown: Notice[], seen: Board["seen"]) {
  const has = (difficulty: string) => shown.some(q => q.difficulty === difficulty);
  const allowed = pool.filter(q => !shown.includes(q) && (q.difficulty !== "boss" || !has("boss")));
  const priority = !has("easy") ? "easy" : !has("even") ? "even" : null;
  const wanted = allowed.filter(q => q.difficulty === priority);
  const ready = wanted.length ? wanted : allowed;
  const variety = ready.filter(q => shown.filter(s => family(s) === family(q)).length < 2);
  const possible = variety.length ? variety : ready;
  const age = (q: Notice) => seen[q.id] ?? -1;
  const oldest = Math.min(...possible.map(age));
  return possible.filter(q => age(q) === oldest);
}

type Company = Pick<SavedStory,"place"|"known"|"quests"|"party"|"progress"|"battles"|"gear"|"setups">;

export function pinQuest(board: Board, id: string): Board {
  if (!board.board.some(o => o.quest === id)) return board;
  return { ...board, pinned: board.pinned === id ? undefined : id };
}

export function expiring(board: Board, except?: string, days = 1) {
  return board.board.filter(o => o.days <= days && o.quest !== board.pinned && o.quest !== except);
}

export function questDistance(story: Story, save: SavedStory, offer: Offer) {
  return offer.at && save.place ? daysBetween(story, save.place, offer.at) ?? 0 : 0;
}

export function tooLate(story: Story, save: SavedStory, offer: Offer) {
  return save.quests.pinned !== offer.quest && offer.days <= questDistance(story, save, offer);
}

export function questScale(save: Company, max: number) {
  const levels = save.party.map(m => save.progress.find(p => p.character === m.character)!.level).sort((a,b) => b-a);
  const size = Math.min(levels.length, max);
  const level = Math.floor(levels.slice(0,size).reduce((a,b) => a+b,0) / size);
  return { size, level };
}

export function fillBoard(save: Company, chapter: string, pool: Notice[], story?: Story, limit: 5 | 6 = 5): Board {
  const old = save.quests;
  const board = !save.battles.length ? [] : old.board.filter(o =>
    (old.chapter === chapter || o.quest === old.pinned) && pool.some(q => q.id === o.quest));
  const next = { ...old, chapter, board, seen: { ...old.seen } };
  if (!board.some(o => o.quest === next.pinned)) delete next.pinned;
  if (!save.battles.length || !save.party.length) return next;
  const scale = (q: Notice) => questScale(save, q.max);
  const eligible = pool.filter(q => scale(q).level >= q.from);
  const places = story?.places?.filter(p => save.known?.includes(p.id)) ?? [];
  const streamAt = { ...next, seed: next.seed ^ 0x3b752e };
  function preferred(q: Notice) {
    return q.at.find(kind => places.some(p => p.kind === kind));
  }
  function post(q: Notice) {
    const kind = preferred(q);
    const sites = places.filter(p => !kind || p.kind === kind);
    const count = (id: string) => board.filter(o => o.at === id).length;
    const fewest = Math.min(...sites.map(p => count(p.id)));
    const ties = sites.filter(p => count(p.id) === fewest);
    return ties[draw(streamAt, ties.length)].id;
  }
  // Keep old deadlines, including on notices first posted before maps.
  if (places.length) board.forEach((offer,i) => {
    if (!places.some(p => p.id === offer.at)) {
      board[i] = { ...offer, at: post(pool.find(q => q.id === offer.quest)!) };
    }
  });
  const local = places.length ? eligible.filter(preferred) : eligible;
  while (board.length < limit) {
    const shown = board.map(o => pool.find(q => q.id === o.quest)!);
    let options = candidates(local, shown, next.seen);
    if (!options.length && board.length < 3) options = candidates(eligible, shown, next.seen);
    if (!options.length) break;
    const choice = options[draw(next,options.length)];
    next.seen[choice.id] = next.draws;
    if (places.length && story && save.place) {
      const at = post(choice);
      const days = 4 + draw(streamAt,4) + daysBetween(story, save.place, at)!;
      board.push({ quest: choice.id, ...scale(choice), days, at });
    } else board.push({ quest: choice.id, ...scale(choice), days: 3 + draw(next,3) });
  }
  // Fork the stream after posting. Never consume a board draw for gear.
  const stream = { ...next, seed: next.seed ^ 0x51ac3f };
  const shown = new Set(board.map(o => o.piece ?? ""));
  next.board = board.map(o => {
    const grade = rewardGrade(pool.find(q => q.id === o.quest)!.difficulty,o.level);
    if (o.piece || !grade) return o;
    const piece = prize(save,grade,shown,n => draw(stream,n));
    shown.add(piece);
    return { ...o, piece };
  });
  return next;
}

export function dusk(quests: Board, completed?: string): Board {
  const pinned = quests.pinned === completed ? undefined : quests.pinned;
  const board = quests.board.filter(o => o.quest !== completed && (o.quest === pinned || o.days > 1))
    .map(o => o.quest === pinned ? o : { ...o, days: o.days - 1 });
  return { ...quests, pinned, board };
}

// Results needs the party's names, setups and levels from before permanent losses.
export function fallenMembers(story: Story, save: SavedStory, dead: string[], fightLevel: number) {
  return save.party.filter(m => dead.includes(m.character)).map(member => {
    const field = fieldMember(member, save.setups, save.progress);
    const { ref, level, promotion } = memberChoices(field, fightLevel);
    return {
      character: member.character, name: memberName(story, member), level,
      rosterRef: ref, promotedLetters: promotion?.letters, job: promotion?.name ?? classes.get(ref)!.name,
    };
  });
}

type Result = BattleReport & Pick<BattleSummary, "items_used"> & BattleOptions;

export function settleQuest(story: Story, save: SavedStory, pool: Notice[], id: string,
  lineup: string[], result: Result, now: string) {
  const road = roadFight(save,id);
  const offer = road?.offer ?? save.quests.board.find(o => o.quest === id);
  const q = road?.notice ?? pool.find(q => q.id === id);
  const players = save.party.filter(m => lineup.includes(m.character));
  if (save.resting.some(r => lineup.includes(r.character)) || !offer || !q || !players.length || players.length !== lineup.length || players.length > offer.size)
    throw Error("This quest or party is unavailable.");
  if (offer.at && offer.at !== save.place) {
    if (!save.story_mode || !result.telling || tooLate(story, save, offer)) throw Error("Travel to the quest first.");
    save = travel(story, save, offer.at, now, pool, "sent");
    if (save.place !== offer.at) throw Error("Unknown quest destination.");
  }
  const done = result.outcome === "victory";
  const { telling } = result;
  const easy = !telling && save.mode === "easy";
  const reset = !telling && !done && !easy && players.some(m => m.protagonist);
  const down: string[] = [], dead: string[] = [];
  if (!reset) for (const member of players) {
    const fate = result.unit_fates[unitId(member)];
    if (fate === "dead" && !easy && !member.protagonist) dead.push(member.character);
    else if (fate === "down" || fate === "dead") down.push(member.character);
  }
  const fallen = fallenMembers(story, save, dead, offer.level);
  const options = recordOptions(save, result);
  const awards = reset ? [] : rewards(save, { level: offer.level, encounter: q }, { lineup, dead, outcome: result.outcome, ...options });
  const bag = save.bag.map(s => {
    const spent = reset || telling ? 0 : result.items_used.find(i => i.id === s.id)?.count ?? 0;
    return { id: s.id, count: s.count - spent };
  }).filter(s => s.count > 0);
  const piece = done ? offer.piece : undefined;
  const gear = save.gear.map(row => ({ ...row }));
  if (piece) {
    const stack = gear.find(g => g.piece === piece);
    if (stack) stack.count = Math.min(99, stack.count + 1);
    else gear.push({piece,count:1});
  }
  const found = done ? q.item : undefined;
  if (found) {
    const held = bag.find(s => s.id === found);
    if (held) held.count = Math.min(99,held.count + 1);
    else bag.push({ id: found, count: 1 });
  }
  const chapter = save.battles.map(b => story.scenes.find(s => s.id === b.scene_id)?.next)
    .map(f => f?.type === "battle" ? f.chapter : undefined).findLast(Boolean);
  const notes = save.notes.map(note => {
    if (!chapter || note.kind !== "person" || !note.character_id) return note;
    const died = dead.includes(note.character_id);
    if (!died && !down.includes(note.character_id)) return note;
    const line = { chapter, text: `${died ? "Died" : "Was struck down"} in the battle at ${q.title}.` };
    return { ...note, history: [line,...note.history] };
  });
  const log: SavedStory["quest_log"][number] = {
    ...(piece && { piece }), quest: id, title: q.title, day: save.day, level: offer.level, outcome: done ? "done" : "failed",
    ...(save.after && { before: true as const }), lineup, down, dead, ...telling, ...options, scene_id: save.scene_id, choices: save.choices.length, battles: save.battles.length,
  };
  const { resting, paid } = recovery(save, lineup, dead, down, result, awards);
  const change = done ? questGold(q, offer.level) : -goldLost(save, down.length + dead.length, offer.size);
  const gold = balance(save.gold, change);
  const next = { ...closeRoad(save, !!road), gold, gear, day: save.day + 1, updated_at: now, bag, notes, party: survivors(save.party,dead),
    setups: save.setups.filter(s => !dead.includes(s.character)),
    progress: save.progress.filter(p => !dead.includes(p.character)).map(p => paid.find(r => r.before === p)?.after ?? p),
    resting,
    quest_log: [...save.quest_log,log], quests: dusk(save.quests,done && !road ? id : undefined) };
  next.quests = fillBoard(next,save.quests.chapter,pool,story);
  return { next, reset, results: { gold: gold - save.gold, title: q.title, outcome: result.outcome, paid, fallen, found, piece, quest: true } };
}
