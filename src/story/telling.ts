import { closeRoad } from "./road";
import { shiftedLevel } from "../translate/fixedBattle";
import { z } from "zod";
import data from "../../data/telling.json";
import battles from "../../data/battles/index.json";
import { fitCast } from "../translate/encounter";
import { itemsById } from "../translate/itemRegistry";
import { mandatory, unitId, type Member } from "./party";
import { dusk, fillBoard, type Notice } from "./quests";
import type { BattleInstruction, SavedStory, Story } from "./schema";
import type { BattleSummary } from "../translate/battleSummary";

const percent = z.int().min(0).max(100);
const rates = z.strictObject({ easy: percent, even: percent, hard: percent, horde: percent, "mini-boss": percent, boss: percent });
const lines = z.array(z.string().min(1)).nonempty();
const endings = z.strictObject({ victory: lines, defeat: lines });
const rules = z.strictObject({
  victory: rates, downed: rates, wounded: rates, level: percent, empty: percent, minimum: percent, maximum: percent,
  defeat: z.strictObject({ downed: percent, wounded: percent }),
  rest: z.strictObject({ wounded: z.literal(1), downed: z.literal(2) }),
  home: endings, away: endings, battle: endings,
}).parse(data);

type Difficulty = keyof typeof rules.victory;
type Outcome = BattleSummary["outcome"];
export type Fate = "unhurt" | "wounded" | "downed" | "killed";
export type Account = { outcome: Outcome; fates: Record<string, Fate>; words?: string };
export type Told = { told: true; wounded: string[]; words?: string };
export type Mission = Pick<BattleInstruction, "required" | "lineup"> & { optionalHero?: boolean };
export type Rest = { character: string; fate: keyof typeof rules.rest; left: number; behind?: true };

export function available(party: Member[], battle: Mission, resting: Rest[], defaults = false) {
  const ready = party.filter(m => mandatory(m, battle) || !resting.some(r => r.character === m.character));
  return !defaults && !battle.optionalHero && ready.length < (battle.lineup?.max ?? 4) ? party : ready;
}

export type BattleReport = Pick<BattleSummary, "outcome" | "unit_fates"> & {
  units?: Extract<BattleSummary, { schema_version: "1.4" }>["units"];
  telling?: Told;
};

// Sent accounts use character IDs. Fought summaries use field IDs, including "hero".
function injuries(save: SavedStory, lineup: string[], result: BattleReport, down: string[]) {
  if (result.telling) return { down, wounded: result.telling.wounded };
  const hurt: { down: string[]; wounded: string[] } = { down: [], wounded: [] };
  if (save.mode !== "standard" || result.outcome !== "victory") return hurt;
  for (const member of save.party) {
    if (!lineup.includes(member.character)) continue;
    const id = unitId(member);
    const condition = result.units?.find(u => u.id === id)?.condition;
    if (condition === "wounded") hurt.wounded.push(member.character);
    // Older summaries and the test tools can only tell us who finished down.
    else if (condition === "downed" || result.unit_fates[id] === "down") hurt.down.push(member.character);
  }
  return hurt;
}

// Only results need to distinguish a new injury from an old rest carried through this fight.
export function recovery(save: SavedStory, lineup: string[], dead: string[], down: string[], result: BattleReport,
  awards: ReturnType<typeof import("./progress").rewards>) {
  const hurt = injuries(save, lineup, result, down);
  const resting = afterBattle(save.resting, lineup, dead, hurt.down, hurt);
  const paid = awards.map(row => {
    const id = row.member.character;
    return hurt.down.includes(id) || hurt.wounded.includes(id) ? { ...row, hurt: true } : row;
  });
  return { resting, paid };
}

export function afterBattle(resting: Rest[], lineup: string[], dead: string[], down: string[], hurt?: Told | { wounded: string[] }) {
  const rows = resting.filter(r => !dead.includes(r.character))
    .map(r => lineup.includes(r.character) ? { character: r.character, left: r.left, fate: r.fate } : { ...r, left: r.left - 1 }).filter(r => r.left);
  if (hurt) for (const character of lineup) {
    if (dead.includes(character)) continue;
    const fate = down.includes(character) ? "downed" : hurt.wounded.includes(character) ? "wounded" : null;
    if (!fate) continue;
    const row = rows.find(r => r.character === character);
    const left = rules.rest[fate];
    if (!row) rows.push({ character, fate, left });
    else if (left > row.left) Object.assign(row, { fate, left });
  }
  return rows;
}

export function changeDifficulty(save: SavedStory, now: string): SavedStory {
  if (save.mode_changed || save.mode === "hardcore") return save;
  return { ...save, mode: save.mode === "easy" ? "standard" : "easy", mode_changed: true, updated_at: now };
}

export function restDay(save: SavedStory, pool: Notice[], now: string, story?: Story): SavedStory {
  const next = { ...closeRoad(save), updated_at: now, day: save.day + 1, rest_days: [...save.rest_days, save.day],
    resting: afterBattle(save.resting, [], [], []), quests: dusk(save.quests) };
  return { ...next, quests: fillBoard(next, save.quests.chapter, pool, story) };
}

export function remedy(save: SavedStory, id: string) {
  const rest = save.resting.find(r => r.character === id);
  if (!rest || rest.behind) return;
  const effect = rest.fate === "wounded" ? "heal" : "revive";
  return save.bag.flatMap(stack => {
    const item = itemsById.get(stack.id)!;
    if (item.effect.type !== effect) return [];
    const strength = "fraction" in item.effect ? item.effect.fraction : 1;
    return [{ ...stack, strength, name: item.name }];
  }).sort((a,b) => a.strength - b.strength)[0];
}

export function treat(save: SavedStory, character: string, now: string): SavedStory {
  const item = remedy(save, character);
  if (!item) return save;
  return { ...save, updated_at: now, resting: save.resting.filter(r => r.character !== character),
    bag: save.bag.map(s => s.id === item.id ? { ...s, count: s.count - 1 } : s).filter(s => s.count) };
}

export function chance(difficulty: Difficulty, level: number, levels: number[], places: number) {
  const mean = levels.reduce((sum,n) => sum + n, 0) / levels.length;
  const value = rules.victory[difficulty] + (mean - level) * rules.level - (places - levels.length) * rules.empty;
  return Math.max(rules.minimum, Math.min(rules.maximum, value));
}

// Independent draws keep a member's fate stable across reordering and never advance the board.
export function draw(seed: string, key: string) {
  let hash = 2166136261;
  for (const c of seed + "/" + key) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
  hash = Math.imul(hash ^ hash >>> 16, 0x21f0aaad);
  hash = Math.imul(hash ^ hash >>> 15, 0x735a2d97);
  return ((hash ^ hash >>> 15) >>> 0) / 4294967296;
}

export function others(battle: BattleInstruction) {
  const fight = battle.encounter;
  const cast = fight?.cast ? fitCast(fight, battle.lineup?.max ?? 4) : [];
  const guests = fight?.guests ?? (battle.guests ?? []).map(character =>
    ({ character, must_stand: battle.battle === "protect-the-villager" && character === "villager" }));
  return [
    ...guests.map(g => ({ character: g.character, enemy: false, required: !!g.must_stand })),
    ...cast.flatMap(({entry}) => entry.character ? [{ character: entry.character, enemy: true,
      required: !!entry.leader && fight?.goal.type === "defeat_leader" }] : []),
  ];
}
export function otherFates(battle: BattleInstruction, outcome: Outcome): Account["fates"] {
  return Object.fromEntries(others(battle).map(o => [o.character,
    (outcome === "victory" ? o.enemy : !o.enemy && o.required) ? "downed" : "unhurt"]));
}

export function contradiction(battle: BattleInstruction, account: Account) {
  if (account.outcome !== "victory") return;
  return others(battle).find(o => {
    const standing = !account.fates[o.character] || account.fates[o.character] === "unhurt";
    return o.required && (o.enemy ? standing : !standing);
  });
}

export function suggest(save: SavedStory, battle: BattleInstruction, lineup: string[], quest?: Notice, shift = 0) {
  const difficulty = quest?.difficulty ?? battle.encounter?.difficulty ?? "even";
  const level = battle.level ?? battles.find(b => b.id === battle.battle)?.level ?? 1;
  const size = battle.lineup?.max ?? 4;
  const places = Math.min(size, available(save.party,battle,save.resting).length);
  const levels = lineup.map(id => save.progress.find(p => p.character === id)?.level ?? level);
  const seed = JSON.stringify([save.quests.seed, ...(quest ? [quest.id, save.day] : [save.scene_id])]);
  const won = draw(seed,"outcome") * 100 < chance(difficulty,shiftedLevel(level, save.story_mode ? shift : 0),levels,places);
  const outcome = won ? "victory" : "defeat";
  const down = won ? rules.downed[difficulty] : rules.defeat.downed;
  const hurt = won ? rules.wounded[difficulty] : rules.defeat.wounded;
  const fates = otherFates(battle,outcome);
  for (const id of lineup) {
    const n = draw(seed,"member/" + id) * 100;
    fates[id] = n < down ? "downed" : n < down + hurt ? "wounded" : "unhurt";
  }
  const hero = save.party.some(m => m.protagonist && lineup.includes(m.character));
  const pool = (quest ? hero ? rules.away : rules.home : rules.battle)[outcome];
  const account: Account = { outcome, fates };
  return { account, line: pool[Math.floor(draw(seed,"line") * pool.length)] };
}

export function report(save: SavedStory, lineup: string[], account: Account) {
  const { outcome, fates } = account;
  const words = account.words?.trim();
  const wounded = lineup.filter(id => fates[id] === "wounded");
  const unit_fates: BattleSummary["unit_fates"] = {};
  for (const [id, fate] of Object.entries(fates)) {
    const member = save.party.find(m => m.character === id);
    if (member?.protagonist && fate === "killed") throw Error("The hero must live.");
    unit_fates[member ? unitId(member) : id] = fate === "killed" ? "dead" : fate === "downed" ? "down" : "standing";
  }
  const telling: Told = { told: true, wounded, ...(words && { words }) };
  return { outcome, unit_fates, telling, turns: null, items_used: [] };
}

export function writtenWords(story: Story, save: SavedStory) {
  const rows: { title: string; words: string }[] = [];
  let q = 0;
  for (const [i, record] of save.battles.entries()) {
    const fight = story.scenes.find(s => s.id === record.scene_id)?.next;
    if (record.words && fight?.type === "battle") {
      const title = fight.encounter?.title ?? battles.find(b => b.id === fight.battle)!.title;
      rows.push({ title, words: record.words });
    }
    while (save.quest_log[q]?.battles === i + 1) {
      const { title, words } = save.quest_log[q++];
      if (words) rows.push({title, words});
    }
  }
  return rows.reverse();
}
