import type { Tile } from "../core/battleState";
import { GRID } from "../core/placeUnits";

export const tileSize = 120;
export const width = GRID.columns * tileSize;
export const height = GRID.rows * tileSize;
export type Point = { x: number; y: number };

export function squareToScreen(tile: Tile): Point {
  return { x: tile.column * tileSize, y: tile.row * tileSize };
}

export function anchor(unit: Tile, part: "feet" | "centre" | "head"): Point {
  const { x, y } = squareToScreen(unit);
  return { x: x + tileSize / 2, y: y + (part === "feet" ? 96 : part === "centre" ? 50 : -9) };
}

export function screenToSquare(box: DOMRect, pointer: { clientX: number; clientY: number }): Tile {
  return {
    column: Math.floor((pointer.clientX - box.left) * width / box.width / tileSize),
    row: Math.floor((pointer.clientY - box.top) * height / box.height / tileSize),
  };
}

export function squareBounds(tile: Tile) {
  const { x, y } = squareToScreen(tile);
  return { left: x * 100 / width + "%", top: y * 100 / height + "%",
    width: tileSize * 100 / width + "%", height: tileSize * 100 / height + "%" };
}

export function tileCentre(tile: Tile) {
  const { x, y } = squareToScreen(tile);
  return { x: x + tileSize / 2, y: y + tileSize / 2 };
}
