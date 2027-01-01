// The two tracks in the clip are 50 pixels either side of the anchor.
// Extrapolate the first and last interval to cover the whole picture.
export function line(piece: number[], at: number[], to: number[], y: number) {
  let i = 0;
  while (i < at.length - 2 && y > at[i + 1]) i++;
  const t = (y - at[i]) / (at[i + 1] - at[i]);
  const [ax, ay, bx, by] = [0, 1, 2, 3].map(k => to[4*i + k] + (to[4*i + 4 + k] - to[4*i + k]) * t);
  const left = .5 - piece[4] / 100, right = left + piece[2] / 100;
  return [ax + (bx - ax) * left, ay + (by - ay) * left, ax + (bx - ax) * right, ay + (by - ay) * right];
}

export function bend(ctx: CanvasRenderingContext2D, sheet: ImageBitmap, piece: number[], at: number[], to: number[]) {
  const [x, y, w, h] = piece;
  const cuts = [...at.filter(v => v > 0 && v < h), h];
  let top = 0, a = line(piece, at, to, 0);
  for (const end of cuts) {
    const last = line(piece, at, to, end);
    const parallel = Math.abs(last[2]-last[0] - (a[2]-a[0])) < .4 && Math.abs(last[3]-last[1] - (a[3]-a[1])) < .4;
    const count = parallel ? 1 : Math.ceil((end - top) / 4);
    const size = (end - top) / count;
    for (let i = 1; i <= count; i++) {
      const b = i === count ? last : line(piece, at, to, top + size);
      const m = a.map((v, k) => (v + b[k]) / 2);
      const dx = (m[2] - m[0]) / w, dy = (m[3] - m[1]) / w;
      const ex = (b[0] + b[2] - a[0] - a[2]) / 2 / size, ey = (b[1] + b[3] - a[1] - a[3]) / 2 / size;
      // Overlap the next strip by a pixel without sampling outside the picture.
      const height = Math.min(h - top, size + 1);
      ctx.save();
      ctx.transform(dx, dy, ex, ey, m[0] - ex * size / 2, m[1] - ey * size / 2);
      ctx.drawImage(sheet, x, y + top, w, height, 0, 0, w, height);
      ctx.restore();
      top += size;
      a = b;
    }
    top = end;
  }
}
