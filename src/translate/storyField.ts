import { gearSchema, type Gear } from "./gear";
import { face } from "./unitNames";
import { applyMode, type Mode } from "./mode";
import { z } from "zod";
import { createUnits, openingSide, statsAtLevel, type BattleState } from "../engine/core/battleState";
import type { Focus } from "../engine/core/focus";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { placeBeasts } from "../engine/core/beasts";
import { slotsFor } from "../engine/core/carriedItems";
import { focusSchema, loadRegistries } from "./registries";
import { stackSchema, type Bag } from "./itemRegistry";
import { beastsFor, withBeasts } from "./beastChoice";
import { trainUnit } from "./standaloneParty";
import { classWeapons, promotionsFor, promotionWeapon, qualifies, savedSteps } from "./promotions";

const levelSchema = z.int().min(1).max(40);
const segmentSchema = z.strictObject({ from: levelSchema, focus: focusSchema });
export const growthSchema = z.array(segmentSchema).min(1).max(40).refine(history =>
  history.every(({ from }, i) => i === 0 ? from === 1 : from > history[i - 1].from),
  "Growth must start at 1 and increase strictly.");
export const progressSchema = z.strictObject({ level: levelSchema, growth: growthSchema })
  .refine(({ level, growth }) => growth.every(segment => segment.from <= level),
    "Growth cannot start above the member's level.");

type Growth = z.infer<typeof growthSchema>;
export function setGrowthFocus(history: Growth, level: number, focus: Focus): Growth {
  const segment = segmentSchema.parse({ from: level, focus });
  const current = history.findLast(s => s.from <= level)!.focus;
  if (current.length === focus.length && current.every(stat => focus.includes(stat))) return history;
  return [...history.filter(s => s.from < level), segment];
}

const id = z.string().trim().min(1);
const slot = stackSchema.shape.id.nullable();
export const setupSchema = z.strictObject({
  promotion: id.nullable().optional(), weapon: id.optional(), beast: id.optional(),
  focus: focusSchema.optional(),
  steps: z.strictObject({ "13": id.optional(), "22": id.optional() }).optional(),
  items: z.tuple([slot, slot]).optional(),
});
export type Setup = z.infer<typeof setupSchema>;
export type FieldMember = { gear?: Gear; id: string; unit: string; setup?: Setup; weapon?: string; progress?: z.infer<typeof progressSchema> };
export type FieldParty = { mode?: Mode; members: FieldMember[]; guests: string[]; stash: Bag };

const { roster } = loadRegistries();
export const classes = new Map(roster.units.map(u => [u.id, u]));
export const starters = ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage", "unit_acolyte", "unit_monk"] as const;
const legacy = new Map([
  ["unit_hero_swordsman", { ref: "unit_fighter", weapon: "sword" }],
  ["unit_knight", { ref: "unit_guard" }],
  ["unit_mage", { ref: "unit_class_mage" }],
  ["unit_militia_archer", { ref: "unit_scout", weapon: "bow" }],
]);
export const storyUnit = id.refine(unit => starters.some(s => s === unit) || legacy.has(unit), "Unknown party unit.");

export function canStartWith(unit: string, weapon: string) {
  return storyUnit.safeParse(unit).success && classWeapons(legacy.get(unit)?.ref ?? unit).includes(weapon);
}

// Derive the loadout for this fight without rewriting preferences for later battles.
export function memberChoices(member: FieldMember, fightLevel: number) {
  const progress = member.progress === undefined ? undefined : progressSchema.parse(member.progress);
  const level = progress?.level ?? fightLevel;
  const origin = legacy.get(member.unit);
  const ref = origin?.ref ?? member.unit;
  const entry = classes.get(ref)!;
  const setup = setupSchema.safeParse(progress ? { ...member.setup, focus: undefined } : member.setup).data ?? {};
  const paths = promotionsFor(ref);
  const saved = paths.find(p => p.key === setup.promotion);
  const given = member.weapon ?? origin?.weapon;
  const starting = promotionWeapon(ref, undefined, given);
  const held = setup.weapon && canStartWith(ref, setup.weapon) ? setup.weapon : starting.id;
  const fallback = paths.find(p => !p.hybrid && classWeapons(ref, p).includes(held))
    ?? paths.find(p => classWeapons(ref, p).includes(held));
  const path = saved ?? (progress || setup.promotion === null ? undefined : fallback);
  const focus = progress?.growth.at(-1)?.focus ?? setup.focus ?? path?.needs.stats.map(n => n.stat) ?? entry.focus!;
  const training = progress?.growth ?? focus;
  const promotion = path && qualifies(path.needs, level, statsAtLevel(entry, level, undefined, training).stats)
    ? path : undefined;
  const weapon = [setup.weapon, given].find(w => w && classWeapons(ref, promotion).includes(w))
    ?? promotionWeapon(ref, promotion).id;
  const promotions = promotion ? [promotion.key] : [];
  const steps = savedSteps({ steps: promotion && { [promotion.key]: setup.steps } }, promotions);
  const beasts = beastsFor({ beasts: { [ref]: setup.beast } }, promotions);
  return { ref, level, training, focus, promotion, promotions, weapon, steps, beasts,
    ...(member.gear !== undefined && { gear: gearSchema.parse(member.gear) }) };
}

export function handOut(stash: Bag, members: Pick<FieldMember, "id" | "setup">[]) {
  const ids = members.map(m => m.id);
  const slots = Object.fromEntries(members.filter(m => m.setup?.items).map(m => [m.id, m.setup?.items]));
  return slotsFor(stash, ids, Object.keys(slots).length ? { slots } : undefined);
}

// The server supplies a scaled base. In a hidden formation this same operation
// runs against the redacted base, without loading a battle file in the browser.
export function fieldMembers(base: BattleState, { members, guests, stash, mode }: FieldParty): BattleState {
  const choices = members.map(m => memberChoices(m, base.fixedLevel!));
  const slots = handOut(stash, members);
  const recruits = members.map((m, i) => ({ id: m.id, roster_ref: choices[i].ref, faction: "ally" as const }));
  const joining = base.units.filter(u => u.guest && guests.includes(u.id));
  const units = [...recruits, ...joining.map(g => ({ id: g.id, roster_ref: g.rosterRef, faction: "ally" as const }))];
  const placement = placeUnits({ units }, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const team = createUnits({ units: recruits }, placement.positions, roster).flatMap((unit, i) => {
    const { ref, training, level, promotions, weapon, steps, beasts, gear } = choices[i];
    const trained = trainUnit(unit, level, { [ref]: training }, promotions, { [ref]: weapon }, steps, gear);
    const member = { ...trained, face: face(unit.id), slots: slots[unit.id] };
    return withBeasts([member], beasts);
  });
  team.push(...joining.map(g => ({ ...g, ...placement.positions[g.id] })));
  const enemies = base.units.filter(u => u.faction === "enemy");
  team.push(...enemies);
  const firstMover = enemies.length ? openingSide(team) : "ally";
  const lose = base.objectives.lose.filter(g => !("target_id" in g) || g.target_id !== "hero");
  if (mode !== "easy" && members.some(m => m.id === "hero")) {
    lose.push({ type: "unit_dies", target_id: "hero" });
  }
  const state: BattleState = { ...base, units: team, stash, bag: [], firstMover, phase: firstMover, objectives: { ...base.objectives, lose } };
  return applyMode(placeBeasts(state) ?? state, mode);
}

// A story with no named party fields the battle's default slots.
export function defaultStoryParty(base: BattleState, stash: Bag, mode?: Mode) {
  const allies = base.units.filter(u => u.faction === "ally" && !u.companion);
  const members = allies.filter(u => !u.guest).map(u => ({ id: u.id, unit: u.rosterRef }));
  return fieldMembers(base, { mode, members, guests: allies.filter(u => u.guest).map(u => u.id), stash });
}
