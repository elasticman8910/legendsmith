import type Phaser from "phaser";
import type { BattleUnit, Tile } from "../core/battleState";
import { origin } from "./channelArt";

type Context = CanvasRenderingContext2D;

export const tileSize = 120;

export function atTile(ctx: Context, tile: Tile, draw: () => void) {
  ctx.save();
  ctx.translate(tile.column * tileSize, tile.row * tileSize);
  draw();
  ctx.restore();
}

export type RouteFocus = { kind: "route"; id: string; inspected?: string; route: Tile[]; alternatives: Tile[] };

export function drawRoute(ctx: Context, { route, alternatives }: RouteFocus) {
  const destination = route.at(-1)!;
  atTile(ctx, route[0], () => origin(ctx));
  for (const tile of route.slice(1, -1)) {
    atTile(ctx, tile, () => {
      ctx.fillStyle = "rgba(246,212,141,.85)";
      ctx.strokeStyle = "#0b0c11";
      ctx.lineWidth = 4;
      ctx.beginPath();
      const arrow = alternatives.some(t => t.column === tile.column && t.row === tile.row);
      if (arrow) ctx.arc(24, 24, 11, 0, Math.PI * 2);
      else ctx.arc(60, 60, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });
  }
  for (const tile of alternatives) {
    atTile(ctx, tile, () => {
      ctx.fillStyle = "rgba(230,184,92,.16)";
      ctx.fillRect(2, 2, 116, 116);
      ctx.strokeStyle = "#e6b85c";
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, 108, 108);
      ctx.translate(60, 60);
      ctx.rotate(Math.atan2(destination.row - tile.row, destination.column - tile.column));
      const arrow = new Path2D("M-23 0H23M4 -19L23 0 4 19");
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.lineWidth = 18;
      ctx.strokeStyle = "#21180a";
      ctx.stroke(arrow);
      ctx.lineWidth = 10;
      ctx.strokeStyle = "#f4d48d";
      ctx.stroke(arrow);
    });
  }
}

// A separate layer keeps notches visible above the selection rim and crosshair.
export function drawNotch(layer: Phaser.GameObjects.Graphics, unit: BattleUnit, tile: Tile, clockHere: boolean) {
  const { facing, downed } = unit;
  const x = tile.column * tileSize, y = tile.row * tileSize;
  const horizontal = facing === "left" || facing === "right";
  const sign = facing === "up" || facing === "left" ? -1 : 1;
  // Leave room for the spell timer at bottom right and status badges at the top.
  const verticalX = clockHere && facing === "down" ? 36 : downed ? 42 : 60;
  const cx = x + (horizontal ? 60 + sign * 57 : verticalX);
  const horizontalY = clockHere && facing === "right" ? 34 : downed ? 76 : 65;
  const cy = y + (horizontal ? horizontalY : facing === "up" ? 3 : downed ? 94 : 96);
  const bx = cx - (horizontal ? sign * 15 : 0);
  const by = cy - (horizontal ? 0 : sign * 17);
  const w = horizontal ? 0 : facing === "up" ? 12 : 16;
  const h = horizontal ? 15 : 0;
  layer.fillStyle(0xf4d48d).fillTriangle(cx, cy, bx - w, by - h, bx + w, by + h);
  layer.lineStyle(3, 0x0b0c11).strokeTriangle(cx, cy, bx - w, by - h, bx + w, by + h);
}
