import { treeSchema, grantId, options, stepLevels, type PartySteps, earned } from "./classTree";
import { z } from "zod";
import { equipped, equipmentList, weaponList } from "./weapons";
import data from "../../data/promotions.json";
import { statsAtLevel, type Training, type BattleState, type BattleUnit } from "../engine/core/battleState";
import { growingStats, type PartyFocus } from "../engine/core/focus";
import { loadRegistries } from "./registries";
import { equippedSkills, masteredSkill, skillsById } from "./skillRegistry";

const units = new Map(loadRegistries().roster.units.map(u => [u.id, u]));
const rosterId = z.string().refine(id => units.has(id), "Unknown promotion class");
export const promotionSchema = z.strictObject({
  schema_version: z.literal("1.16"),
  trees: z.record(z.string(), treeSchema),
  promotions: z.array(z.strictObject({
    hybrid: z.string().regex(/^[a-z_]+$/).optional(),
    move: z.int().positive().optional(), weapons: weaponList.optional(),
    equipment: equipmentList.optional(),
    mount: z.literal("horse").optional(), shield_with: weaponList.optional(),
    base: rosterId, variant: rosterId, name: z.string().min(1), letters: z.string().regex(/^[A-Z]{2}$/),
    skills: z.array(z.string().refine(id => skillsById.has(id), "Unknown promotion skill")).min(1)
      .refine(ids => new Set(ids).size === ids.length, "Duplicate promotion skill"),
    needs: z.strictObject({
      level: z.int().min(1).max(40),
      stats: z.array(z.strictObject({ stat: z.enum(growingStats), value: z.int().positive() }))
        .refine(items => new Set(items.map(i => i.stat)).size === items.length, "Repeated stat"),
    }),
  }).refine(p => p.needs.stats.length === (p.hybrid ? 2 : 1), "Wrong number of stat requirements"))
    .refine(rows => new Set(rows.flatMap(row => [row.base, row.variant].map(id =>
      promotionKey(id, row.hybrid)))).size === rows.length * 2, "Duplicate promotion choice"),
}).refine(({ promotions, trees }) => promotions.every(p => {
  if (p.shield_with) {
    const choices = p.weapons ?? [];
    if (!p.mount || !p.shield_with.every(id => choices.includes(id))) return false;
  }
  const tree = trees[p.letters];
  if (!tree || !promotions.some(base => base.base === p.base && !base.hybrid)) return false;
  if (tree[19] && "creature_skills" in tree[19] &&
      !p.skills.some(id => skillsById.get(id)?.effect.type === "summon")) return false;
  return [tree[13], tree[22]].every(step => {
    const stats = options(step).map(grantId);
    return stats.length === p.needs.stats.length && p.needs.stats.every(n => stats.includes(n.stat));
  });
}), "Each class needs matching stat steps and only summoners can grant creature skills");

// Bare roster IDs retain their original meaning in existing saves.
export function promotionKey(id: string, hybrid?: string) {
  return hybrid ? id + ":" + hybrid : id;
}

const { promotions, trees } = promotionSchema.parse(data);

export function promotionsFor(id: string) {
  return promotions.filter(p => p.base === id || p.variant === id).map(rule => {
    const original = units.get(id)!.name;
    const mainStat = promotions.find(p => p.base === rule.base && !p.hybrid)!.needs.stats[0].stat;
    return { ...rule, original, mainStat, tree: trees[rule.letters], key: promotionKey(id, rule.hybrid),
      name: original.replace(units.get(rule.base)!.name, rule.name),
      skills: rule.skills.map(skill => skillsById.get(skill)!) };
  });
}

export function promotionFor(id: string) {
  return promotionsFor(id).find(p => !p.hybrid);
}

export function selectedPromotion(id: string, chosen: string[]) {
  return promotionsFor(id).find(p => chosen.includes(p.key));
}

export function changePromotion(chosen: string[], id: string, key?: string) {
  const rest = chosen.filter(p => p.split(":")[0] !== id);
  return key ? [...rest, key] : rest;
}

type Needs = ReturnType<typeof promotionsFor>[number]["needs"];

export function qualifies(needs: Needs, level: number, stats: BattleUnit["stats"]) {
  return level >= needs.level && needs.stats.every(({ stat, value }) => stats[stat] >= value);
}

const stored = z.object({ promotions: z.array(z.string()) });

export function eligiblePromotions(saved: unknown, level: number, focus: PartyFocus, state: BattleState) {
  const ids = stored.safeParse(saved).data?.promotions ?? [];
  const seen = new Set<string>();
  return ids.filter(key => {
    const id = key.split(":")[0];
    if (seen.has(id)) return false;
    const rule = selectedPromotion(id, [key]);
    if (!rule || !focus[id]) return false;
    const mods = state.units.find(u => u.faction === "ally" && u.rosterRef === id)?.statMods;
    if (!qualifies(rule.needs, level, statsAtLevel(units.get(id)!, level, mods, focus[id]).stats)) return false;
    seen.add(id);
    return true;
  });
}

export function promotionGear(base?: string[], extra?: string[]) {
  return extra ? [...new Set([...(base ?? []), ...extra])] : base;
}

export function loadout(base: string[] | undefined, rule?: ReturnType<typeof promotionFor>, weapon?: string) {
  if (rule?.shield_with && weapon) return rule.shield_with.includes(weapon) ? ["shield"] : [];
  return promotionGear(base, rule?.equipment);
}

type Promotion = ReturnType<typeof promotionFor>;

export function classWeapons(id: string, rule?: Promotion) {
  const starting = units.get(id)!.weapons!;
  // A promotion without its own list keeps just the original weapon.
  return rule ? rule.weapons ?? [starting[0]] : starting;
}

export function weaponPath(id: string, weapon: string, paths = promotionsFor(id)) {
  return paths.find(p => !p.hybrid && classWeapons(id, p).includes(weapon))
    ?? paths.find(p => classWeapons(id, p).includes(weapon));
}

export function classMove(id: string, rule?: Promotion) {
  return rule ? rule.move ?? 4 : units.get(id)!.stats.move;
}

export function promotionWeapon(id: string, rule?: Promotion, choice?: string) {
  return equipped(classWeapons(id, rule), choice);
}

export function switchWeapon(id: string, current: Promotion, next: Promotion, choice?: string) {
  const held = promotionWeapon(id, current, choice);
  const newSlayer = next?.letters === "SL" && current?.key !== next.key;
  return promotionWeapon(id, next, newSlayer ? undefined : held.id);
}

export function savedSteps(saved: unknown, promoted: string[]) {
  const stored = z.object({ steps: z.record(z.string(), z.unknown()) }).safeParse(saved).data?.steps;
  const result: PartySteps = {};
  for (const key of promoted) {
    const rule = selectedPromotion(key.split(":")[0], promoted);
    const picks = z.record(z.string(), z.unknown()).safeParse(stored?.[key]).data;
    if (!rule || !picks) continue;
    for (const level of stepLevels) {
      const step = rule.tree[level];
      if (!step || !("choose" in step)) continue;
      const grant = step.choose.find(g => grantId(g) === picks[level]);
      if (grant) (result[key] ??= {})[level] = grantId(grant);
    }
  }
  return result;
}

export function promoteUnit(unit: BattleUnit, chosen: string[], choices: WeaponChoices = {}, focus?: Training, steps?: PartySteps) {
  const rule = selectedPromotion(unit.rosterRef, chosen);
  if (!rule || !unit.level || !qualifies(rule.needs, unit.level, unit.stats) || unit.promotedLetters) return unit;
  const entry = units.get(unit.rosterRef)!;
  const weapon = promotionWeapon(entry.id, rule, choices[unit.rosterRef]);
  const gains = earned(rule, unit.level, steps?.[rule.key]);
  const equipment = loadout(entry.equipment, rule, weapon?.id);
  const mastered = gains.skills.some(s => s.effect.type === "rune_mastery");
  const { stats, exactSpeed } = statsAtLevel({ ...entry, stats: { ...entry.stats, move: classMove(entry.id, rule) }, equipment }, unit.level, unit.statMods, focus, weapon, gains.stats, rule.needs.stats.map(n => n.stat));
  const learned = [...unit.skills, ...(unit.unavailableSkills ?? []), ...rule.skills, ...gains.skills];
  const blessing = gains.skills.find(s => s.effect.type === "blessing")?.effect;
  const { skills, unavailableSkills } = equippedSkills(learned.map(s =>
    blessing?.type === "blessing" && s.effect.type === "heal" && "scale" in s.effect
      ? { ...s, range: blessing.reach, description: s.description.replace("an adjacent ally", "an ally within " + blessing.reach + " squares") }
      : masteredSkill(s, mastered)), weapon, equipment, classWeapons(entry.id, rule));
  return {
    ...unit,
    stats: { ...stats, range: weapon?.range ?? stats.range }, hp: stats.hp, maxHp: stats.hp, exactSpeed,
    ...(weapon && { weapon, attackType: weapon.attack_type }),
    name: unit.name.replace(rule.original, rule.name),
    ...(skills.some(s => s.effect.type === "spell_ward") && { ward: true }),
    ...(skills.some(s => s.judgment) && { judgment: 0 }),
    ...(gains.creatureSkills && { creatureSkills: gains.creatureSkills }),
    ...(rule.mount && { canRide: true as const }),
    promotedLetters: rule.letters,
    ...(equipment && { equipment }), ...(mastered && { rune: "fire" as const }),
    skills, unavailableSkills,
  };
}

export type WeaponChoices = Record<string, string>;

const storedWeapons = z.object({ weapons: z.record(z.string(), z.unknown()) });

export function weaponsFor(saved: unknown, promoted: string[]): WeaponChoices {
  const choices = storedWeapons.safeParse(saved).data?.weapons;
  const result: WeaponChoices = {};
  for (const { id, weapons } of units.values()) {
    if (!weapons) continue;
    const rule = selectedPromotion(id, promoted);
    const choice = choices?.[id];
    if (rule?.weapons || (typeof choice === "string" && classWeapons(id, rule).includes(choice))) {
      result[id] = promotionWeapon(id, rule, typeof choice === "string" ? choice : undefined).id;
    }
  }
  return result;
}

export function changedWeapons(previous: string[], next: string[], choices: WeaponChoices) {
  const result = { ...choices };
  for (const key of [...previous, ...next]) {
    const id = key.split(":")[0];
    const from = selectedPromotion(id, previous), to = selectedPromotion(id, next);
    if (from?.key !== to?.key) result[id] = switchWeapon(id, from, to, choices[id]).id;
  }
  return result;
}
