import { expect, test } from "vitest";
import { DOUBLE_TAP_MS, isDoubleTap } from "../components/gridTap";

test("only consecutive taps on the same tile strictly inside the window count", () => {
  const first = { column: 2, row: 4, time: 100 };
  const next = { ...first, time: first.time + DOUBLE_TAP_MS - 1 };
  expect(isDoubleTap(null, next, DOUBLE_TAP_MS)).toBe(false);
  expect(isDoubleTap(first, next, DOUBLE_TAP_MS)).toBe(true);
  for (const other of [
    { ...next, column: 3 }, { ...next, row: 5 },
    { ...next, time: next.time + 1 }, { ...next, time: next.time + 2 },
  ]) {
    expect(isDoubleTap(first, other, DOUBLE_TAP_MS)).toBe(false);
  }
});
