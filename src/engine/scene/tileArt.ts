import { annotation } from "./diamondArt";
import { frontTiles, heldTiles, faceToward, type Facing } from "../core/facing";
import { tilesWithin } from "../core/area";
import type Phaser from "phaser";
import type { BattleUnit, BattleState, Tile } from "../core/battleState";
import { crossingGains } from "../core/ice";
import { stepAccess } from "../core/reachability";

import { tileCentre, squareToScreen, tileSize } from "./projection";

type Context = CanvasRenderingContext2D;

export function atTile(ctx: Context, tile: Tile, draw: () => void) {
  ctx.save();
  const { x, y } = squareToScreen(tile);
  ctx.translate(x, y);
  draw();
  ctx.restore();
}

export function drawRoute(ctx: Context, layer: Phaser.GameObjects.Graphics, state: BattleState,
  unit: BattleUnit, route: Tile[]) {
  const destination = route.at(-1)!;
  for (const tile of route.slice(1)) {
    const empty = stepAccess(state, unit, tile) === "stop";
    atTile(ctx, tile, () => {
      ctx.fillStyle = "rgba(246,212,141,.85)";
      ctx.strokeStyle = "#0b0c11";
      ctx.lineWidth = 4;
      ctx.beginPath();
      // Keep the dot clear of any unit the route passes through.
      if (empty) ctx.arc(60, 60, 14, 0, Math.PI * 2);
      else ctx.arc(16, 16, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (tile === destination) {
        ctx.strokeStyle = empty ? "#e6b85c" : "#a4aaba";
        ctx.lineWidth = 8;
        ctx.strokeRect(5, 5, 110, 110);
      }
    });
  }
  for (const [enemy, amount] of crossingGains(state, unit, route)) if (amount) atTile(ctx, enemy, () => annotation(ctx, enemy, () => {
    ctx.fillStyle = "#0b3049";
    const top = enemy.row ? -14 : 0;
    ctx.fillRect(2, top, 62, 44);
    ctx.fillStyle = "#91f4ff";
    ctx.font = "bold 46px system-ui";
    ctx.textAlign = "center";
    ctx.fillText("+" + amount, 33, top + 37, 59);
  }));
  const facing = faceToward(route.at(-2)!, destination);
  drawNotch(layer, { facing, downed: false }, destination, false);
}

// A separate layer keeps notches visible above the selection rim and crosshair.
export function drawNotch(layer: Phaser.GameObjects.Graphics, unit: Pick<BattleUnit, "facing" | "downed">, tile: Tile, clockHere: boolean, opacity = 1, hide = false) {
  const { facing, downed } = unit;
  const { x, y } = squareToScreen(tile);
  const horizontal = facing === "left" || facing === "right";
  const sign = facing === "up" || facing === "left" ? -1 : 1;
  // Leave room for the spell timer at bottom right and status badges at the top.
  const verticalX = hide && facing === "up" && !downed ? 105 : clockHere && facing === "down" ? 36 : downed ? 42 : 60;
  const cx = x + (horizontal ? 60 + sign * 57 : verticalX);
  const horizontalY = clockHere && facing === "right" ? 34 : downed ? 76 : 65;
  const cy = y + (horizontal ? horizontalY : facing === "up" ? 3 : downed ? 94 : 96);
  const bx = cx - (horizontal ? sign * 15 : 0);
  const by = cy - (horizontal ? 0 : sign * 17);
  const w = horizontal ? 0 : facing === "up" ? 12 : 16;
  const h = horizontal ? 15 : 0;
  layer.fillStyle(0xf4d48d, opacity).fillTriangle(cx, cy, bx - w, by - h, bx + w, by + h);
  layer.lineStyle(3, 0x0b0c11, opacity).strokeTriangle(cx, cy, bx - w, by - h, bx + w, by + h);
}

export function tintTiles(ctx: Context, tiles: Tile[], color: string) {
  ctx.fillStyle = color;
  for (const tile of tiles) {
    const { x, y } = squareToScreen(tile);
    ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
  }
}

export function highlightArea(ctx: Context, tiles: Tile[], lightning = false) {
  tintTiles(ctx, tiles, lightning ? "rgba(255,226,45,.5)" : "rgba(255,157,60,.42)");
  ctx.strokeStyle = lightning ? "#fff263" : "#ffb35c";
  ctx.lineWidth = 7;
  for (const tile of tiles) {
    atTile(ctx, tile, () => ctx.strokeRect(5, 5, tileSize - 10, tileSize - 10));
  }
}

export function showHolds(ctx: Context, state: BattleState, preview?: BattleUnit) {
  const holders = state.units.filter(u => u.shield?.holding || u.confronting);
  if (preview) holders.push(preview);
  for (const holder of holders) {
    for (const tile of heldTiles(holder)) atTile(ctx, tile, () => {
      ctx.strokeStyle = "#151b26";
      ctx.lineWidth = 12;
      ctx.strokeRect(7, 7, 106, 106);
      ctx.strokeStyle = holder.faction === "ally" ? "#ffe498" : "#ff886e";
      ctx.lineWidth = 9;
      ctx.setLineDash([17, 10]);
      ctx.strokeRect(7, 7, 106, 106);
    });
  }
}

export function shieldFront(ctx: Context, unit: BattleUnit, facing: Facing) {
  const tiles = frontTiles({ ...unit, facing });
  tintTiles(ctx, tiles, "rgba(120,160,255,.30)");
  for (const tile of tiles) atTile(ctx, tile, () => {
    ctx.strokeStyle = "#8fb7ff";
    ctx.lineWidth = 7;
    ctx.strokeRect(5, 5, 110, 110);
  });
}

export function shieldArrows(ctx: Context, unit: BattleUnit, facing: Facing) {
  for (const tile of tilesWithin(unit, 1)) {
    const dx = tile.column - unit.column, dy = tile.row - unit.row;
    if (!dx && !dy) continue;
    atTile(ctx, tile, () => {
      const chosen = faceToward(unit, tile) === facing;
      if (chosen) {
        ctx.strokeStyle = "#e6b85c";
        ctx.lineWidth = 8;
        ctx.strokeRect(5, 5, 110, 110);
      }
      ctx.translate(60, 60);
      ctx.rotate(Math.atan2(dy, dx));
      const arrow = new Path2D("M-30 0H30M5 -24L30 0 5 24");
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.lineWidth = 23;
      ctx.strokeStyle = "#121623";
      ctx.stroke(arrow);
      ctx.lineWidth = 13;
      ctx.strokeStyle = chosen ? "#f4d48d" : "#aab0c4";
      ctx.stroke(arrow);
    });
  }
}

export function markTarget(ctx: Context, friendly: boolean, skill: boolean, area = false) {
  ctx.lineWidth = 8;
  if (!friendly || skill || area) {
    const corners = new Path2D("M5 36V5H36 M84 5H115V36 M115 84V115H84 M36 115H5V84");
    if (area) {
      ctx.strokeStyle = "#14100f";
      ctx.lineWidth = 18;
      ctx.stroke(corners);
      ctx.lineWidth = 10;
    }
    ctx.strokeStyle = friendly ? (area ? "#ffcf6b" : "#7bd389") : "#ff7a63";
    ctx.stroke(corners);
    return;
  }
  ctx.strokeStyle = "#f5a524";
  ctx.setLineDash([18, 10]);
  ctx.strokeRect(5, 5, 110, 110);
  ctx.setLineDash([]);
  const badge = new Path2D("M24 2L46 42H2Z");
  ctx.fillStyle = "#f5a524";
  ctx.strokeStyle = "#1a1206";
  ctx.lineWidth = 4;
  ctx.lineJoin = "round";
  ctx.fill(badge);
  ctx.stroke(badge);
  ctx.lineWidth = 6;
  ctx.stroke(new Path2D("M24 15V28 M24 32V37"));
}

export function shot(ctx: Context, from: Tile, to: Tile, color: string, dashed = false) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = dashed ? 7 : 10;
  ctx.lineCap = "round";
  if (dashed) ctx.setLineDash([11, 16]);
  ctx.shadowColor = "#000";
  ctx.shadowBlur = 5;
  ctx.beginPath();
  ctx.moveTo(tileCentre(from).x, tileCentre(from).y);
  ctx.lineTo(tileCentre(to).x, tileCentre(to).y);
  ctx.stroke();
  ctx.restore();
}
