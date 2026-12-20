import { z } from "zod";
import data from "../../data/test_party.json";
import { createUnits, openingSide, statsAtLevel, type BattleState } from "../engine/core/battleState";
import {
  changeTrainingLevel, presetAllocation, trainingStats, validAllocation, type PartyTraining,
} from "../engine/core/training";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { loadRegistries } from "./registries";

const { roster } = loadRegistries();
const unique = (ids: string[]) => new Set(ids).size === ids.length;
export const testPartySchema = z.strictObject({
  schema_version: z.literal("1.0"),
  units: z.array(z.string().refine(id => roster.units.some(u => u.id === id), "Unknown roster ID"))
    .length(12).refine(unique, "Duplicate party member"),
});

export const candidates = testPartySchema.parse(data).units;
const allocationSchema = z.record(z.enum(trainingStats), z.int().nonnegative());
const storedTraining = z.object({ allocations: z.record(z.string(), z.unknown()) });
const trainees = roster.units.filter(u => candidates.includes(u.id) && u.training);

export function allocationsFor(level: number, saved?: unknown): PartyTraining {
  const stored = storedTraining.safeParse(saved).data?.allocations;
  const result: PartyTraining = {};
  for (const unit of trainees) {
    const parsed = allocationSchema.safeParse(stored?.[unit.id]);
    result[unit.id] = parsed.success && validAllocation(parsed.data, level)
      ? parsed.data : presetAllocation(unit.training!, level);
  }
  return result;
}

export function changePartyLevel(training: PartyTraining, from: number, to: number): PartyTraining {
  return Object.fromEntries(trainees.map(u => [u.id, changeTrainingLevel(training[u.id], u.training!, from, to)]));
}

const selection = z.array(z.enum(candidates)).min(1).refine(unique);
export const levelChoices = [1, 5, 10, 20, 30, 40];
const preference = z.object({
  lineup: z.unknown(),
  level: z.number().refine(n => levelChoices.includes(n)).catch(1),
});

export function defaultTicks(state: BattleState) {
  return state.units.filter(u => u.faction === "ally").map(u => u.rosterRef);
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

export function fieldLineup(state: BattleState, max: number, chosen: string[], level = 1,
  allocations: PartyTraining = {}): BattleState {
  const ids = lineupFor(state, max, chosen);
  const originals = new Map(state.units.filter(u => u.faction === "ally").map(u => [u.rosterRef, u]));
  const enemies = state.units.filter(u => u.faction === "enemy");
  const allies = ids.map(id => ({
    id: originals.get(id)?.id ?? id, roster_ref: id, faction: "ally", disposition: "calm",
  }));
  const config = { units: allies };
  const placement = placeUnits(config, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const placed = createUnits(config, placement.positions, roster).map(unit => {
    const original = originals.get(unit.rosterRef);
    return original ? { ...original, ...placement.positions[unit.id], name: unit.name } : unit;
  });
  const units = [...placed, ...enemies].map(unit => {
    const allocation = unit.faction === "ally" ? allocations[unit.rosterRef] : undefined;
    if (unit.level === level && !allocation) return unit;
    const base = roster.units.find(entry => entry.id === unit.rosterRef)!;
    const { stats, exactSpeed } = statsAtLevel(base, level, unit.statMods, allocation);
    return { ...unit, level, stats, exactSpeed, hp: stats.hp, maxHp: stats.hp };
  });
  const firstMover = enemies.length ? openingSide(units) : "ally";
  return { ...state, units, firstMover, phase: firstMover };
}
