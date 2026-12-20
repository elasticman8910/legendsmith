import { isInBattle, onBoard, type BattleState, type BattleUnit, type Tile } from "./battleState";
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

  return walk(state, unit, [unit], unit.stats.move).filter(tile => tile.steps > 0);
}

// Walking backwards from every legal destination gives all starting tiles
// their shortest distance in one search, even beyond this turn's move limit.
export function walkingDistances(state: BattleState, unit: BattleUnit, inRange: (tile: Tile) => boolean) {
  const destinations: Tile[] = [];
  const occupied = new Set(state.units.filter(other => other.id !== unit.id && onBoard(other)).map(index));
  for (let row = 0; row < GRID.rows; row++) {
    for (let column = 0; column < GRID.columns; column++) {
      const tile = { column, row };
      if (!occupied.has(index(tile)) && inRange(tile)) destinations.push(tile);
    }
  }
  const distances = new Map(walk(state, unit, destinations, Infinity).map(tile => [index(tile), tile.steps]));
  return (tile: Tile) => distances.get(index(tile));
}

function index(tile: Tile) {
  return tile.row * GRID.columns + tile.column;
}

function walk(state: BattleState, unit: BattleUnit, starts: Tile[], limit: number): MoveOption[] {
  const stops = starts.map(({ column, row }) => ({ column, row, steps: 0 }));
  const passEnemies = unit.stealth && !unit.stealth.hidden;
  const visited = new Set(starts.map(index));
  let frontier = starts;

  // Expanding one step at a time finds the shortest route around blockers.
  for (let step = 0; step < limit && frontier.length; step++) {
    const next: Tile[] = [];
    for (const tile of frontier.flatMap(neighbors)) {
      const { column, row } = tile;
      if (column < 0 || column >= GRID.columns || row < 0 || row >= GRID.rows) continue;
      const key = index(tile);
      if (visited.has(key)) continue;
      visited.add(key);

      const occupant = state.units.find(other => other.id !== unit.id && onBoard(other) && index(other) === key);
      if (!passEnemies && occupant && !occupant.downed && occupant.faction !== unit.faction) continue;
      next.push(tile);
      if (!occupant) stops.push({ ...tile, steps: step + 1 });
    }
    frontier = next;
  }
  return stops;
}
