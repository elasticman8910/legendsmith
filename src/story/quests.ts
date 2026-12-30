import { z } from "zod";
import { encounterSchema } from "../translate/encounter";
import { stackSchema } from "../translate/itemRegistry";
import { battleLevel, partySize } from "../translate/fixedBattle";

const text = z.string().trim().min(1);
const quest = z.strictObject({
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
export function notice({ id, kind, max, from, text, guest, item, fight }: Quest) {
  const { title, description, difficulty, goal } = fight;
  return { id, kind, max, from, text, guest, item, title, hook: description, difficulty, goal,
    paw: (kind === "Hunt" || kind === "Great Hunt") && fight.cast.some(c => c.beast) };
}
export type Notice = ReturnType<typeof notice>;

export const offerSchema = z.strictObject({
  quest: text, level: battleLevel, size: partySize, days: z.int().min(1).max(5),
});
export type Offer = z.infer<typeof offerSchema>;
export const boardSchema = z.strictObject({
  seed: z.uint32(), draws: z.int().nonnegative(), chapter: z.string(),
  board: z.array(offerSchema).max(5).refine(rows => new Set(rows.map(r => r.quest)).size === rows.length),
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

type Company = {
  quests: Board; battles: unknown[]; party: { character: string }[];
  progress: { character: string; level: number }[];
};

export function fillBoard(save: Company, chapter: string, pool: Notice[]): Board {
  const old = save.quests;
  const board = old.chapter !== chapter || !save.battles.length ? [] :
    old.board.filter(o => pool.some(q => q.id === o.quest));
  const next = { ...old, chapter, board, seen: { ...old.seen } };
  if (!save.battles.length || !save.party.length) return next;
  const levels = save.party.map(m => save.progress.find(p => p.character === m.character)!.level).sort((a,b) => b-a);
  function scale(q: Notice) {
    const size = Math.min(levels.length, q.max);
    const level = Math.floor(levels.slice(0,size).reduce((a,b) => a+b,0) / size);
    return { size, level };
  }
  const eligible = pool.filter(q => scale(q).level >= q.from);
  while (board.length < 5) {
    const options = candidates(eligible, board.map(o => pool.find(q => q.id === o.quest)!), next.seen);
    if (!options.length) break;
    const choice = options[draw(next,options.length)];
    next.seen[choice.id] = next.draws;
    board.push({ quest: choice.id, ...scale(choice), days: 3 + draw(next,3) });
  }
  return next;
}

export function dusk(quests: Board, completed?: string): Board {
  const board = quests.board.filter(o => o.quest !== completed && o.days > 1)
    .map(o => ({ ...o, days: o.days - 1 }));
  return { ...quests, board };
}
