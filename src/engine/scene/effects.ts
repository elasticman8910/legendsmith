import { groundView } from "./diamondArt";
import type { Color } from "../../translate/presentation";
import type { BattleUnit, Tile } from "../core/battleState";
import { anchor, project, squareToScreen, tileCentre, tileSize, type Point } from "./projection";

export const colors: Record<Color, string> = {
  fire: "#ff8936", heal: "#7df5a2", steel: "#d7ebff",
  shadow: "#b895ff", arcane: "#ad92ff", gold: "#ffda79",
};

type Context = CanvasRenderingContext2D;
type Paint = (ctx: Context, t: number) => void;
type Animate = (ms: number, frame: (t: number) => void) => Promise<void>;
type Layer = { owner?: string; paint: Paint; t: number; under: boolean };

function ring(ctx: Context, centre: Point, radius: number, color: string) {
  ctx.strokeStyle = ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, radius, 0, 2 * Math.PI);
  ctx.stroke();
}

export class EffectKit {
  private layers = new Set<Layer>();
  private cancelled = false;

  constructor(private animate: Animate, private offset: (x: number, y: number) => void,
    private slide: (unit: BattleUnit, end: Tile) => Promise<void>) {}

  draw(ctx: Context, under: boolean, owner?: string | null) {
    for (const layer of this.layers) {
      if (layer.under !== under || (owner !== undefined && layer.owner !== (owner ?? undefined))) continue;
      ctx.save();
      layer.paint(ctx, layer.t);
      ctx.restore();
    }
  }

  cancel() {
    this.cancelled = true;
    this.layers.clear();
    this.offset(0, 0);
  }

  private async paint(ms: number, paint: Paint, under = false, middle?: () => void, owner?: string) {
    if (this.cancelled) return;
    const layer = { paint, t: 0, under, owner };
    this.layers.add(layer);
    await this.animate(ms, t => {
      if (layer.t < .5 && t >= .5) middle?.();
      layer.t = t;
    });
    this.layers.delete(layer);
  }

  projectile(from: BattleUnit, target: Tile | BattleUnit, style: "arrow" | "bolt" | "orb",
    color: Color, duration = 150, start: Point = { x: 0, y: -.26 }) {
    const origin = { column: from.column, row: from.row };
    const end = { column: target.column, row: target.row };
    return this.paint(duration, (ctx, t) => {
      const view = groundView(ctx);
      const a = view ? project(origin, view) : anchor(origin, "centre");
      const b = view ? project(end, view) : "id" in target ? anchor(end, "centre") : tileCentre(end);
      if (view) {
        // Launch from the upright token. A ground-targeted spell descends.
        ctx.resetTransform();
        a.x += view.span * start.x;
        a.y += view.span * start.y;
        if ("id" in target) b.y -= view.span * .26;
        const scale = view.span / 190;
        ctx.scale(scale, scale);
        a.x /= scale;
        a.y /= scale;
        b.x /= scale;
        b.y /= scale;
      }
      const dx = b.x - a.x, dy = b.y - a.y;
      ctx.shadowColor = ctx.fillStyle = ctx.strokeStyle = colors[color];
      ctx.shadowBlur = style === "arrow" ? 6 : 22;
      if (style === "orb") {
        for (let i = 6; i >= 0; i--) {
          const k = Math.max(0, t - i * .033);
          ctx.globalAlpha = 1 - i / 7;
          if (!i) ctx.fillStyle = "#fff5cc";
          ctx.beginPath();
          ctx.arc(a.x + k * dx, a.y + k * dy - 32 * Math.sin(k * Math.PI), 17 - i * 2, 0, Math.PI * 2);
          ctx.fill();
        }
        return;
      }
      ctx.translate(a.x + dx * t, a.y + dy * t);
      ctx.rotate(Math.atan2(dy, dx));
      if (style === "bolt") {
        ctx.fill(new Path2D("M-64 0L0 -12V12Z"));
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fillStyle = "#fff";
        ctx.fill();
      } else {
        ctx.lineWidth = 6;
        ctx.stroke(new Path2D("M-66 0H0L-19 -12M0 0L-19 12"));
      }
    }, false, undefined, from.id);
  }

  async burst(tiles: Tile[], color: Color) {
    await Promise.all([
      this.paint(290, (ctx, t) => {
        ctx.fillStyle = colors[color];
        ctx.globalAlpha = .85 * (1 - t);
        for (const tile of tiles) {
          const { x, y } = squareToScreen(tile);
          ctx.fillRect(x + 2, y + 2, tileSize - 4, tileSize - 4);
        }
      }, true),
      this.paint(290, (ctx, t) => {
        ctx.globalAlpha = 1 - t;
        for (const tile of tiles) ring(ctx, tileCentre(tile), 12 + 54 * t, colors[color]);
      }),
    ]);
  }

  pulse(unit: BattleUnit, color: Color, small = false) {
    return this.paint(small ? 200 : 320, (ctx, t) => {
      ctx.globalAlpha = 1 - t * t;
      ring(ctx, groundView(ctx) ? tileCentre(unit) : anchor(unit, "feet"), (24 + 80 * t) * (small ? .62 : 1), colors[color]);
    }, true);
  }

  arc(tiles: Tile[], color: Color, hit: () => void, owner?: string) {
    if (!tiles.length) {
      hit();
      return Promise.resolve();
    }
    const a = tileCentre(tiles[0]), b = tileCentre(tiles.at(-1)!);
    const dx = b.x - a.x, dy = b.y - a.y;
    return this.paint(210, (ctx, t) => {
      ctx.strokeStyle = ctx.shadowColor = colors[color];
      ctx.shadowBlur = 12;
      ctx.lineWidth = 12;
      ctx.globalAlpha = 1 - .6 * t;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const k = i / 24 * t, bend = Math.sin(k * Math.PI) * .12;
        ctx.lineTo(a.x + dx * k + dy * bend, a.y + dy * k - dx * bend);
      }
      ctx.stroke();
    }, false, hit, owner);
  }

  shove(unit: BattleUnit, end: Tile) {
    return this.slide(unit, end);
  }

  async shake(style: "light" | "strong") {
    await this.animate(150, t => {
      const distance = (style === "strong" ? 15 : 7) * (1 - t);
      this.offset(distance * Math.sin(t * 6 * Math.PI), distance * Math.sin(t * 4 * Math.PI));
    });
    this.offset(0, 0);
  }
}
