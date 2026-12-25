import type { BattleUnit, Tile } from "../core/battleState";
import { atTile } from "./tileArt";

type Context = CanvasRenderingContext2D;

function crystal(ctx: Context, x: number, y: number, size: number) {
  ctx.beginPath();
  ctx.moveTo(x, y - size);
  ctx.lineTo(x + size * .76, y);
  ctx.lineTo(x, y + size);
  ctx.lineTo(x - size * .76, y);
  ctx.closePath();
  ctx.strokeStyle = "#081c32";
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.fillStyle = "#91f4ff";
  ctx.fill();
}

export function iceMarks(ctx: Context, unit: BattleUnit) {
  if (unit.chill) {
    const x = unit.facing === "left" ? 107 : 13;
    for (let i = 0; i < unit.chill; i++) {
      if (unit.channel || unit.dazzled) crystal(ctx, x, 46 + i * 19, 9);
      else crystal(ctx, x, 19 + i * 29, 13);
    }
  }
  if (unit.iced) {
    ctx.save();
    ctx.translate(unit.chill && unit.facing !== "left" ? 100 : 20, 15);
    ctx.beginPath();
    ctx.arc(0, 0, 19, 0, Math.PI * 2);
    ctx.fillStyle = "#0b3049";
    ctx.fill();
    ctx.strokeStyle = "#9deeff";
    ctx.lineWidth = 4;
    ctx.stroke();
    ctx.stroke(new Path2D("M0 -14V14M-12 -7L12 7M-12 7L12 -7"));
    ctx.restore();
  }
}

function snowflake(ctx: Context, x: number, y: number) {
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    ctx.rotate(Math.PI / 3);
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -17);
    ctx.moveTo(-6, -13);
    ctx.lineTo(0, -8);
    ctx.lineTo(6, -13);
  }
  ctx.strokeStyle = "#06192e";
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = "#d5fbff";
  ctx.lineWidth = 5;
  ctx.stroke();
}

export function frostedFloor(ctx: Context, square: Tile, occupied: boolean) {
  atTile(ctx, square, () => {
    ctx.fillStyle = "rgba(146,224,255,.30)";
    ctx.fillRect(0, 0, 120, 120);
    ctx.strokeStyle = "#a4eeff";
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.strokeRect(4, 4, 112, 112);
    if (occupied) return;
    const ghost = new Path2D("M19 99Q20 72 48 64V57C23 39 40 16 60 16S97 39 72 57V64Q100 72 101 99");
    ctx.fillStyle = "rgba(204,248,255,.30)";
    ctx.fill(ghost);
    ctx.strokeStyle = "rgba(207,250,255,.9)";
    ctx.stroke(ghost);
    ctx.setLineDash([]);
    snowflake(ctx, 60, 83);
  });
}

export function cornerSnowflake(ctx: Context, square: Tile) {
  atTile(ctx, square, () => {
    ctx.scale(1.13, 1.13);
    snowflake(ctx, 20, 20);
  });
}
