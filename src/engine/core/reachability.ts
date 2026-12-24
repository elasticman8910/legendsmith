import { isInBattle, onBoard, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { heldTiles } from "./facing";
import { GRID } from "./placeUnits";

export function neighbors({ column, row }: Tile, horizontalFirst = false): Tile[] {
  const vertical = [
    { column, row: row - 1 },
    { column, row: row + 1 },
  ];
  const horizontal = [
    { column: column - 1, row },
    { column: column + 1, row },
  ];
  return horizontalFirst ? [...horizontal, ...vertical] : [...vertical, ...horizontal];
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

// A tile can be crossed without being a legal destination.
export function stepAccess(state: BattleState, unit: BattleUnit, { column, row }: Tile) {
  if (!Number.isInteger(column) || !Number.isInteger(row) ||
      column < 0 || column >= GRID.columns || row < 0 || row >= GRID.rows) return "blocked";
  const other = state.units.find(u => u.id !== unit.id && u.column === column && u.row === row && onBoard(u));
  if (!other) return "stop";
  if (other.downed || other.faction === unit.faction || (unit.stealth && !unit.stealth.hidden)) return "pass";
  return "blocked";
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

export function heldByOpponent(state: BattleState, unit: BattleUnit, tile: Tile) {
  return !!holderAt(state, unit, tile);
}

export function holderAt(state: BattleState, unit: BattleUnit, tile: Tile) {
  return state.units.find(u => u.faction !== unit.faction && (u.shield?.holding || u.confronting) && isInBattle(u)
    && heldTiles(u).some(t => index(t) === index(tile)));
}

function index(tile: Tile) {
  return tile.row * GRID.columns + tile.column;
}

function walk(state: BattleState, unit: BattleUnit, starts: Tile[], limit: number,
  trace?: { previous: Map<number, Tile>; verticalLast: boolean }): MoveOption[] {
  const stops = starts.map(({ column, row }) => ({ column, row, steps: 0 }));
  const visited = new Set(starts.map(index));
  let frontier = starts;

  // Expanding one step at a time finds the shortest route around blockers.
  for (let step = 0; step < limit && frontier.length; step++) {
    const next: Tile[] = [];
    for (const from of frontier) for (const tile of neighbors(from, trace?.verticalLast)) {
      const key = index(tile);
      if (visited.has(key)) continue;
      const access = stepAccess(state, unit, tile);
      if (access === "blocked") continue;
      visited.add(key);
      trace?.previous.set(key, from);
      // A hold ends this move. The reverse, unlimited search measures later progress too.
      if (limit === Infinity || !heldByOpponent(state, unit, tile)) next.push(tile);
      if (access === "stop") stops.push({ ...tile, steps: step + 1 });
    }
    frontier = next;
  }
  return stops;
}

// Trace one shortest route for the last-step fallback when no opponent stands.
export function shortestRoute(state: BattleState, unit: BattleUnit, end: Tile) {
  const start = { column: unit.column, row: unit.row };
  const previous = new Map<number, Tile>();
  const verticalLast = Math.abs(end.row - start.row) >= Math.abs(end.column - start.column);
  const stops = walk(state, unit, [start], unit.stats.move, { previous, verticalLast });
  if (!stops.some(tile => tile.column === end.column && tile.row === end.row)) return [];
  const path = [end];
  let tile = previous.get(index(end));
  while (tile) {
    path.unshift(tile);
    tile = previous.get(index(tile));
  }
  return path;
}
