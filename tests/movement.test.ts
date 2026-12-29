import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { createBattleState, deselect, endPhase, finishBattle, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { attackOptions, attackUnit } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoableUnit, undoMove } from "../src/engine/core/movement";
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
  state.units.find(unit => unit.id === "grunt_2")!.row = 4;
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
  state.units.find(unit => unit.id === "grunt_2")!.row = 7;
  const stayed = waitUnit(state);
  expect(reachableTiles(stayed, "hero")).toEqual([]);
  expect(stayed.undoableUnitId).toBe("hero");
  expect(undoMove(stayed)).toEqual(state);
  const moved = moveUnit(state, 4, 8);
  expect(moved.selectedUnitId).toBe("hero");
  const before = structuredClone(moved);
  const waited = waitUnit(moved);
  expect(moved).toEqual(before);
  expect(waited.selectedUnitId).toBeNull();
  expect(waited.undoableUnitId).toBe("hero");
  expect(waited.units.find(unit => unit.id === "hero")).toMatchObject({
    row: 8, movedFrom: { column: 4, row: 9 }, hasActed: true,
  });
  expect(reachableTiles(waited, "hero")).toEqual([]);
  expect(undoMove(waited)).toEqual(state);
  expect(selectUnit(waited, "archer").selectedUnitId).toBe("archer");
});

test("ending without Wait keeps the destination and refreshes only the incoming side", () => {
  const state = setup();
  state.units.find(unit => unit.id === "grunt_2")!.row = 7;
  const moved = moveUnit(state, 4, 8);
  expect(moved.selectedUnitId).toBe("hero");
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

test("auto-wait ignores friendly targets and Undo restores the exact selected state", () => {
  const state = setup();
  expect(state.rules.friendly_fire).toBe(true);
  const moved = moveUnit(state, 6, 9);
  expect(moved.selectedUnitId).toBeNull();
  expect(moved.undoableUnitId).toBe("hero");
  expect(undoableUnit(moved)).toMatchObject({
    id: "hero", column: 6, row: 9, hasMoved: true, hasActed: true, hasAttacked: false,
  });
  expect(selectUnit(moved, "hero")).toBe(moved);
  const before = structuredClone(moved);
  const other = selectUnit(moved, "archer");
  expect(undoableUnit(other)).toBeNull();
  expect(undoMove(other)).toBe(other);
  expect(undoMove(deselect(other))).toEqual(state);
  expect(undoMove(moved)).toEqual(state);
  expect(moved).toEqual(before);
});

test("a shot blocked by an ally does not keep the Archer active", () => {
  const state = setup();
  Object.assign(state.units.find(unit => unit.id === "hero")!, { column: 5, row: 6 });
  state.units.find(unit => unit.id === "bandit_leader")!.row = 4;
  const archer = selectUnit(state, "archer");
  const moved = moveUnit(archer, 5, 7);
  expect(moved.selectedUnitId).toBeNull();
  expect(moved.undoableUnitId).toBe("archer");
  expect(undoMove(moved)).toEqual(archer);
});

test("another move replaces the last undo, and undoing it cannot revive the earlier one", () => {
  const first = moveUnit(setup(), 4, 8);
  const other = selectUnit(first, "archer");
  const second = moveUnit(other, 5, 8);
  expect(second.undoableUnitId).toBe("archer");
  const restored = undoMove(second);
  expect(restored).toEqual({ ...other, undoableUnitId: null });
  const cleared = deselect(restored);
  expect(undoMove(cleared)).toBe(cleared);
});

test("a move into attack range clears the previous finished unit's undo", () => {
  const state = setup();
  state.units.find(unit => unit.id === "bandit_leader")!.row = 3;
  const first = moveUnit(state, 4, 8);
  expect(first.undoableUnitId).toBe("hero");
  const moved = moveUnit(selectUnit(first, "archer"), 5, 7);
  expect(moved.selectedUnitId).toBe("archer");
  expect(moved.undoableUnitId).toBeNull();
  expect(undoableUnit(moved)?.id).toBe("archer");
  expect(deselect(moved)).toBe(moved);
});

test("a later attack, Wait, phase change or outcome clears the finished move", () => {
  const state = setup();
  state.units.find(unit => unit.id === "bandit_leader")!.row = 5;
  const first = moveUnit(state, 4, 8);
  const other = selectUnit(first, "archer");
  const before = structuredClone(other);
  expect(other.undoableUnitId).toBe("hero");
  expect(attackOptions(other, "archer").some(option => option.hit.id === "bandit_leader")).toBe(true);
  const hit = attackUnit(other, "bandit_leader");
  expect(hit.log).toHaveLength(1);
  const waited = waitUnit(other);
  expect(waited.undoableUnitId).toBe("archer");
  expect(undoMove(waited)).toEqual({ ...other, undoableUnitId: null });
  for (const next of [deselect(hit), endPhase(other), finishBattle(other, "defeat")]) {
    expect(next.undoableUnitId).toBeNull();
    expect(undoMove(next)).toBe(next);
  }
  expect(other).toEqual(before);
});
