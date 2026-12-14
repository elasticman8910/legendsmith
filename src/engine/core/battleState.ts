import type { BattleConfig } from "../../translate/battleConfig";
import type { loadRegistries } from "../../translate/registries";
import type { Positions } from "./placeUnits";

export type Tile = { column: number; row: number };
type Roster = ReturnType<typeof loadRegistries>["roster"];

export type BattleUnit = {
  id: string;
  name: string;
  faction: string;
  column: number;
  row: number;
  stats: Roster["units"][number]["stats"];
  hp: number;
  maxHp: number;
  defeated: boolean;
  hasMoved: boolean;
  movedFrom: Tile | null;
  hasActed: boolean;
};

export type AttackEvent = {
  type: "attack";
  turn: number;
  attackerId: string;
  targetId: string;
  damage: number;
  targetHpAfter: number;
  defeated: boolean;
};

export type BattleState = {
  log: AttackEvent[];
  turn: number;
  phase: "ally" | "enemy";
  selectedUnitId: string | null;
  units: BattleUnit[];
};

export function createBattleState(
  config: BattleConfig,
  positions: Positions,
  roster: Roster,
): BattleState {
  const entries = new Map(roster.units.map(unit => [unit.id, unit]));
  const units = config.units.map(unit => {
    const { name, stats: base } = entries.get(unit.roster_ref)!;
    const stats = { ...base };
    for (const key of Object.keys(base) as (keyof typeof base)[]) {
      const multiplier = unit.stat_mods?.[key] ?? 1;
      stats[key] = Math.max(1, Math.round(base[key] * multiplier));
    }
    return {
      id: unit.id,
      name,
      faction: unit.faction,
      ...positions[unit.id],
      stats,
      defeated: false,
      hp: stats.hp,
      maxHp: stats.hp,
      hasMoved: false,
      movedFrom: null,
      hasActed: false,
    };
  });
  return { turn: 1, phase: "ally", selectedUnitId: null, units, log: [] };
}

function selectionLocked(state: BattleState) {
  return state.units.some(unit => unit.id === state.selectedUnitId && unit.hasMoved && !unit.hasActed);
}

export function deselect(state: BattleState): BattleState {
  if (state.selectedUnitId === null || selectionLocked(state)) return state;
  return { ...state, selectedUnitId: null };
}

export function selectUnit(state: BattleState, unitId: string): BattleState {
  if (state.phase !== "ally" || selectionLocked(state)) return state;
  const unit = state.units.find(unit => unit.id === unitId);
  if (!unit || unit.defeated || unit.faction !== "ally" || unit.hasActed) return state;
  if (state.selectedUnitId === unitId) return deselect(state);
  return { ...state, selectedUnitId: unitId };
}

export function waitUnit(state: BattleState): BattleState {
  if (state.selectedUnitId === null) return state;
  const units = state.units.map(unit =>
    unit.id === state.selectedUnitId ? { ...unit, hasActed: true, movedFrom: null } : unit
  );
  return { ...state, selectedUnitId: null, units };
}

export function endPhase(state: BattleState): BattleState {
  const phase = state.phase === "ally" ? "enemy" : "ally";
  const units = state.units.map(unit =>
    unit.faction === phase ? { ...unit, hasActed: false, hasMoved: false, movedFrom: null } : unit
  );
  return {
    ...state,
    turn: phase === "ally" ? state.turn + 1 : state.turn,
    phase,
    selectedUnitId: null,
    units,
  };
}
