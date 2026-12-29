import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import {
  allAlliesFinished, finishBattle, waitUnitById,
  type BattleRules, type BattleState, createBattleState, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";
import { attackTargets, attackUnit, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

function setup(rules?: Partial<BattleRules>) {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  const state = createBattleState(result.config, placement.positions, loadRegistries().roster, rules);
  unit(state, "archer").row = 2;
  return selectUnit(state, "archer");
}

function unit(state: BattleState, id = "archer") {
  return state.units.find(item => item.id === id)!;
}

test("free is the default and one attack leaves only movement or Wait", () => {
  const state = setup();
  expect(state.rules.action_order).toBe("free");
  expect(setup({}).rules).toEqual(state.rules);
  expect(state.units.every(item => !item.hasAttacked)).toBe(true);
  const before = structuredClone(state);
  const hit = attackUnit(state, "grunt_2");
  expect(state).toEqual(before);
  expect(hit.selectedUnitId).toBe("archer");
  expect(unit(hit)).toMatchObject({ hasAttacked: true, hasMoved: false, hasActed: false });
  expect(attackTargets(hit, "archer")).toEqual([]);
  expect(previewAttack(hit, "archer", "bandit_leader")).toBeNull();
  expect(attackUnit(hit, "bandit_leader")).toBe(hit);
  expect(undoMove(hit)).toBe(hit);
  expect(unit(waitUnit(hit)).hasActed).toBe(true);
  const snapshot = structuredClone(hit);
  const moved = moveUnit(hit, 5, 3);
  expect(hit).toEqual(snapshot);
  expect(unit(moved)).toMatchObject({ row: 3, hasMoved: true, hasActed: true, movedFrom: { column: 5, row: 2 } });
  expect(moved.selectedUnitId).toBeNull();
  expect(undoMove(moved)).toEqual(hit);
  expect(selectUnit(moved, "archer")).toBe(moved);
  expect(reachableTiles(moved, "archer")).toEqual([]);
});

test("an attacker can be deselected, switched away from and reselected to move", () => {
  const hit = attackUnit(setup({ unit_commitment: false }), "grunt_2");
  expect(deselect(hit).selectedUnitId).toBeNull();
  const hero = selectUnit(hit, "hero");
  expect(hero.selectedUnitId).toBe("hero");
  const back = selectUnit(hero, "archer");
  expect(back.selectedUnitId).toBe("archer");
  expect(attackTargets(back, "archer")).toEqual([]);
  expect(unit(moveUnit(back, 5, 3))).toMatchObject({ row: 3, hasActed: true });
});

test("moving first locks selection until undo, Wait or attack", () => {
  const state = setup();
  const moved = moveUnit(state, 5, 3);
  expect(unit(moved)).toMatchObject({ hasMoved: true, hasAttacked: false, hasActed: false });
  expect(deselect(moved)).toBe(moved);
  expect(selectUnit(moved, "hero")).toBe(moved);
  expect(reachableTiles(moved, "archer")).toEqual([]);
  expect(moveUnit(moved, 5, 4)).toBe(moved);
  expect(undoMove(moved)).toEqual(state);
  expect(unit(waitUnit(moved)).hasActed).toBe(true);
  const hit = attackUnit(moved, "grunt_2");
  expect(unit(hit)).toMatchObject({ hasMoved: true, hasAttacked: true, hasActed: true, movedFrom: null });
  expect(hit.selectedUnitId).toBeNull();
  expect(undoMove(hit)).toBe(hit);
});

test.each([true, false])("a boxed-in attacker finishes with commitment %s", unit_commitment => {
  const state = setup({ unit_commitment });
  Object.assign(unit(state), { column: 0, row: 0 });
  Object.assign(unit(state, "grunt_1"), { column: 1, row: 0 });
  Object.assign(unit(state, "grunt_2"), { column: 0, row: 1 });
  const before = structuredClone(state);
  const hit = attackUnit(state, "grunt_1");
  expect(state).toEqual(before);
  expect(reachableTiles(hit, "archer")).toEqual([]);
  expect(unit(hit)).toMatchObject({ hasAttacked: true, hasActed: true });
  expect(hit.selectedUnitId).toBeNull();
  expect(waitUnit(hit)).toBe(hit);
  expect(unit(waitUnit(hit)).hasActed).toBe(true);
  const enemy = endPhase(hit);
  expect(unit(enemy).hasAttacked).toBe(true);
  expect(unit(endPhase(enemy)).hasAttacked).toBe(false);
});

test("move_then_attack ends the turn even if the unit attacks in place", () => {
  const rules: BattleRules = {
    second_hit: false, defeat_rule: "fainted", action_order: "move_then_attack", line_of_sight: true, friendly_fire: true, unit_commitment: true,
  };
  const hit = attackUnit(setup(rules), "grunt_2");
  expect(hit.rules).toEqual(rules);
  expect(unit(hit)).toMatchObject({ hasActed: true, hasAttacked: true, hasMoved: false });
  expect(hit.selectedUnitId).toBeNull();
  expect(reachableTiles(hit, "archer")).toEqual([]);
  expect(endPhase(hit).rules).toEqual(rules);
});

test.each(["free", "move_then_attack"] as const)("standing enemies finish under %s", action_order => {
  const state = setup({ action_order });
  Object.assign(unit(state), { column: 3, row: 1 });
  const enemy = endPhase(state);
  const before = structuredClone(enemy);
  const after = nextEnemyAction(enemy);
  expect(enemy).toEqual(before);
  expect(unit(after, "grunt_1")).toMatchObject({ hasAttacked: true, hasActed: true, hasMoved: false });
  expect(unit(endPhase(endPhase(after)), "grunt_1").hasAttacked).toBe(false);
});

test("default commitment locks an attacker until movement, Wait or End turn", () => {
  const state = setup();
  expect(state.rules.unit_commitment).toBe(true);
  const hit = attackUnit(state, "grunt_2");
  const before = structuredClone(hit);
  expect(selectUnit(hit, "hero")).toBe(hit);
  expect(selectUnit(hit, "archer")).toBe(hit);
  expect(deselect(hit)).toBe(hit);
  expect(selectUnit(waitUnit(hit), "hero").selectedUnitId).toBe("hero");
  expect(selectUnit(moveUnit(hit, 5, 3), "hero").selectedUnitId).toBe("hero");
  expect(endPhase(hit)).toMatchObject({ phase: "enemy", selectedUnitId: null });
  expect(hit).toEqual(before);
});

test.each([true, false])("Undo releases a moved unit with commitment %s", unit_commitment => {
  const state = setup({ unit_commitment });
  const moved = moveUnit(state, 5, 3);
  const before = structuredClone(moved);
  expect(selectUnit(moved, "hero")).toBe(moved);
  expect(deselect(moved)).toBe(moved);
  const restored = undoMove(moved);
  expect(restored).toEqual(state);
  expect(selectUnit(restored, "hero").selectedUnitId).toBe("hero");
  expect(moved).toEqual(before);
});

test("defeating a blocker leaves its tile available to the attacker", () => {
  const state = setup();
  Object.assign(unit(state), { column: 0, row: 0 });
  Object.assign(unit(state, "grunt_1"), { column: 1, row: 0, hp: 1 });
  Object.assign(unit(state, "grunt_2"), { column: 0, row: 1 });
  expect(reachableTiles(state, "archer")).toEqual([]);
  const hit = attackUnit(state, "grunt_1");
  expect(hit.selectedUnitId).toBe("archer");
  expect(unit(hit).hasActed).toBe(false);
  expect(reachableTiles(hit, "archer")).toContainEqual({ column: 1, row: 0 });
});

test("Wait by id spends an unselected or selected ally and Undo restores both actions", () => {
  const selected = setup();
  const state = deselect(selected);
  const before = structuredClone(state);
  const waited = waitUnitById(state, "archer");
  expect(waited).toEqual(waitUnitById(selected, "archer"));
  expect(waited.selectedUnitId).toBeNull();
  expect(unit(waited).hasActed).toBe(true);
  expect(waitUnitById(waited, "archer")).toBe(waited);
  const restored = undoMove(waited);
  expect(restored).toEqual(selected);
  expect(reachableTiles(restored, "archer").length).toBeGreaterThan(0);
  expect(attackTargets(restored, "archer").length).toBeGreaterThan(0);
  expect(state).toEqual(before);
});

test("Wait by id respects commitment, faction, phase and outcome", () => {
  const state = setup();
  expect(waitUnitById(state, "grunt_2")).toBe(state);
  for (const inactive of [endPhase(state), finishBattle(state, "victory")]) {
    expect(waitUnitById(inactive, "archer")).toBe(inactive);
  }
  for (const locked of [moveUnit(state, 5, 3), attackUnit(state, "grunt_2")]) {
    expect(waitUnitById(locked, "hero")).toBe(locked);
    expect(unit(waitUnitById(locked, "archer")).hasActed).toBe(true);
  }
});

test.each(["defeated", "fled"] as const)("a %s ally cannot wait and does not prevent the prompt", flag => {
  const state = setup();
  const waited = waitUnit(state);
  expect(allAlliesFinished(waited)).toBe(false);
  expect(allAlliesFinished(waitUnitById(waited, "hero"))).toBe(true);
  const out = structuredClone(waited);
  unit(out, "hero")[flag] = true;
  expect(waitUnitById(out, "hero")).toBe(out);
  expect(allAlliesFinished(out)).toBe(true);
  expect(allAlliesFinished(undoMove(out))).toBe(false);
});

test("Undo after attacking then waiting or moving restores commitment and keeps the defeat", () => {
  const state = setup();
  unit(state, "grunt_2").hp = 1;
  const hit = attackUnit(state, "grunt_2");
  expect(unit(hit, "grunt_2").defeated).toBe(true);
  expect(hit.log).toHaveLength(1);
  for (const finished of [waitUnit(hit), moveUnit(hit, 5, 3)]) {
    const before = structuredClone(finished);
    const restored = undoMove(finished);
    expect(restored).toEqual(hit);
    expect(selectUnit(restored, "hero")).toBe(restored);
    expect(attackTargets(restored, "archer")).toEqual([]);
    expect(reachableTiles(restored, "archer")).toContainEqual({ column: 5, row: 3 });
    expect(finished).toEqual(before);
  }
});

test("an attack that finishes a stationary unit cannot be undone", () => {
  const boxed = setup();
  Object.assign(unit(boxed), { column: 0, row: 0 });
  Object.assign(unit(boxed, "grunt_1"), { column: 1, row: 0 });
  Object.assign(unit(boxed, "grunt_2"), { column: 0, row: 1 });
  for (const state of [boxed, setup({ action_order: "move_then_attack" })]) {
    const hit = attackUnit(state, "grunt_2");
    expect(unit(hit)).toMatchObject({ hasAttacked: true, hasActed: true });
    expect(hit.undoableUnitId).toBeNull();
    expect(undoMove(hit)).toBe(hit);
  }
});
