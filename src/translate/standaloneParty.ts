import { earned } from "./classTree";
import { enemyGear, type Gear } from "./gear";
import { nameUnits, unitClass } from "./unitNames";
import { beastsFor, withBeasts } from "./beastChoice";
import { placeBeasts, type BeastChoices } from "../engine/core/beasts";
import type { PartySteps } from "./classTree";
import { equippedSkills } from "./skillRegistry";
import { promoteUnit, promotionWeapon, promotionFor, qualifies, savedSteps, selectedPromotion, weaponsFor, type WeaponChoices } from "./promotions";
import { equipItems, type Loadout } from "../engine/core/carriedItems";
import { z } from "zod";
import data from "../../data/test_party.json";
import { createUnits, openingSide, statsAtLevel, type Training, type BattleUnit, type BattleState } from "../engine/core/battleState";
import type { PartyFocus } from "../engine/core/focus";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { focusSchema, loadRegistries } from "./registries";

const { roster } = loadRegistries();
const unique = (ids: string[]) => new Set(ids).size === ids.length;
export const testPartySchema = z.strictObject({
  schema_version: z.literal("1.0"),
  units: z.array(z.string().refine(id => roster.units.some(u => u.id === id), "Unknown roster ID"))
    .length(12).refine(unique, "Duplicate party member"),
});

export const candidates = testPartySchema.parse(data).units;
const storedFocus = z.object({ focus: z.record(z.string(), z.unknown()) });

export function focusForParty(saved?: unknown): PartyFocus {
  const stored = storedFocus.safeParse(saved).data?.focus;
  const result: PartyFocus = {};
  for (const unit of roster.units) {
    if (unit.focus && candidates.includes(unit.id)) {
      result[unit.id] = focusSchema.safeParse(stored?.[unit.id]).data ?? unit.focus;
    }
  }
  return result;
}

const selection = z.array(z.enum(candidates)).min(1).refine(unique);
export const levelChoices = [1, 5, 10, 20, 30, 40];
const preference = z.object({
  lineup: z.unknown(),
  level: z.number().refine(n => levelChoices.includes(n)).catch(1),
});

export function defaultTicks(state: BattleState) {
  return state.units.filter(u => !u.companion && !u.guest && u.faction === "ally").map(u => u.rosterRef);
}

export const sizeChoices = [3, 4, 5, 6];

const practiceSave = z.object({
  enemy: z.object({ size: z.int().min(1).max(8) }),
  level: z.int().refine(n => levelChoices.includes(n)),
  lineup: selection,
}).passthrough();

export function practicePreferences(state: BattleState, max: number, value: unknown) {
  const saved = practiceSave.safeParse(value).data;
  if (!saved || saved.lineup.length > saved.enemy.size) {
    return { size: max, chosen: defaultTicks(state), level: state.fixedLevel!, saved: null };
  }
  return { size: saved.enemy.size, chosen: saved.lineup, level: saved.level, saved };
}

export function preferencesFor(state: BattleState, max: number, saved: unknown) {
  // Older entries were just an array of roster IDs.
  const entry = preference.safeParse(saved);
  const { lineup, level } = entry.success ? entry.data : { lineup: saved, level: 1 };
  const result = selection.safeParse(lineup);
  const chosen = result.success && result.data.length <= max
    ? state.fixedLevel ? result.data : candidates.filter(id => result.data.includes(id)) : defaultTicks(state);
  return { chosen, level: state.fixedLevel ?? level };
}

export function lineupFor(state: BattleState, max: number, saved: unknown) {
  return preferencesFor(state, max, saved).chosen;
}

export function togglePick(chosen: string[], id: string, max: number) {
  const next = candidates.filter(key => key === id ? !chosen.includes(key) : chosen.includes(key));
  return next.length && next.length <= max ? next : chosen;
}

export const enemyLimit = 5;

const savedEnemy = z.object({ enemy: z.object({ chosen: selection.max(enemyLimit) }).passthrough() });
const savedClasses = z.object({ promotions: z.array(z.string()) });

// Class choice drives training. Never trust saved focus or stat totals.
export function enemyTraining(level: number, chosen: string[], saved?: unknown) {
  const picks = savedClasses.safeParse(saved).data?.promotions ?? [];
  const focus: PartyFocus = {};
  const promotions: string[] = [];
  for (const id of candidates) {
    const picked = selectedPromotion(id, picks);
    const rule = picked && level >= picked.needs.level ? picked : promotionFor(id)!;
    const entry = roster.units.find(u => u.id === id)!;
    // Only untouched, unpromoted reserves still show their roster focus.
    const trained = rule.needs.stats.map(n => n.stat);
    const reserve = !chosen.includes(id) && !picks.includes(rule.key);
    focus[id] = reserve && !qualifies(rule.needs, level, statsAtLevel(entry, level).stats)
      ? entry.focus! : trained;
    if (qualifies(rule.needs, level, statsAtLevel(entry, level, undefined, focus[id]).stats)) {
      promotions.push(rule.key);
    }
  }
  return { promotions, focus, weapons: weaponsFor(saved, promotions),
    steps: savedSteps(saved, promotions), beasts: beastsFor(saved, promotions) };
}

export type EnemyLineup = ChosenEnemies | { size: number };
export type ChosenEnemies = ReturnType<typeof enemyTraining> & { chosen: string[] };

export function enemyFor(state: BattleState, level: number, saved?: unknown): ChosenEnemies {
  const data = savedEnemy.safeParse(saved).data?.enemy;
  const chosen = data ? candidates.filter(id => data.chosen.includes(id))
    : state.units.filter(u => !u.companion && u.faction === "enemy").map(u => u.rosterRef);
  return { chosen, ...enemyTraining(level, chosen, data) };
}

export function trainUnit(unit: BattleUnit, level: number, partyFocus: Record<string, Training>,
  promotions: string[], weapons: WeaponChoices, steps?: PartySteps, gear?: Gear) {
  const focus = partyFocus[unit.rosterRef];
  if (!gear && unit.level === level && !focus && !promotions.length && !weapons[unit.rosterRef]) return unit;
  const base = roster.units.find(entry => entry.id === unit.rosterRef)!;
  const weapon = promotionWeapon(base.id, undefined, weapons[base.id]);
  const { stats, exactSpeed } = statsAtLevel(base, level, unit.statMods, focus, weapon);
  stats.range = weapon.range;
  const learned = equippedSkills([...unit.skills, ...(unit.unavailableSkills ?? [])], weapon, unit.equipment);
  const ready = { ...unit, level, stats, weapon, attackType: weapon.attack_type, exactSpeed,
    hp: stats.hp, maxHp: stats.hp, skills: learned.skills, unavailableSkills: learned.unavailableSkills };
  const trained = promoteUnit(ready, promotions, weapons, focus, steps);
  return gear ? fieldStats(trained, level, focus, promotions, steps, gear) : trained;
}

// Resolve class and tree first. Gear and enemy shifts cannot qualify a unit for promotion.
export function fieldStats(unit: BattleUnit, level: number, focus: Training, promotions: string[],
  steps?: PartySteps, gear?: Gear): BattleUnit {
  const ref = unit.rosterRef;
  const rule = unit.promotedLetters ? selectedPromotion(ref, promotions) : undefined;
  const gains = earned(rule, unit.level!, rule && steps?.[rule.key]);
  const base = roster.units.find(u => u.id === ref)!;
  const build = statsAtLevel(base, level, unit.statMods, focus, unit.weapon, gains.stats,
    rule?.needs.stats.map(n => n.stat), gear);
  const stats = { ...build.stats, move: unit.stats.move, range: unit.stats.range };
  return { ...unit, ...build, level, stats, hp: stats.hp, maxHp: stats.hp };
}

// Companions are created after their owner's class and equipment have been resolved.
export function equipCompanion(unit: BattleUnit, gear?: Gear): BattleUnit {
  if (!gear || !unit.companion) return unit;
  const beast = roster.beasts.find(b => b.id === unit.companion!.kind)!;
  const build = statsAtLevel(beast, unit.level!, undefined, undefined, undefined, [], [], gear);
  return { ...unit, ...build, hp: build.stats.hp, maxHp: build.stats.hp };
}

export function fieldLineup(state: BattleState, max: number, chosen: string[], level = 1,
  partyFocus: PartyFocus = {}, promotions: string[] = [], weapons: WeaponChoices = {},
  enemy?: ChosenEnemies, slots?: Loadout, steps?: PartySteps, beasts: BeastChoices = {}): BattleState {
  const ids = lineupFor(state, max, chosen);
  const fixed = state.fixedLevel;
  if (fixed) level = fixed;
  const originals = new Map(state.units.filter(u => !u.companion && !u.guest && u.faction === "ally").map(u => [u.rosterRef, u]));
  const enemies = new Map(state.units.filter(u => !fixed && u.faction === "enemy").map(u => [u.rosterRef, u]));
  const allies = ids.map(id => ({
    id: originals.get(id)?.id ?? id, roster_ref: id, faction: "ally", disposition: "calm",
  }));
  const opponents = enemies.size ? (enemy?.chosen ?? [...enemies.keys()]).map(id => ({
    id: enemies.get(id)?.id ?? "enemy_" + id, roster_ref: id, faction: "enemy", disposition: "calm",
  })) : [];
  const guests = state.units.filter(u => u.guest);
  for (const guest of guests) allies.push({ id: guest.id, roster_ref: guest.rosterRef, faction: "ally", disposition: "calm" });
  const config = { units: [...allies, ...opponents] };
  const placement = placeUnits(config, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const placed = createUnits(config, placement.positions, roster).map(unit => {
    const guest = guests.find(u => u.id === unit.id);
    if (guest) return { ...guest, ...placement.positions[unit.id] };
    const original = (unit.faction === "ally" ? originals : enemies).get(unit.rosterRef);
    if (unit.faction === "enemy") {
      const name = original?.name ?? "Enemy " + unit.name.replace(/^Enemy /, "");
      return { ...(original ?? unit), ...placement.positions[unit.id], name };
    }
    return original ? { ...original, ...placement.positions[unit.id], name: unit.name } : unit;
  });
  const rivals = enemy ?? enemyTraining(level, [...enemies.keys()]);
  const gear = enemyGear(level);
  const units = placed.map(unit => unit.guest ? unit : unit.faction === "ally"
    ? trainUnit(unit, level, partyFocus, promotions, weapons, steps)
    : trainUnit(unit, level, rivals.focus, rivals.promotions, rivals.weapons, rivals.steps, gear));
  const team = withBeasts(state.stash ? equipItems(units, state.stash, slots) : units, beasts, rivals.beasts)
    .map(unit => unit.faction === "enemy" ? equipCompanion(unit, gear) : unit);
  // Fixed opponents already carry their individual levels, equipment and companions.
  if (fixed) team.push(...state.units.filter(u => u.faction === "enemy"));
  const firstMover = opponents.length || fixed ? openingSide(team) : "ally";
  return placeBeasts({ ...state, units: fixed ? team : nameUnits(team, { seed: "the-proving-ground" }, unitClass), firstMover, phase: firstMover })!;
}
