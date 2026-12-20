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

function walk(state: BattleState, unit: BattleUnit, starts: Tile[], limit: number,
  trace?: { previous: Map<number, Tile>; end: Tile }): MoveOption[] {
  const stops = starts.map(({ column, row }) => ({ column, row, steps: 0 }));
  const passEnemies = unit.stealth && !unit.stealth.hidden;
  const visited = new Set(starts.map(index));
  let frontier = starts;

  // Expanding one step at a time finds the shortest route around blockers.
  for (let step = 0; step < limit && frontier.length; step++) {
    const next: Tile[] = [];
    for (const from of frontier) for (const tile of neighbors(from)) {
      const { column, row } = tile;
      if (column < 0 || column >= GRID.columns || row < 0 || row >= GRID.rows) continue;
      const key = index(tile);
      if (visited.has(key)) continue;
      visited.add(key);

      const occupant = state.units.find(other => other.id !== unit.id && onBoard(other) && index(other) === key);
      if (!passEnemies && occupant && !occupant.downed && occupant.faction !== unit.faction) continue;
      trace?.previous.set(key, from);
      next.push(tile);
      if (!occupant) stops.push({ ...tile, steps: step + 1 });
    }
    // Prefer a path that does not cross the destination early on equally short detours.
    if (trace) {
      const i = next.findIndex(t => index(t) === index(trace.end));
      if (i >= 0) next.push(...next.splice(i, 1));
    }
    frontier = next;
  }
  return stops;
}

// Trace a shortest path to each possible penultimate tile. The ordinary route
// may pass through an occupied tile, but only empty tiles get an arrival arrow.
export function routesTo(state: BattleState, unit: BattleUnit, start: Tile, end: Tile) {
  const previous = new Map<number, Tile>();
  const origin = { column: start.column, row: start.row };
  walk(state, unit, [origin], unit.stats.move - 1, { previous, end });
  const routes: Tile[][] = [];
  for (const side of neighbors(end)) {
    if (side.column < 0 || side.column >= GRID.columns || side.row < 0 || side.row >= GRID.rows) continue;
    const path = [side, { column: end.column, row: end.row }];
    let tile = previous.get(index(side));
    while (tile) {
      path.unshift(tile);
      tile = previous.get(index(tile));
    }
    if (index(path[0]) === index(start)) routes.push(path);
  }
  return routes;
}
