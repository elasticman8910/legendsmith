import type { BattleUnit, Tile } from "./battleState";
import { GRID } from "./placeUnits";
import { isInBattle } from "./resolution";

export type Facing = "up" | "down" | "left" | "right";
type Oriented = Tile & { facing: Facing };

export function faceToward(from: Tile, target: Tile, current: Facing = "up"): Facing {
  const dx = target.column - from.column, dy = target.row - from.row;
  if (!dx && !dy) return current;
  const tie = Math.abs(dx) === Math.abs(dy);
  const vertical = tie ? current === "up" || current === "down" : Math.abs(dy) > Math.abs(dx);
  if (vertical) return dy < 0 ? "up" : "down";
  return dx < 0 ? "left" : "right";
}

// Starting and shield facings still use the nearest opponent alone.
export function facingAfterMove(unit: BattleUnit, to: Tile, units: BattleUnit[]) {
  const directions: Facing[] = ["up", "down", "left", "right"];
  const groups = directions.map(facing => ({ facing, count: 0, nearest: Infinity }));
  for (const other of units) {
    if (unit.faction === other.faction || !isInBattle(other)) continue;
    const direction = faceToward(to, other);
    const group = groups[directions.indexOf(direction)];
    group.count++;
    group.nearest = Math.min(group.nearest, Math.abs(other.column - to.column) + Math.abs(other.row - to.row));
  }
  // Stable sorting preserves the direction order on a full tie.
  const [best] = groups.sort((a, b) => b.count - a.count || a.nearest - b.nearest);
  return best.count ? best.facing : null;
}

export function nearestFacing(unit: BattleUnit, units: BattleUnit[]): Facing {
  let nearest = Infinity;
  let facing: Facing = unit.faction === "ally" ? "up" : "down";
  for (const other of units) {
    if (unit.faction === other.faction || !isInBattle(other)) continue;
    const distance = Math.abs(other.column - unit.column) + Math.abs(other.row - unit.row);
    if (distance >= nearest) continue;
    nearest = distance;
    facing = faceToward(unit, other);
  }
  return facing;
}

// Use only visible units, so formation in an ambush cannot give away a position.
export function faceOpponents(units: BattleUnit[]): BattleUnit[] {
  return units.map(unit => {
    const facing = nearestFacing(unit, units);
    return facing === unit.facing ? unit : { ...unit, facing };
  });
}

function strip(unit: Oriented, sign: number): Tile[] {
  const dx = unit.facing === "left" ? -sign : unit.facing === "right" ? sign : 0;
  const dy = unit.facing === "up" ? -sign : unit.facing === "down" ? sign : 0;
  return [-1, 0, 1].map(offset => ({
    column: unit.column + dx + (dx ? 0 : offset),
    row: unit.row + dy + (dy ? 0 : offset),
  })).filter(t => t.column >= 0 && t.column < GRID.columns && t.row >= 0 && t.row < GRID.rows);
}

export function frontTiles(unit: Oriented) {
  return strip(unit, 1);
}

// The centre of the front strip and the two flanks, never the diagonals.
export function heldTiles(unit: Oriented & { confronting?: BattleUnit["confronting"] }) {
  const tiles: Tile[] = [];
  const rear = rearTiles(unit);
  for (const [dx, dy] of [[0,1],[0,-1],[1,0],[-1,0]]) {
    const column = unit.column + dx, row = unit.row + dy;
    if (column < 0 || row < 0 || column >= GRID.columns || row >= GRID.rows) continue;
    if (unit.confronting || !rear.some(t => t.column === column && t.row === row)) tiles.push({ column, row });
  }
  return tiles;
}

export function rearTiles(unit: Oriented) {
  return strip(unit, -1);
}
