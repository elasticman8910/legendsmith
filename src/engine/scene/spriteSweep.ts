import type { BattleUnit, Tile } from "../core/battleState";

const cut = ["hold", "1", "2", "3", "4", "2", "3", "4"];
const wind = 360, step = 42, hold = 220;
const end = wind + step * cut.length;
export const sweepMs = end + hold;

export function sweepDrawing(ms: number) {
  const index = Math.floor((ms - wind) / step);
  return {
    whole: "sweep_" + cut[Math.max(0, Math.min(index, cut.length - 1))],
    turn: index < 0 ? -1 : index < 5 ? 0 : 1,
    trail: Math.max(0, Math.min(1, (ms - wind) / (end - wind))),
    opacity: Math.min(1, (sweepMs - ms) / hold),
  };
}

// Preserve each square's own time at the edge of the board or across a gap.
export function sweepHits(user: BattleUnit, tiles: Tile[]) {
  const dx = user.facing === "right" ? 1 : user.facing === "left" ? -1 : 0;
  const dy = user.facing === "down" ? 1 : user.facing === "up" ? -1 : 0;
  return tiles.map(tile => {
    const side = dx * (tile.row - user.row) - dy * (tile.column - user.column);
    return { tile, ms: wind + step * (3 + 2 * side) };
  }).sort((a,b) => a.ms - b.ms);
}

// In upright space the projection of a square along either axis is a half-height ellipse.
export function drawTrail(ctx: CanvasRenderingContext2D, facing: number, progress: number, opacity: number, front: boolean) {
  if (!progress || !opacity) return;
  const span = 110 / .62;
  const radius = span / Math.SQRT2;
  const start = Math.PI * (facing / 2 - .25 - 50 / 180);
  const arc = Math.PI * 132 / 180 * progress;
  ctx.save();
  ctx.translate(60, 90 - .4 * span);
  ctx.scale(radius, radius / 2);
  ctx.beginPath();
  ctx.rect(-2, front ? 0 : -2, 4, 2);
  ctx.clip();
  const ribbon = new Path2D();
  ribbon.arc(0, 0, 1.5, start, start + arc);
  for (let i = 32; i >= 0; --i) {
    const t = i / 32, angle = start + t * arc, r = 1.5 - .6 * t;
    ribbon.lineTo(r * Math.cos(angle), r * Math.sin(angle));
  }
  ribbon.closePath();
  const gradient = ctx.createLinearGradient(1.5*Math.cos(start), 1.5*Math.sin(start),
    1.5*Math.cos(start+arc), 1.5*Math.sin(start+arc));
  gradient.addColorStop(0, "rgba(255,250,230,0)");
  gradient.addColorStop(1, "rgba(255,250,230,.9)");
  ctx.globalAlpha *= opacity;
  ctx.fillStyle = gradient;
  ctx.fill(ribbon);
  ctx.restore();
}
