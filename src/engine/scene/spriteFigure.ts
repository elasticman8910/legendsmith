import { blend, type Clip, type Person, type View } from "./spriteLibrary";

type Context = CanvasRenderingContext2D;
export type Drawing = { whole?: string; clip?: Clip; progress?: number };
type Style = { hidden?: boolean; finished: boolean; inspected: boolean; glow?: string; flash?: number; dim: boolean };

function put(ctx: Context, sheet: HTMLImageElement, [x,y,w,h,ax,ay]: number[]) {
  ctx.drawImage(sheet, x,y,w,h, -ax,-ay,w,h);
}

function limb(ctx: Context, sheet: HTMLImageElement, piece: number[], flip: boolean,
  [x0, y0, x1, y1]: number[]) {
  const mirror = flip ? -1 : 1;
  const px = (piece[6] - piece[4]) * mirror, py = piece[7] - piece[5];
  const stretch = Math.min(1.2, Math.max(.42, Math.hypot(x1 - x0, y1 - y0) / Math.hypot(px, py)));
  ctx.save();
  ctx.translate(x0, y0);
  ctx.rotate(Math.atan2(y1 - y0, x1 - x0));
  ctx.scale(stretch, 1);
  ctx.rotate(-Math.atan2(py, px));
  ctx.scale(mirror, 1);
  put(ctx, sheet, piece);
  ctx.restore();
}

function leg(ctx: Context, person: Person, frame: number[], i: number) {
  const { legs, legSheet } = person;
  const points = frame.slice(i, i + 6).map(x => x / 10);
  const code = frame[i + 6], n = Math.floor(code / 2), flip = !!(code % 2);
  limb(ctx, legSheet, legs.thigh, false, points);
  ctx.save();
  ctx.translate(points[4], points[5]);
  ctx.rotate(frame[i + 7] / 1000);
  ctx.scale(flip ? -1 : 1, 1);
  put(ctx, legSheet, legs["foot" + n]);
  ctx.restore();
  limb(ctx, legSheet, legs["shin" + n], flip, points.slice(2));
}

function drawing(person: Person, view: View, pose: Drawing) {
  const { pictures } = person.look;
  if (pose.whole) return { whole: pictures[view + "_" + pose.whole] };
  const { frame, running } = blend(pose.clip ?? person.moves.idle, view, pose.progress ?? 0, !pose.clip);
  return { frame, blade: running && pictures[view + "_run_blade"], body: pictures[view + (running ? "_run" : "_ready")] };
}
type Parts = ReturnType<typeof drawing>;

function assemble(ctx: Context, person: Person, parts: Parts) {
  if (parts.whole) return put(ctx, person.sheet, parts.whole);
  const { frame, blade, body } = parts;
  function torso(piece: number[]) {
    ctx.save();
    ctx.translate(frame[0] / 10, frame[1] / 10);
    ctx.rotate(frame[2] / 1000);
    put(ctx, person.sheet, piece);
    ctx.restore();
  }
  if (blade) torso(blade);
  leg(ctx, person, frame, frame[3] ? 12 : 4);
  leg(ctx, person, frame, frame[3] ? 4 : 12);
  torso(body);
}

// Bound just this pose, including the rotated blade and room for boots and the outline.
function bounds(parts: Parts) {
  if (parts.whole) {
    const [, , w, h, x, y] = parts.whole;
    return { x: -x - 4, y: -y - 4, w: w + 8, h: h + 8 };
  }
  const { frame, body, blade } = parts;
  const c = Math.cos(frame[2]/1000), s = Math.sin(frame[2]/1000);
  const xs: number[] = [], ys: number[] = [];
  for (const piece of [body, blade]) {
    if (!piece) continue;
    for (const x of [-piece[4], piece[2]-piece[4]]) {
      for (const y of [-piece[5], piece[3]-piece[5]]) {
        xs.push(frame[0]/10 + x*c - y*s);
        ys.push(frame[1]/10 + x*s + y*c);
      }
    }
  }
  for (const i of [4,6,8,12,14,16]) {
    xs.push(frame[i]/10 - 32, frame[i]/10 + 32);
    ys.push(frame[i+1]/10 - 32, frame[i+1]/10 + 32);
  }
  const x = Math.floor(Math.min(...xs))-4, y = Math.floor(Math.min(...ys))-4;
  return { x, y, w: Math.ceil(Math.max(...xs))-x+4, h: Math.ceil(Math.max(...ys))-y+4 };
}

function canvas(w: number, h: number) {
  const image = document.createElement("canvas");
  image.width = w;
  image.height = h;
  return image.getContext("2d")!;
}

function compose(person: Person, parts: Parts, style: Style) {
  const { x, y, w, h } = bounds(parts);
  const ctx = canvas(w, h);
  ctx.save();
  ctx.translate(-x, -y);
  assemble(ctx, person, parts);
  ctx.restore();
  if (style.finished) {
    const image = ctx.getImageData(0, 0, w, h), p = image.data;
    for (let i = 0; i < p.length; i += 4) {
      const grey = .3*p[i] + .59*p[i+1] + .11*p[i+2];
      for (let j = i; j < i+3; j++) p[j] = .43*(grey+p[j]);
    }
    ctx.putImageData(image, 0, 0);
  }
  ctx.globalCompositeOperation = "source-atop";
  if (style.hidden) {
    ctx.fillStyle = "#bcacf054";
    ctx.fillRect(0, 0, w, h);
  }
  if (style.flash) {
    ctx.fillStyle = "rgba(255,255,255," + style.flash + ")";
    ctx.fillRect(0, 0, w, h);
  }
  const edge = style.glow || (style.inspected ? "#fff9da" : style.hidden ? "#bcacf0" : null);
  if (!edge) return { x, y, image: ctx.canvas };
  const outline = canvas(w,h);
  for (const [dx,dy] of [[-3,0],[3,0],[0,-3],[0,3],[-2,-2],[2,2],[2,-2],[-2,2]]) {
    outline.drawImage(ctx.canvas, dx, dy);
  }
  outline.globalCompositeOperation = "source-in";
  outline.fillStyle = edge;
  outline.globalAlpha = style.hidden ? .85 : 1;
  outline.fillRect(0,0,w,h);
  outline.globalCompositeOperation = "destination-out";
  outline.globalAlpha = 1;
  outline.drawImage(ctx.canvas,0,0);
  outline.globalCompositeOperation = "source-over";
  outline.globalAlpha = style.hidden ? .5 : 1;
  outline.drawImage(ctx.canvas,0,0);
  return { x, y, image: outline.canvas };
}

type Cached = ReturnType<typeof compose> & { key: string; clip?: Clip };
const cache = new WeakMap<Person, Cached>();

export function drawPerson(ctx: Context, person: Person, view: View, pose: Drawing, style: Style) {
  ctx.save();
  ctx.translate(60, 90);
  ctx.scale(159.7 / person.height, 159.7 / person.height);
  if (!style.hidden && !style.finished && !style.inspected && !style.dim && !style.glow && !style.flash) {
    assemble(ctx, person, drawing(person, view, pose));
  } else {
    const key = [view, pose.whole, pose.progress, style.hidden, style.finished, style.inspected,
      style.glow, style.flash, style.dim].join("/");
    let cached = cache.get(person);
    if (cached?.key !== key || cached.clip !== pose.clip) {
      cached = { ...compose(person, drawing(person, view, pose), style), key, clip: pose.clip };
      cache.set(person, cached);
    }
    ctx.drawImage(cached.image, cached.x, cached.y);
  }
  ctx.restore();
}
