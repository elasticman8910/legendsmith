import type { BattleUnit, Tile } from "../core/battleState";
import type { Facing } from "../core/facing";
import { ground, height, width, tileSize, project, directions, type Diamond } from "./projection";

type Context = CanvasRenderingContext2D;
type Layer = { view: Diamond; labels: (() => void)[]; units?: () => void };
const frames = new WeakMap<Context, Layer>();

// The flat artwork stays in its original drawing order in Top view.
// In Diamonds, finish all ground paint before the standing figures and labels.
export function paintBoard(ctx: Context, view: Diamond | undefined, draw: () => void) {
  if (!view) return draw();
  const layer: Layer = { view, labels: [] };
  frames.set(ctx, layer);
  ctx.save();
  try {
    ctx.fillStyle = "#10131c";
    ctx.fillRect(0, 0, width, height);
    ctx.setTransform(ground(view));
    draw();
    layer.units?.();
    for (const label of layer.labels) label();
  } finally {
    ctx.restore();
    frames.delete(ctx);
  }
}

export function groundView(ctx: Context) {
  return frames.get(ctx)?.view;
}

export function figures(ctx: Context, draw: () => void) {
  const layer = frames.get(ctx);
  if (layer) layer.units = draw;
  else draw();
}

export function annotation(ctx: Context, tile: Tile, draw: () => void) {
  const layer = frames.get(ctx);
  if (!layer) return draw();
  layer.labels.push(() => {
    const { x, y } = project(tile, layer.view);
    const size = layer.view.span * .68;
    ctx.save();
    ctx.setTransform(size / tileSize, 0, 0, size / tileSize, x - size / 2, y - size / 2);
    draw();
    ctx.restore();
  });
}

export function plate(ctx: Context, unit: BattleUnit, facing: Facing) {
  const horse = unit.companion?.kind === "horse";
  const element = unit.creature?.element;
  const color = element ? { fire: "#e87946", ice: "#89d8f4", lightning: "#ffdb56", earth: "#b28b65" }[element]
    : horse ? "#ffbb4f" : unit.companion ? "#09857e"
    : unit.faction === "ally" ? "#428bcc" : "#d9553a";
  ctx.save();
  ctx.translate(60, 60);
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = unit.faction === "ally" ? "#c4e8ff" : "#ffab92";
  ctx.lineWidth = 4;
  ctx.stroke();
  if (!unit.downed && !unit.companion?.mountOnly) {
    ctx.rotate(directions.findIndex(d => d.toLowerCase() === facing) * Math.PI / 2);
    const arrow = new Path2D("M-19 -53L0 -89L19 -53Z");
    ctx.strokeStyle = "#271d12";
    ctx.stroke(arrow);
    ctx.fillStyle = "#ffda79";
    ctx.fill(arrow);
  }
  ctx.restore();
}
