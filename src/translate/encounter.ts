import { wildKind } from "./registries";
import { beasts } from "./beastChoice";
import { z } from "zod";
import difficulty from "../../data/encounter_difficulty.json";
import { validateBattleConfig } from "./battleConfig";
import { battleLevel, fixedUnit, partySize, type ScaledBattle } from "./fixedBattle";
import { canStartWith, classes, starters } from "./storyField";

const id = z.string().trim().min(1);
const flag = z.literal(true).optional();
const line = id.regex(/^[^\r\n]+$/);
const origin = z.enum(starters);
const cast = z.strictObject({
  class: origin.optional(), beast: wildKind.optional(), promotion: id.optional(), weapon: id.optional(),
  leader: flag, flees: flag, role: line.max(24).optional(), character: id.optional(),
}).superRefine((entry, ctx) => {
  if (entry.beast) {
    for (const field of ["class", "promotion", "weapon", "flees", "character"] as const) {
      if (entry[field] !== undefined) ctx.addIssue({ code: "custom", path: [field], message: "A wild beast cannot have " + field });
    }
    return;
  }
  if (!entry.class) return ctx.addIssue({ code: "custom", message: "Give a cast entry either class or beast." });
  const result = fixedUnit.safeParse({ id: entry.character ?? "enemy", faction: "enemy", name: "enemy",
    roster_ref: entry.class, promotion: entry.promotion, weapon: entry.weapon });
  if (!result.success) for (const issue of result.error.issues) {
    ctx.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
});
const guest = z.strictObject({
  character: id, class: origin, weapon: id.optional(), must_stand: flag,
}).refine(g => !g.weapon || canStartWith(g.class, g.weapon), "Guest cannot use this weapon.");

export const encounterSchema = z.strictObject({
  title: line.max(40), description: line.max(120),
  goal: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("defeat_all") }),
    z.strictObject({ type: z.literal("defeat_leader") }),
    z.strictObject({ type: z.literal("survive"), turns: z.int().min(2).max(20) }),
  ]),
  difficulty: z.enum(Object.keys(difficulty.bands) as (keyof typeof difficulty.bands)[]),
  ambush: z.boolean(), cast: z.array(cast).min(1).max(12), guests: z.array(guest).max(4).default([]),
}).superRefine((fight, ctx) => {
  const count = fight.cast.filter(e => e.leader).length;
  if (count > 1 || !count && (fight.goal.type === "defeat_leader" || "leader" in difficulty.bands[fight.difficulty])) {
    ctx.addIssue({ code: "custom", message: "Give this encounter one leader." });
  }
});

export type Encounter = z.infer<typeof encounterSchema>;
export type Naming = { seed: string; characters?: { id: string; name: string }[] };

export function fitCast(fight: Encounter, size: number, level?: number) {
  const band = difficulty.bands[fight.difficulty];
  // Only the authored level affects headcount. The player's shift applies later.
  const fewer = level !== undefined && level + band.offset < 1 && "fewerAtFloor" in band ? band.fewerAtFloor : 0;
  const count = Math.max(1, Math.min(difficulty.limit, partySize.parse(size) + band.extra - fewer));
  const rows = fight.cast.map((entry, index) => ({ entry, index, repeat: 0 }));
  while (rows.length > count) {
    let drop = rows.findLastIndex(({ entry: e }) => !e.leader && !e.character);
    if (drop < 0) drop = rows.findLastIndex(({ entry: e }) => !e.leader);
    rows.splice(drop, 1);
  }
  const pool = rows.filter(({ entry: e }) => !e.leader && !e.character);
  for (let i = 0; pool.length && rows.length < count; i++) {
    rows.push({ ...pool[i % pool.length], repeat: 1 + Math.floor(i / pool.length) });
  }
  return rows;
}

// Compile to the same validated file format as the scaled practice battles.
export function buildEncounter(input: Encounter, level: number, size: number, seed: string, characters: Naming["characters"] = []) {
  const fight = encounterSchema.parse(input);
  battleLevel.parse(level);
  const band = difficulty.bands[fight.difficulty];
  const rows = fitCast(fight, size, level);
  const reserved = new Set([...characters.map(c => c.id), ...fight.guests.map(g => g.character),
    ...fight.cast.map(c => c.character)]);
  function ids(prefix: string) {
    let serial = 0;
    return () => {
      do { serial++; } while (reserved.has(prefix + serial));
      return prefix + serial;
    };
  }
  const enemyId = ids("enemy_");
  const slotId = ids("slot_");
  const enemies = rows.map(({ entry: e }) => ({
    id: e.character ?? enemyId(), roster_ref: e.beast ?? e.class, faction: "enemy",
    name: characters.find(c => c.id === e.character)?.name ?? e.role
      ?? (e.beast ? beasts.find(b => b.id === e.beast)!.name : classes.get(e.class!)!.name),
    promotion: e.promotion, weapon: e.weapon,
    level_offset: e.leader && "leader" in band ? band.leader : band.offset,
  }));
  const guests = fight.guests.map(g => ({ id: g.character, roster_ref: g.class, faction: "ally", guest: true }));
  const slots = [...starters, "unit_scout_attack", "unit_mage_speed"].slice(0, size)
    .map(ref => ({ id: slotId(), roster_ref: ref, faction: "ally" }));
  const goal = fight.goal;
  const win = goal.type === "survive" ? { type: "survive_turns", turns: goal.turns }
    : goal.type === "defeat_leader" ? { type: "defeat_target", target_id: enemies[rows.findIndex(r => r.entry.leader)].id }
    : goal;
  const result = validateBattleConfig({
    schema_version: "1.4", narrative_context: fight.description, environment: { tags: [] },
    deployment: { ambush: fight.ambush }, units: [...slots, ...guests, ...enemies],
    objectives: { win: [win], lose: fight.guests.filter(g => g.must_stand)
      .map(g => ({ type: "defeat_target", target_id: g.character })) },
    exit_triggers: enemies.filter((_, i) => rows[i].entry.flees).map(e => ({
      target_id: e.id, condition: "hp_below_pct", threshold: difficulty.fleeBelow, action: "flee_battle",
    })),
  }, { encounter: true });
  if (!result.ok) throw Error(result.errors.join(" "));
  if (result.config.schema_version !== "1.4") throw Error("Expected a scaled battle.");
  return { config: result.config, stash: [], seed, guests: fight.guests, characters,
    cast: enemies.map((u, i) => ({ id: u.id, ...rows[i] })) } satisfies ScaledBattle;
}
