import { withBeasts } from "./beastChoice";
import { placeBeasts, type BeastChoices } from "../engine/core/beasts";
import { withHorses } from "../engine/core/riding";
import type { PartySteps } from "./classTree";
import { promoteUnit, promotionFor, qualifies, weaponsFor, type WeaponChoices } from "./promotions";
import { equipItems, type Loadout } from "../engine/core/carriedItems";
import { z } from "zod";
import data from "../../data/test_party.json";
import { createUnits, openingSide, statsAtLevel, type BattleState } from "../engine/core/battleState";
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
  return state.units.filter(u => !u.companion && u.faction === "ally").map(u => u.rosterRef);
}

export function preferencesFor(state: BattleState, max: number, saved: unknown) {
  // Older entries were just an array of roster IDs.
  const entry = preference.safeParse(saved);
  const { lineup, level } = entry.success ? entry.data : { lineup: saved, level: 1 };
  const result = selection.safeParse(lineup);
  const chosen = result.success && result.data.length <= max
    ? candidates.filter(id => result.data.includes(id)) : defaultTicks(state);
  return { chosen, level };
}

export function lineupFor(state: BattleState, max: number, saved: unknown) {
  return preferencesFor(state, max, saved).chosen;
}

export function togglePick(chosen: string[], id: string, max: number) {
  const next = candidates.filter(key => key === id ? !chosen.includes(key) : chosen.includes(key));
  return next.length && next.length <= max ? next : chosen;
}

export type EnemyLineup = { chosen: string[]; focus: PartyFocus; weapons: WeaponChoices };
export const enemyLimit = 5;

export function enemyPromotions(level: number, focus: PartyFocus) {
  return candidates.filter(id => {
    const rule = promotionFor(id);
    const entry = roster.units.find(u => u.id === id)!;
    return rule && qualifies(rule.needs, level, statsAtLevel(entry, level, undefined, focus[id]).stats);
  });
}

const savedEnemy = z.object({ enemy: z.object({ chosen: selection.max(enemyLimit) }).passthrough() });

export function enemyFor(state: BattleState, level: number, saved?: unknown): EnemyLineup {
  const data = savedEnemy.safeParse(saved).data?.enemy;
  const chosen = data ? candidates.filter(id => data.chosen.includes(id))
    : state.units.filter(u => u.faction === "enemy").map(u => u.rosterRef);
  const focus = focusForParty(data);
  return { chosen, focus, weapons: weaponsFor(data, enemyPromotions(level, focus)) };
}

export function fieldLineup(state: BattleState, max: number, chosen: string[], level = 1,
  partyFocus: PartyFocus = {}, promotions: string[] = [], weapons: WeaponChoices = {},
  enemy?: EnemyLineup, slots?: Loadout, steps?: PartySteps, beasts: BeastChoices = {}): BattleState {
  const ids = lineupFor(state, max, chosen);
  const originals = new Map(state.units.filter(u => !u.companion && u.faction === "ally").map(u => [u.rosterRef, u]));
  const enemies = new Map(state.units.filter(u => u.faction === "enemy").map(u => [u.rosterRef, u]));
  const allies = ids.map(id => ({
    id: originals.get(id)?.id ?? id, roster_ref: id, faction: "ally", disposition: "calm",
  }));
  const opponents = enemies.size ? (enemy?.chosen ?? [...enemies.keys()]).map(id => ({
    id: enemies.get(id)?.id ?? "enemy_" + id, roster_ref: id, faction: "enemy", disposition: "calm",
  })) : [];
  const config = { units: [...allies, ...opponents] };
  const placement = placeUnits(config, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const placed = createUnits(config, placement.positions, roster).map(unit => {
    const original = (unit.faction === "ally" ? originals : enemies).get(unit.rosterRef);
    if (unit.faction === "enemy") {
      const name = original?.name ?? "Enemy " + unit.name.replace(/^Enemy /, "");
      return { ...(original ?? unit), ...placement.positions[unit.id], name };
    }
    return original ? { ...original, ...placement.positions[unit.id], name: unit.name } : unit;
  });
  const units = placed.map(unit => {
    const focus = unit.faction === "ally" ? partyFocus[unit.rosterRef] : enemy?.focus[unit.rosterRef];
    if (unit.level === level && !focus) return unit;
    const base = roster.units.find(entry => entry.id === unit.rosterRef)!;
    const { stats, exactSpeed } = statsAtLevel(base, level, unit.statMods, focus);
    if (unit.weapon) stats.range = unit.weapon.range;
    const ready = { ...unit, level, stats, exactSpeed, hp: stats.hp, maxHp: stats.hp };
    return promoteUnit(ready, promotions, unit.faction === "ally" ? weapons : enemy?.weapons, focus, steps);
  });
  const firstMover = opponents.length ? openingSide(units) : "ally";
  const team = withBeasts(state.stash ? equipItems(units, state.stash, slots) : units, beasts);
  return placeBeasts({ ...state, units: withHorses(team), firstMover, phase: firstMover })!;
}
