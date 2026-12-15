export const DOUBLE_TAP_MS = 350;
export type GridTap = { column: number; row: number; time: number };

export function isDoubleTap(previous: GridTap | null, current: GridTap, windowMs: number) {
  if (!previous || previous.column !== current.column || previous.row !== current.row) return false;
  const elapsed = current.time - previous.time;
  return elapsed >= 0 && elapsed < windowMs;
}
