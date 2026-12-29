import { annotation } from "./diamondArt";
import type { Tile } from "../core/battleState";
type Context = CanvasRenderingContext2D;

// A faceted boulder, shared with the smaller ochre Earth glyph.
export function boulder(ctx: Context, earth = false) {
  const shape = new Path2D("M15 80L24 48L49 23L78 31L101 64L97 86L70 99L34 94Z");
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#181b25";
  ctx.lineWidth = 10;
  ctx.stroke(shape);
  ctx.fillStyle = earth ? "#925330" : "#848996";
  ctx.fill(shape);
  ctx.fillStyle = earth ? "#f7bf72" : "#dee3ec";
  ctx.fill(new Path2D("M24 48L49 23L78 31L59 52L37 64Z"));
  ctx.fillStyle = earth ? "#633523" : "#505462";
  ctx.fill(new Path2D("M15 80L48 82L62 59L78 31L70 73L101 64L97 86L70 99L34 94Z"));
}

export function rubbleArt(ctx: Context, rock: Tile & { stacks: number }) {
  boulder(ctx);
  annotation(ctx, rock, () => count(ctx, rock.stacks));
}

function count(ctx: Context, stacks: number) {
  ctx.beginPath();
  ctx.arc(89, 31, 27, 0, 2 * Math.PI);
  ctx.fillStyle = "#191c29";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#dedce0";
  ctx.stroke();
  ctx.fillStyle = "white";
  ctx.textAlign = "center";
  ctx.font = "bold 46px sans-serif";
  ctx.fillText(String(stacks), 89, 47);
}
