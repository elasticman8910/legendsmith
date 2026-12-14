import { isInBattle } from "./battleState";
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
  if (state.outcome) return [];
  const unit = state.units.find(unit => unit.id === unitId);
  if (state.phase !== "ally" || unit?.faction !== "ally" || !isInBattle(unit) || unit.hasMoved || unit.hasActed) {
    return [];
  }

  const stops: Tile[] = [];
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
      if (!occupant) stops.push(tile);
    }
    frontier = next;
  }
  return stops;
}

function replaceUnit(state: BattleState, updated: BattleUnit): BattleState {
  return { ...state, units: state.units.map(unit => unit.id === updated.id ? updated : unit) };
}

export function moveUnit(state: BattleState, column: number, row: number): BattleState {
  const unit = state.units.find(unit => unit.id === state.selectedUnitId);
  if (!unit) return state;
  const reachable = reachableTiles(state, unit.id);
  if (!reachable.some(tile => tile.column === column && tile.row === row)) return state;

  return replaceUnit(state, {
    ...unit, column, row, hasMoved: true,
    movedFrom: { column: unit.column, row: unit.row },
  });
}

export function undoMove(state: BattleState): BattleState {
  const unit = state.units.find(unit => unit.id === state.selectedUnitId);
  if (state.outcome || !unit?.hasMoved || !isInBattle(unit) || unit.hasActed || !unit.movedFrom) return state;
  return replaceUnit(state, { ...unit, ...unit.movedFrom, hasMoved: false, movedFrom: null });
}
