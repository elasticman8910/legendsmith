import { z } from "zod";
import data from "../../data/test_party.json";
import { createUnits, openingSide, type BattleState } from "../engine/core/battleState";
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
const selection = z.array(z.enum(candidates)).min(1).refine(unique);

export function defaultTicks(state: BattleState) {
  return state.units.filter(u => u.faction === "ally").map(u => u.rosterRef);
}

export function lineupFor(state: BattleState, max: number, saved: unknown) {
  const result = selection.safeParse(saved);
  if (!result.success || result.data.length > max) return defaultTicks(state);
  return candidates.filter(id => result.data.includes(id));
}

export function togglePick(chosen: string[], id: string, max: number) {
  const next = candidates.filter(key => key === id ? !chosen.includes(key) : chosen.includes(key));
  return next.length && next.length <= max ? next : chosen;
}

export function fieldLineup(state: BattleState, max: number, chosen: string[]): BattleState {
  const ids = lineupFor(state, max, chosen);
  const originals = new Map(state.units.filter(u => u.faction === "ally").map(u => [u.rosterRef, u]));
  const enemies = state.units.filter(u => u.faction === "enemy");
  const allies = ids.map(id => ({
    id: originals.get(id)?.id ?? id, roster_ref: id, faction: "ally", disposition: "calm",
  }));
  // Include both sides so shared names reflect the chosen lineup.
  const config = { units: [...allies, ...enemies.map(u => ({
    id: u.id, roster_ref: u.rosterRef, faction: u.faction, disposition: "calm",
  }))] };
  const placement = placeUnits(config, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const units = createUnits(config, placement.positions, roster).map((unit, i) => {
    if (unit.faction === "enemy") return { ...enemies[i - allies.length], name: unit.name };
    const original = originals.get(unit.rosterRef);
    return original ? { ...original, ...placement.positions[unit.id], name: unit.name } : unit;
  });
  const firstMover = enemies.length ? openingSide(units) : "ally";
  return { ...state, units, firstMover, phase: firstMover };
}
