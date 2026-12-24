import { z } from "zod";
import { equipped, weaponList } from "./weapons";
import data from "../../data/promotions.json";
import { statsAtLevel, type BattleState, type BattleUnit } from "../engine/core/battleState";
import { growingStats, type PartyFocus } from "../engine/core/focus";
import { loadRegistries } from "./registries";
import { equippedSkills, skillsById } from "./skillRegistry";

const units = new Map(loadRegistries().roster.units.map(u => [u.id, u]));
const rosterId = z.string().refine(id => units.has(id), "Unknown promotion class");
export const promotionSchema = z.strictObject({
  schema_version: z.literal("1.4"),
  promotions: z.array(z.strictObject({
    hybrid: z.string().regex(/^[a-z_]+$/).optional(),
    weapons: weaponList.optional(),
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
});

// Bare roster IDs retain their original meaning in existing saves.
export function promotionKey(id: string, hybrid?: string) {
  return hybrid ? id + ":" + hybrid : id;
}

const { promotions } = promotionSchema.parse(data);

export function promotionsFor(id: string) {
  return promotions.filter(p => p.base === id || p.variant === id).map(rule => {
    const original = units.get(id)!.name;
    return { ...rule, original, key: promotionKey(id, rule.hybrid),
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

export function promotionWeapon(base: string[], rule?: ReturnType<typeof promotionFor>, choice?: string) {
  // Hybrids learn an alternative, while the pure Slayer equips the first new weapon.
  const fallback = rule?.hybrid ? base[0] : undefined;
  const valid = choice && (base.includes(choice) || rule?.weapons?.includes(choice));
  return equipped(base, rule?.weapons, valid ? choice : fallback);
}

export function promoteUnit(unit: BattleUnit, chosen: string[], choices: Record<string, string> = {}) {
  const rule = unit.faction === "ally" ? selectedPromotion(unit.rosterRef, chosen) : promotionFor(unit.rosterRef);
  if (!rule || !unit.level || !qualifies(rule.needs, unit.level, unit.stats) || unit.promotedLetters) return unit;
  const entry = units.get(unit.rosterRef)!;
  const base = entry.weapons;
  const weapon = base && promotionWeapon(base, rule, choices[unit.rosterRef]);
  const move = statsAtLevel(entry, unit.level, unit.statMods, undefined, weapon).stats.move;
  const learned = [...unit.skills, ...(unit.unavailableSkills ?? []), ...rule.skills];
  const { skills, unavailableSkills } = equippedSkills(learned, weapon, unit.equipment);
  return {
    ...unit,
    ...(weapon && { weapon, attackType: weapon.attack_type, stats: { ...unit.stats, move, range: weapon.range } }),
    name: unit.name.replace(rule.original, rule.name),
    promotedLetters: rule.letters,
    skills, unavailableSkills,
  };
}

export type WeaponChoices = Record<string, string>;

const storedWeapons = z.object({ weapons: z.record(z.string(), z.unknown()) });

export function weaponsFor(saved: unknown, promoted: string[]): WeaponChoices {
  const choices = storedWeapons.safeParse(saved).data?.weapons;
  const result: WeaponChoices = {};
  for (const key of promoted) {
    const id = key.split(":")[0];
    const rule = selectedPromotion(id, [key]);
    const base = units.get(id)?.weapons;
    if (!rule?.weapons || !base) continue;
    const choice = choices?.[id];
    result[id] = promotionWeapon(base, rule, typeof choice === "string" ? choice : undefined).id;
  }
  return result;
}
