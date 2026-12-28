import { canBoard } from "./riding";
import { rubbleAt } from "./rubble";
import { ownerOf } from "./creatures";
import { distance } from "./impact";
import { chillOnEntry, moveLeft, passesEnemies } from "./ice";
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

  return walk(state, unit, [unit], moveLeft(unit)).filter(tile => tile.steps > 0);
}

// A tile can be crossed without being a legal destination.
export function stepAccess(state: BattleState, unit: BattleUnit, { column, row }: Tile) {
  if (!Number.isInteger(column) || !Number.isInteger(row) ||
      column < 0 || column >= GRID.columns || row < 0 || row >= GRID.rows) return "blocked";
  if (rubbleAt(state, { column, row })) return unit.flies ? "pass" : "blocked";
  const other = state.units.find(u => u.id !== unit.id && u.column === column && u.row === row && onBoard(u));
  // A displaced creature may cross outlying tiles on its way back, but cannot end there.
  if (!other && unit.creature && distance(ownerOf(state, unit)!, { column, row }) > unit.creature.leash) return "pass";
  if (!other || canBoard(state, unit, other)) return "stop";
  if (unit.flies || other.downed || other.faction === unit.faction || passesEnemies(unit)) return "pass";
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
      if (!occupied.has(index(tile)) && !rubbleAt(state,tile) && inRange(tile)) destinations.push(tile);
    }
  }
  const distances = new Map(walk(state, unit, destinations, Infinity).map(tile => [index(tile), tile.steps]));
  return (tile: Tile) => distances.get(index(tile));
}

export function heldByOpponent(state: BattleState, unit: BattleUnit, tile: Tile) {
  return !unit.flies && !!holderAt(state, unit, tile);
}

export function holderAt(state: BattleState, unit: BattleUnit, tile: Tile) {
  return state.units.find(u => u.faction !== unit.faction && (u.shield?.holding || u.confronting) && isInBattle(u)
    && heldTiles(u).some(t => index(t) === index(tile)));
}

function index(tile: Tile) {
  return tile.row * GRID.columns + tile.column;
}

function walk(state: BattleState, unit: BattleUnit, starts: Tile[], limit: number,
  trace?: { previous: Map<Tile, Tile>; verticalLast: boolean }): MoveOption[] {
  const stops = starts.map(({ column, row }) => ({ column, row, steps: 0 }));
  // The first illusion spends a ready ward without cutting the remaining move.
  const initial = (unit.chill ?? 0) - Number(!!unit.ward);
  const visited = new Map(starts.map(tile => [index(tile), initial]));
  let frontier = starts.map(tile => ({ tile, stacks: initial }));
  const hazards = limit !== Infinity && state.units.some(u => u.illusion && u.faction !== unit.faction);

  // A longer, warmer route to a visited tile can still reach beyond a short icy route.
  for (let step = 1; step <= limit && frontier.length; step++) {
    const next: typeof frontier = [];
    for (const from of frontier) for (const tile of neighbors(from.tile, trace?.verticalLast)) {
      const key = index(tile);
      const seen = visited.get(key);
      if (seen !== undefined && seen <= from.stacks) continue;
      const access = stepAccess(state, unit, tile);
      if (access === "blocked") continue;
      const stacks = hazards ? chillOnEntry(state, unit, tile, from.stacks) : from.stacks;
      if (seen !== undefined && seen <= stacks) continue;
      visited.set(key, stacks);
      const position = { ...tile, steps: step };
      trace?.previous.set(position, from.tile);
      // An illusion can cut off the next step, never the legal step onto it.
      if (limit === Infinity || (step < moveLeft(unit, Math.max(unit.chill ?? 0, stacks)) && !heldByOpponent(state, unit, tile))) {
        next.push({ tile: position, stacks });
      }
      if (seen === undefined && access === "stop") stops.push(position);
    }
    frontier = next;
  }
  return stops;
}

// Trace the same path used by the movement preview, including any icy crossings.
export function shortestRoute(state: BattleState, unit: BattleUnit, end: Tile) {
  const verticalLast = Math.abs(end.row - unit.row) >= Math.abs(end.column - unit.column);
  return routeMap(state, unit, verticalLast)(end);
}

// A search supplies every route with the same tie order.
export function routeMap(state: BattleState, unit: BattleUnit, verticalLast: boolean) {
  const start = { column: unit.column, row: unit.row };
  const previous = new Map<Tile, Tile>();
  const stops = walk(state, unit, [start], moveLeft(unit), { previous, verticalLast });
  return (end: Tile) => {
    let tile: Tile | undefined = stops.find(t => t.column === end.column && t.row === end.row);
    const path: Tile[] = [];
    while (tile) {
      path.unshift({ column: tile.column, row: tile.row });
      tile = previous.get(tile);
    }
    return path;
  };
}
