import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish.json";
import { createBattleState, deselect, endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

function setup() {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placed = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placed.ok) throw new Error(placed.error);
  const state = createBattleState(result.config, placed.positions, loadRegistries().roster);
  return selectUnit(state, "hero");
}

test("open board reaches exactly the four-step diamond, clipped at each edge", () => {
  const state = setup();
  const hero = state.units.find(unit => unit.id === "hero")!;
  for (const [x, y] of [[4, 4], [0, 0], [9, 9]]) {
    const units = [{ ...hero, column: x, row: y }];
    const tiles = reachableTiles({ ...state, units }, "hero");
    const expected = [];
    for (let column = 0; column < GRID.columns; column++) {
      for (let row = 0; row < GRID.rows; row++) {
        const distance = Math.abs(x - column) + Math.abs(y - row);
        if (distance > 0 && distance <= 4) expected.push({ column, row });
      }
    }
    expect(tiles).toHaveLength(expected.length);
    expect(tiles).toEqual(expect.arrayContaining(expected));
  }
});

test("allies allow passage but enemies force a detour", () => {
  const state = setup();
  const tiles = reachableTiles(state, "hero");
  expect(tiles).not.toContainEqual({ column: 5, row: 9 });
  expect(tiles).toContainEqual({ column: 8, row: 9 });
  const units = state.units.map(unit => unit.id === "archer" ? { ...unit, faction: "enemy" } : unit);
  const blocked = reachableTiles({ ...state, units }, "hero");
  expect(blocked).not.toContainEqual({ column: 5, row: 9 });
  expect(blocked).not.toContainEqual({ column: 7, row: 9 });
  expect(blocked).toContainEqual({ column: 6, row: 9 });
});

test("refuses occupied, out-of-range and off-board destinations or no selection", () => {
  const state = setup();
  for (const [x, y] of [[5, 9], [4, 9], [4, 4], [4, 10]]) {
    expect(moveUnit(state, x, y)).toBe(state);
  }
  const empty = deselect(state);
  expect(moveUnit(empty, 4, 8)).toBe(empty);
});

test("moving locks selection and undo restores the exact previous position and range", () => {
  const state = setup();
  const moved = moveUnit(state, 4, 5);
  expect(moved.selectedUnitId).toBe("hero");
  expect(moved.units.find(unit => unit.id === "hero")).toMatchObject({
    column: 4, row: 5, hasMoved: true, movedFrom: { column: 4, row: 9 },
  });
  expect(reachableTiles(moved, "hero")).toEqual([]);
  expect(moveUnit(moved, 4, 6)).toBe(moved);
  expect(selectUnit(moved, "archer")).toBe(moved);
  expect(selectUnit(moved, "hero")).toBe(moved);
  expect(deselect(moved)).toBe(moved);
  const restored = undoMove(moved);
  expect(restored).toEqual(state);
  expect(moveUnit(restored, 4, 5)).toEqual(moved);
  expect(selectUnit(restored, "archer").selectedUnitId).toBe("archer");
  expect(deselect(restored).selectedUnitId).toBeNull();
});

test("Wait commits movement and prevents further moves even when waiting in place", () => {
  const state = setup();
  expect(reachableTiles(waitUnit(state), "hero")).toEqual([]);
  const waited = waitUnit(moveUnit(state, 4, 8));
  expect(waited.units.find(unit => unit.id === "hero")).toMatchObject({
    row: 8, movedFrom: null, hasActed: true,
  });
  expect(undoMove(waited)).toBe(waited);
  expect(selectUnit(waited, "archer").selectedUnitId).toBe("archer");
});

test("ending without Wait keeps the destination and refreshes only the incoming side", () => {
  const moved = moveUnit(setup(), 4, 8);
  const enemy = moved.units.find(unit => unit.faction === "enemy")!;
  enemy.hasMoved = true;
  enemy.movedFrom = { column: 0, row: 0 };
  const next = endPhase(moved);
  expect(next.selectedUnitId).toBeNull();
  expect(next.units.find(unit => unit.id === enemy.id)).toMatchObject({ hasMoved: false, movedFrom: null });
  expect(next.units.find(unit => unit.id === "hero")).toMatchObject({
    hasMoved: true, movedFrom: { column: 4, row: 9 },
  });
  expect(endPhase(next).units.find(unit => unit.id === "hero")).toMatchObject({
    column: 4, row: 8, hasMoved: false, movedFrom: null,
  });
});

test("movement and phase operations preserve their inputs", () => {
  const state = setup();
  const original = structuredClone(state);
  reachableTiles(state, "hero");
  const moved = moveUnit(state, 4, 8);
  const snapshot = structuredClone(moved);
  undoMove(moved);
  waitUnit(moved);
  endPhase(moved);
  expect(moved).toEqual(snapshot);
  expect(state).toEqual(original);
});
