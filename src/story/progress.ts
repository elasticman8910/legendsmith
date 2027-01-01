import { destinations } from "./reactions";
import { weaponsById } from "../translate/weapons";
import { z } from "zod";
import index from "../../data/battles/index.json";
import data from "../../data/progression.json";
import { statsAtLevel } from "../engine/core/battleState";
import { exactStat, growthStep, stepUnits, type Focus, type Stat } from "../engine/core/focus";
import { earned } from "../translate/classTree";
import { promotionsFor, qualifies } from "../translate/promotions";
import { classes, memberChoices, progressSchema, setGrowthFocus } from "../translate/storyField";
import { fieldMember } from "./lineupBattle";
import type { Member } from "./party";
import type { BattleInstruction, SavedStory, Story } from "./schema";

const amount = z.int().positive();
const costs = z.array(amount).length(39);
const rules = z.strictObject({
  costs, historicalCosts: costs,
  reward: z.strictObject({ easy: amount, even: amount, hard: amount, "mini-boss": amount, horde: amount, boss: amount }),
  above: amount, below: amount, minimum: amount, loss: amount, floor: amount,
}).parse(data);

export const xpNeeded = (level: number) => rules.costs[level - 1] ?? 0;
type Balance = { level: number; xp: number };
function carry<T extends Balance>(row: T, award: number) {
  let { level, xp } = row;
  xp += award;
  while (level < 40 && xp >= xpNeeded(level)) {
    xp -= xpNeeded(level++);
  }
  return { ...row, level, xp: level === 40 ? 0 : xp };
}

// Keep historical maxima when tuning costs. Carry a formerly valid balance forward.
export const memberProgress = progressSchema.safeExtend({
  character: z.string().trim().min(1), xp: z.int().nonnegative(),
}).refine(({ level, xp }) => level === 40 ? xp === 0 :
  xp < Math.max(xpNeeded(level), rules.historicalCosts[level - 1])).transform(row => carry(row, 0));
type Row = z.infer<typeof memberProgress>;
type RecordEntry = SavedStory["battles"][number];

type Fight = Pick<BattleInstruction, "level" | "battle"> & {
  encounter?: Pick<NonNullable<BattleInstruction["encounter"]>, "difficulty">;
};
export type XP = "normal" | "none" | "double";
export type BattleOptions = { enemy_shift?: number; xp?: XP };

export function recordOptions(save: SavedStory, options: BattleOptions) {
  if (!save.story_mode) return {};
  return {
    ...(options.enemy_shift && { enemy_shift: options.enemy_shift }),
    ...(options.xp && options.xp !== "normal" && { xp: options.xp }),
  };
}

function payout(amount: number, xp: XP = "normal") {
  return xp === "none" ? 0 : xp === "double" ? amount * 2 : amount;
}

export const baseAward = (difficulty: keyof typeof rules.reward, xp?: XP) => payout(rules.reward[difficulty], xp);

function fightLevel(fight: Fight) {
  return fight.level ?? index.find(b => b.id === fight.battle)?.level ?? 1;
}

export function award<T extends Balance>(row: T, fight: Fight, outcome: RecordEntry["outcome"], choice?: XP) {
  const diff = fightLevel(fight) - row.level;
  const percent = Math.max(rules.minimum, 100 + diff * (diff > 0 ? rules.above : rules.below));
  const base = baseAward(fight.encounter?.difficulty ?? "even");
  const xp = payout(Math.round(base * percent * (outcome === "defeat" ? rules.loss : 100) / 10000), choice);
  return { xp, after: carry(row, xp) };
}

export function startLevel(story: Story, scene: string) {
  const scenes = new Map(story.scenes.map(s => [s.id, s.next]));
  const queue = new Set([scene]);
  for (const id of queue) {
    const next = scenes.get(id);
    if (next?.type === "battle") return fightLevel(next);
    if (next?.type === "goto" || next?.type === "chapter_end") for (const target of destinations(next.scene)) queue.add(target);
    if (next?.type === "choices") for (const choice of next.choices) queue.add(choice.goto);
  }
  return 1;
}

export function expectedLevel(story: Story, save: SavedStory) {
  let balance: Balance | undefined;
  for (const record of save.battles) {
    const fight = story.scenes.find(s => s.id === record.scene_id)?.next;
    if (fight?.type !== "battle") continue;
    balance = award(balance ?? { level: fightLevel(fight), xp: 0 }, fight, record.outcome).after;
  }
  return balance?.level ?? startLevel(story, save.after ?? save.scene_id);
}

function initial(m: Member, level: number, setups: SavedStory["setups"]): Row {
  const { focus } = memberChoices(fieldMember(m, setups), level);
  return { character: m.character, level, xp: 0, growth: [{ from: 1, focus: [...focus] }] };
}

export function migrateProgress(story: Story, save: SavedStory): SavedStory {
  const scene = story.scenes.find(s => s.id === save.scene_id);
  const last = story.scenes.find(s => s.id === save.battles.at(-1)?.scene_id)?.next;
  const waiting = scene?.next.type === "battle" && save.line_index === scene.lines.length;
  const level = waiting ? fightLevel(scene.next as BattleInstruction)
    : last?.type === "battle" ? fightLevel(last) : startLevel(story, save.scene_id);
  const setups = structuredClone(save.setups);
  const former = new Map((story.party ?? []).map(m => [m.character, m]));
  for (const id of save.remembered) {
    for (const entry of story.scenes.find(s => s.id === id)?.remember ?? []) {
      if (entry.type === "recruit") former.set(entry.character, entry);
    }
  }
  for (const record of save.battles) for (const id of record.dead) former.delete(id);
  for (const m of save.party) former.delete(m.character);
  const progress = [...save.party, ...former.values()].map(m => {
    const { promotion } = memberChoices(fieldMember(m, setups), level);
    let row = setups.find(s => s.character === m.character);
    if (promotion && row?.setup.promotion === undefined) {
      if (!row) {
        row = { character: m.character, setup: {}, loadouts: [] };
        setups.push(row);
      }
      row.setup.promotion = promotion.key;
    }
    return initial(m, level, save.setups);
  });
  for (const row of setups) delete row.setup.focus;
  return { ...save, setups, progress };
}

export function train(save: SavedStory, id: string, focus: Focus) {
  return save.progress.map(row => row.character !== id ? row : {
    ...row, growth: setGrowthFocus(row.growth, save.battles.length ? row.level : 1, focus),
  });
}

export function atEntry(story: Story, before: SavedStory, next: SavedStory, previousChapter?: string) {
  if (!next.party.length) return next;
  const first = !next.battles.length;
  const average = first ? startLevel(story, next.scene_id) : Math.floor(before.party.reduce((sum, m) =>
    sum + before.progress.find(p => p.character === m.character)!.level, 0) / before.party.length);
  if (first && next.party.every(m => next.progress.some(row => row.character === m.character &&
    row.level === average && !row.xp && row.growth.length === 1))) return next;
  const chapter = story.scenes.find(s => s.id === next.scene_id)?.chapter;
  const floor = !first && previousChapter && previousChapter !== chapter ? expectedLevel(story, next) - rules.floor : 0;
  const rows = new Map(next.progress.map(r => [r.character, r]));
  for (const m of next.party) {
    const row = rows.get(m.character);
    const joined = !before.party.some(p => p.character === m.character);
    const minimum = Math.max(floor, joined ? average : 1);
    if (!row) rows.set(m.character, initial(m, Math.max(average, minimum), next.setups));
    else if (first) rows.set(m.character, { ...row, level: average, xp: 0, growth: [row.growth[0]] });
    else if (row.level < minimum) rows.set(m.character, { ...row, level: minimum, xp: 0 });
  }
  return { ...next, progress: [...rows.values()] };
}

export function rewards(save: SavedStory, fight: Fight, record: Pick<RecordEntry, "lineup" | "dead" | "outcome"> & { xp?: XP }) {
  return record.lineup.flatMap(id => {
    const member = save.party.find(m => m.character === id);
    const before = save.progress.find(p => p.character === id);
    return member && before && !record.dead.includes(id)
      ? [{ member, before, ...award(before, fight, record.outcome, record.xp) }] : [];
  });
}

export function canPromote({ ref, level, promotion, training }: ReturnType<typeof memberChoices>) {
  if (promotion) return false;
  const { stats } = statsAtLevel(classes.get(ref)!, level, undefined, training);
  return promotionsFor(ref).some(path => qualifies(path.needs, level, stats));
}

// The sheet rounds for display. Compare the underlying sixtieths for the percentage.
export function levelStats(member: Member, setups: SavedStory["setups"], row: Row) {
  const { ref, promotion, steps, gear, weapon } = memberChoices(fieldMember(member, setups, [row]), row.level);
  const role = classes.get(ref)!;
  const gains = earned(promotion, row.level, promotion && steps[promotion.key]).stats;
  const paths = promotion?.needs.stats.map(n => n.stat) ?? [];
  const { stats, gearGains } = statsAtLevel(role, row.level, undefined, row.growth, weaponsById.get(weapon), gains, paths, gear);
  function exact(stat: Stat) {
    const total = row.growth.reduce((sum, segment, i) => sum +
      ((row.growth[i + 1]?.from ?? row.level) - segment.from) * growthStep(stat, segment.focus), 0);
    return exactStat(role.stats[stat], total, gains.filter(s => s === stat).length * stepUnits(role.stats, stat, paths)) + (gearGains?.[stat] ?? 0);
  }
  return { stats, exact };
}
