import { z } from "zod";
import index from "../../data/battles/index.json";
import data from "../../data/trade.json";
import { handOut } from "../translate/storyField";
import { itemsById, stackSchema } from "../translate/itemRegistry";
import { remaining } from "../engine/core/carriedItems";
import { baseAward } from "./progress";
import { roadQuest } from "./road";
import type { Notice } from "./quests";
import type { BattleInstruction, SavedStory, Story } from "./schema";

const amount = z.int().positive();
const share = z.number().positive().max(1);
const rules = z.strictObject({
  base: amount, perLevel: amount, rewardScale: amount, maximum: amount,
  questShare: share, atRisk: share, sellShare: share,
  prices: z.array(z.strictObject({ id: stackSchema.shape.id, price: amount })).nonempty()
    .refine(rows => new Set(rows.map(row => row.id)).size === rows.length),
}).parse(data);

export const goldSchema = z.int().nonnegative().transform(n => Math.min(n, rules.maximum)).catch(0);
export const balance = (gold: number, change: number) => Math.max(0, Math.min(rules.maximum, gold + change));

export function fightGold(level: number, difficulty: Notice["difficulty"]) {
  return Math.round((rules.base + level * rules.perLevel) * baseAward(difficulty) / rules.rewardScale);
}

export function storyGold(battle: BattleInstruction) {
  const source = index.find(row => row.id === battle.battle);
  const level = battle.level ?? source?.level;
  if (!level) return 0;
  if (battle.encounter) return fightGold(level, battle.encounter.difficulty);
  return source ? fightGold(level, "even") : 0;
}

type Job = Pick<Notice, "difficulty" | "kind">;
export function questGold(q: Job, level: number) {
  const full = fightGold(level, q.difficulty);
  return q.kind === "Bounty" ? full : Math.round(full * rules.questShare);
}

export function goldLost(save: SavedStory, fallen: number, size: number) {
  return save.mode === "standard" ? Math.floor(save.gold * rules.atRisk * fallen / size) : 0;
}

// Only the public notice is needed to value a past quest. Never load its enemy cast.
type History = {
  battles?: Pick<SavedStory["battles"][number], "outcome" | "scene_id">[];
  quest_log?: SavedStory["quest_log"];
};

export function legacyGold(story: Story, save: History, jobs: Notice[] = []) {
  let total = 0;
  for (const record of save.battles ?? []) {
    if (record.outcome !== "victory") continue;
    const battle = story.scenes.find(s => s.id === record.scene_id)?.next;
    if (battle?.type === "battle") total += storyGold(battle);
  }
  for (const record of save.quest_log ?? []) {
    if (record.outcome !== "done" || !record.level) continue;
    const job = jobs.find(row => row.id === record.quest);
    const road = !job && roadQuest(record.quest);
    if (job) total += questGold(job, record.level);
    else if (road) total += questGold({ kind: road.kind, difficulty: road.fight.difficulty }, record.level);
  }
  return balance(0, total);
}

export function market(story: Story, save: SavedStory) {
  if (!story.places) return { open: !!save.battles.length };
  // Visited is unique, so look through trips for repeat visits.
  const towns = story.places.filter(p => p.shop && save.visited?.includes(p.id));
  const isTown = (id: string) => towns.some(t => t.id === id);
  const last = save.trips?.findLast(t => isTown(t.to))?.to ?? save.visited?.findLast(isTown);
  const town = towns.find(p => p.id === save.place)
    ?? towns.find(p => p.id === last);
  return { open: !!town, name: town?.name };
}

export type Side = "buy" | "sell";

export function stock(save: SavedStory, side: Side) {
  const members = save.party.map(({ character }) => ({
    id: character, setup: save.setups.find(s => s.character === character)?.setup,
  }));
  const stacks = remaining(save.bag, handOut(save.bag, members));
  return rules.prices.flatMap(({ id, price }) => {
    const stack = stacks.find(s => s.id === id);
    const item = itemsById.get(id)!;
    if (side === "sell") {
      if (!stack?.count) return [];
      return [{ item, price: Math.floor(price * rules.sellShare), count: stack.count, limit: stack.count }];
    }
    const count = stack?.total ?? 0;
    const limit = Math.min(stackSchema.shape.count.maxValue! - count, Math.floor(save.gold / price));
    return [{ item, price, count, limit }];
  });
}

export function trade(story: Story, save: SavedStory, side: Side, id: string, quantity: number, now: string) {
  if (!market(story, save).open || !Number.isInteger(quantity) || quantity < 1) return save;
  const row = stock(save, side).find(r => r.item.id === id);
  if (!row || quantity > row.limit) return save;
  const change = side === "buy" ? quantity : -quantity;
  const bag = save.bag.map(s => s.id === id ? { id, count: s.count + change } : s).filter(s => s.count);
  if (!save.bag.some(s => s.id === id)) bag.push({ id, count: quantity });
  return { ...save, updated_at: now, bag, gold: balance(save.gold, -change * row.price) };
}
