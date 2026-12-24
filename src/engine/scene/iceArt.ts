import type { BattleUnit } from "../core/battleState";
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
    for (let i = 0; i < unit.chill; i++) crystal(ctx, x, 19 + i * 29, 13);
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

// A hollow, faceted floor mark stays beneath any occupant. No token silhouette or HP strip.
export function drawIllusion(ctx: Context, owner: BattleUnit, letters: string) {
  if (!owner.illusion) return;
  atTile(ctx, owner.illusion, () => {
    const outline = new Path2D("M60 5L108 26L114 80L60 115L6 80L12 26Z");
    ctx.fillStyle = "rgba(131,224,252,.28)";
    ctx.fill(outline);
    ctx.strokeStyle = "#a4eeff";
    ctx.lineWidth = 5;
    ctx.setLineDash([14, 6]);
    ctx.stroke(outline);
    ctx.setLineDash([]);
    ctx.stroke(new Path2D("M21 28L60 7L99 28M21 86L60 111L99 86"));
    ctx.font = "bold 49px Arial, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "#12344e";
    ctx.lineWidth = 7;
    ctx.strokeText(letters, 60, 62, 87);
    ctx.fillStyle = "#ddfbff";
    ctx.fillText(letters, 60, 62, 87);
  });
}
