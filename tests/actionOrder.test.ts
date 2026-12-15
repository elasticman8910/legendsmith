import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish.json";
import {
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
  expect(unit(moved)).toMatchObject({ row: 3, hasMoved: true, hasActed: true, movedFrom: null });
  expect(moved.selectedUnitId).toBeNull();
  expect(undoMove(moved)).toBe(moved);
  expect(selectUnit(moved, "archer")).toBe(moved);
  expect(reachableTiles(moved, "archer")).toEqual([]);
});

test("an attacker can be deselected, switched away from and reselected to move", () => {
  const hit = attackUnit(setup(), "grunt_2");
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

test("an attacker boxed into a corner still has to wait or end the turn", () => {
  const state = setup();
  Object.assign(unit(state), { column: 0, row: 0 });
  Object.assign(unit(state, "grunt_1"), { column: 1, row: 0 });
  Object.assign(unit(state, "grunt_2"), { column: 0, row: 1 });
  const hit = attackUnit(state, "grunt_1");
  expect(reachableTiles(hit, "archer")).toEqual([]);
  expect(unit(hit)).toMatchObject({ hasAttacked: true, hasActed: false });
  expect(hit.selectedUnitId).toBe("archer");
  expect(unit(waitUnit(hit)).hasActed).toBe(true);
  const enemy = endPhase(hit);
  expect(unit(enemy).hasAttacked).toBe(true);
  expect(unit(endPhase(enemy)).hasAttacked).toBe(false);
});

test("move_then_attack ends the turn even if the unit attacks in place", () => {
  const rules: BattleRules = { action_order: "move_then_attack", line_of_sight: true, friendly_fire: true };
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
