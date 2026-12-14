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
  hasMoved: boolean;
  movedFrom: Tile | null;
  hasActed: boolean;
};

export type BattleState = {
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
    const { name, stats } = entries.get(unit.roster_ref)!;
    return {
      id: unit.id,
      name,
      faction: unit.faction,
      ...positions[unit.id],
      stats: { ...stats },
      hp: stats.hp,
      maxHp: stats.hp,
      hasMoved: false,
      movedFrom: null,
      hasActed: false,
    };
  });
  return { turn: 1, phase: "ally", selectedUnitId: null, units };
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
  if (!unit || unit.faction !== "ally" || unit.hasActed) return state;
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
    turn: phase === "ally" ? state.turn + 1 : state.turn,
    phase,
    selectedUnitId: null,
    units,
  };
}
