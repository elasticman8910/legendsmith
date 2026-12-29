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

export function screenToSquare(box: DOMRect, pointer: { clientX: number; clientY: number }, view?: Diamond): Tile {
  if (view) return groundTile(canvasPoint(box, pointer), view);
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

// Both renderers use the same square canvas. Only the ground plane turns
// and foreshortens. Upright art and hit testing share this exact transform.
export const closeWidth = width / 5;
export type Diamond = { span: number; turn: number; pan: Point };
export const directions = ["Up", "Right", "Down", "Left"] as const;
export type Direction = typeof directions[number];

export function boardDirection(key: Direction, turn: number): Direction {
  return directions[(directions.indexOf(key) - Math.round(turn) % 4 + 4) % 4];
}

export function ground(view: Diamond) {
  const angle = Math.PI * (.25 + view.turn / 2);
  const scale = view.span / (tileSize * Math.SQRT2);
  const a = scale * Math.cos(angle), b = scale * Math.sin(angle) / 2;
  const c = -2 * b, d = a / 2;
  const e = view.pan.x + (width - a * width - c * height) / 2;
  const f = view.pan.y + (height - b * width - d * height) / 2;
  return { angle, scale, a, b, c, d, e, f };
}

export function project(tile: Tile, view?: Diamond) {
  const { x, y } = tileCentre(tile);
  if (!view) return { x, y };
  const { a,b,c,d,e,f } = ground(view);
  return { x: a*x + c*y + e, y: b*x + d*y + f };
}

// Keep fractional board positions for pinch and rotation anchors.
export function unproject(point: Point, view: Diamond) {
  const { a,b,c,d,e,f } = ground(view);
  const x = point.x - e, y = point.y - f;
  const divisor = (a*d - b*c) * tileSize;
  return { column: (d*x - c*y) / divisor - .5, row: (a*y - b*x) / divisor - .5 };
}

export function groundTile(point: Point, view: Diamond): Tile {
  const { column, row } = unproject(point, view);
  // Shared boundaries belong to the higher index, just like the flat grid.
  return { column: Math.floor(column + .500000001), row: Math.floor(row + .500000001) };
}

export function canvasPoint(box: DOMRect, pointer: { clientX: number; clientY: number }) {
  return { x: (pointer.clientX - box.left) * width / box.width,
    y: (pointer.clientY - box.top) * height / box.height };
}

export function depthOrder<T extends Tile>(units: T[], view: Diamond, standing: (unit: T) => Tile) {
  const depth = (u: T) => Math.round(project(standing(u), view).y * 1000);
  return units.slice().sort((a, b) => depth(a) - depth(b));
}

export function covers(front: Tile, chosen: Tile, view: Diamond) {
  const a = project(front, view), b = project(chosen, view);
  return a.y > b.y + .001 && a.y - b.y < view.span * .62 && Math.abs(a.x - b.x) < view.span * .56;
}

export function upright(ctx: CanvasRenderingContext2D, tile: Tile, view: Diamond, lift = 0) {
  const { x, y } = project(tile, view);
  const origin = squareToScreen(tile);
  const s = view.span * .62 / 110;
  ctx.setTransform(s, 0, 0, s, x - s * (origin.x + tileSize/2), y - s * (origin.y + 90) - lift * view.span);
}

// A scene owns its camera. Motion clips and feedback use the live pose,
// including while the player turns or slides during playback.
export function diamondOf(scene: object) {
  return (scene as { diamond?: Diamond }).diamond;
}

export const centre = { x: width / 2, y: height / 2 };

export function wholeWidth(frameHeight: number) {
  return .98 * Math.min(width / GRID.columns, 2 * frameHeight / GRID.rows);
}

// Keep the original centre when possible. Otherwise lift the bottom tip
// above the controls, shrinking only if the remaining height requires it.
export function wholePlacement(frameHeight: number, cssWidth: number) {
  const clearance = (5 + 44 + 9) * width / cssWidth; // inset, button, gap with 1px for rounding
  const span = wholeWidth(frameHeight - clearance);
  const spare = frameHeight - span * GRID.rows / 2;
  return { span, pan: { x: 0, y: Math.min(0, spare / 2 - clearance) } };
}

// Keep the viewport centre on the board, even at a corner at maximum zoom.
export function limitSlide(view: Diamond): Point {
  const here = unproject(centre, view);
  const point = project({
    column: Math.max(-.5, Math.min(GRID.columns - .5, here.column)),
    row: Math.max(-.5, Math.min(GRID.rows - .5, here.row)),
  }, view);
  return { x: view.pan.x + centre.x - point.x, y: view.pan.y + centre.y - point.y };
}

export function pin(view: Diamond, tile: Tile, to: Point) {
  const from = project(tile, view);
  view.pan.x += to.x - from.x;
  view.pan.y += to.y - from.y;
  view.pan = limitSlide(view);
}
