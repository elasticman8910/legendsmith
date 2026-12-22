import { z } from "zod";
import { equipped, weaponList } from "./weapons";
import data from "../../data/promotions.json";
import { statsAtLevel, type BattleState, type BattleUnit } from "../engine/core/battleState";
import { growingStats, type PartyFocus } from "../engine/core/focus";
import { loadRegistries } from "./registries";
import { skillsById } from "./skillRegistry";

const units = new Map(loadRegistries().roster.units.map(u => [u.id, u]));
const rosterId = z.string().refine(id => units.has(id), "Unknown promotion class");
export const promotionSchema = z.strictObject({
  schema_version: z.literal("1.2"),
  promotions: z.array(z.strictObject({
    weapons: weaponList.optional(),
    base: rosterId, variant: rosterId, name: z.string().min(1), letters: z.string().regex(/^[A-Z]{2}$/),
    skills: z.array(z.string().refine(id => skillsById.has(id), "Unknown promotion skill")).min(1)
      .refine(ids => new Set(ids).size === ids.length, "Duplicate promotion skill"),
    needs: z.strictObject({
      level: z.int().min(1).max(40), stat: z.enum(growingStats), value: z.int().positive(),
    }),
  })).refine(rows => new Set(rows.flatMap(row => [row.base, row.variant])).size === rows.length * 2,
    "Duplicate promotion class"),
});

const { promotions } = promotionSchema.parse(data);

export function promotionFor(id: string) {
  const rule = promotions.find(p => p.base === id || p.variant === id);
  if (!rule) return;
  const original = units.get(id)!.name;
  return { ...rule, original, name: original.replace(units.get(rule.base)!.name, rule.name),
    skills: rule.skills.map(id => skillsById.get(id)!) };
}

type Needs = NonNullable<ReturnType<typeof promotionFor>>["needs"];

export function qualifies(needs: Needs, level: number, stats: BattleUnit["stats"]) {
  return level >= needs.level && stats[needs.stat] >= needs.value;
}

const stored = z.object({ promotions: z.array(z.string()) });

export function eligiblePromotions(saved: unknown, level: number, focus: PartyFocus, state: BattleState) {
  const ids = stored.safeParse(saved).data?.promotions ?? [];
  return [...new Set(ids)].filter(id => {
    const rule = promotionFor(id);
    if (!rule || !focus[id]) return false;
    const mods = state.units.find(u => u.faction === "ally" && u.rosterRef === id)?.statMods;
    return qualifies(rule.needs, level, statsAtLevel(units.get(id)!, level, mods, focus[id]).stats);
  });
}

export function promoteUnit(unit: BattleUnit, chosen: string[], choices: Record<string, string> = {}) {
  if (unit.faction === "ally" && !chosen.includes(unit.rosterRef)) return unit;
  const rule = promotionFor(unit.rosterRef);
  if (!rule || !qualifies(rule.needs, unit.level, unit.stats) || unit.promotedLetters) return unit;
  const base = units.get(unit.rosterRef)!.weapons;
  const weapon = base && equipped(base, rule.weapons, unit.faction === "ally" ? choices[unit.rosterRef] : undefined);
  return {
    ...unit,
    ...(weapon && { weapon, stats: { ...unit.stats, range: weapon.range } }),
    name: unit.name.replace(rule.original, rule.name),
    promotedLetters: rule.letters,
    skills: [...unit.skills, ...rule.skills].filter(s => !s.weapon || s.weapon === weapon?.id),
  };
}

export type WeaponChoices = Record<string, string>;

const storedWeapons = z.object({ weapons: z.record(z.string(), z.unknown()) });

export function weaponsFor(saved: unknown, promoted: string[]): WeaponChoices {
  const choices = storedWeapons.safeParse(saved).data?.weapons;
  const result: WeaponChoices = {};
  for (const id of promoted) {
    const extra = promotionFor(id)?.weapons;
    const base = units.get(id)?.weapons;
    if (!extra || !base) continue;
    const choice = choices?.[id];
    result[id] = equipped(base, extra, typeof choice === "string" ? choice : undefined).id;
  }
  return result;
}
