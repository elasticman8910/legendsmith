import { attackTargets } from "./combat";
import { canUndoMove, isInBattle, waitUnit } from "./battleState";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { GRID } from "./placeUnits";

function neighbors({ column, row }: Tile): Tile[] {
  return [
    { column, row: row - 1 },
    { column, row: row + 1 },
    { column: column - 1, row },
    { column: column + 1, row },
  ];
}

export function reachableTiles(state: BattleState, unitId: string): Tile[] {
  return movementOptions(state, unitId).map(({ column, row }) => ({ column, row }));
}

type MoveOption = Tile & { steps: number };

export function movementOptions(state: BattleState, unitId: string): MoveOption[] {
  if (state.outcome) return [];
  const unit = state.units.find(unit => unit.id === unitId);
  if (!unit || unit.faction !== state.phase || !isInBattle(unit) || unit.hasMoved || unit.hasActed) {
    return [];
  }

  const stops: MoveOption[] = [];
  const visited = new Set([unit.row * GRID.columns + unit.column]);
  let frontier: Tile[] = [unit];

  // Expanding one step at a time finds the shortest route around blockers.
  for (let step = 0; step < unit.stats.move && frontier.length; step++) {
    const next: Tile[] = [];
    for (const tile of frontier.flatMap(neighbors)) {
      const { column, row } = tile;
      if (column < 0 || column >= GRID.columns || row < 0 || row >= GRID.rows) continue;
      const key = row * GRID.columns + column;
      if (visited.has(key)) continue;
      visited.add(key);

      const occupant = state.units.find(other => isInBattle(other) && other.column === column && other.row === row);
      if (occupant && occupant.faction !== unit.faction) continue;
      next.push(tile);
      if (!occupant) stops.push({ ...tile, steps: step + 1 });
    }
    frontier = next;
  }
  return stops;
}

function replaceUnit(state: BattleState, updated: BattleUnit): BattleState {
  return { ...state, units: state.units.map(unit => unit.id === updated.id ? updated : unit) };
}

export function moveUnit(state: BattleState, column: number, row: number): BattleState {
  if (state.phase !== "ally" || !state.selectedUnitId) return state;
  return moveUnitById(state, state.selectedUnitId, { column, row });
}

export function moveUnitById(state: BattleState, unitId: string, { column, row }: Tile): BattleState {
  const unit = state.units.find(unit => unit.id === unitId);
  if (!unit) return state;
  const reachable = reachableTiles(state, unit.id);
  if (!reachable.some(tile => tile.column === column && tile.row === row)) return state;

  const moved = replaceUnit(state, {
    ...unit, column, row, hasMoved: true,
    movedFrom: unit.hasAttacked ? null : { column: unit.column, row: unit.row },
  });
  if (unit.faction !== "ally") return moved;

  const next = { ...moved, selectedUnitId: unit.id, undoableUnitId: null };
  if (unit.hasAttacked || attackTargets(next, unit.id).length === 0) return waitUnit(next);
  return next;
}

export function undoableUnit(state: BattleState) {
  if (state.outcome || state.phase !== "ally") return null;
  const id = state.selectedUnitId ?? state.undoableUnitId;
  const unit = state.units.find(unit => unit.id === id);
  if (!unit || !isInBattle(unit) || unit.hasAttacked || !unit.movedFrom) return null;
  if (state.selectedUnitId !== null && !canUndoMove(unit)) return null;
  return unit;
}

export function undoMove(state: BattleState): BattleState {
  const unit = undoableUnit(state);
  if (!unit) return state;
  const restored = replaceUnit(state, {
    ...unit, ...unit.movedFrom, hasMoved: false, hasActed: false, movedFrom: null,
  });
  return { ...restored, selectedUnitId: unit.id, undoableUnitId: null };
}
