import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish.json";
import { createBattleState, endPhase, isInBattle, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { reachableTiles } from "../src/engine/core/movement";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

function setup() {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  const initial = createBattleState(result.config, placement.positions, loadRegistries().roster);
  return endPhase(initial);
}

function unit(state: BattleState, id: string) {
  return state.units.find(unit => unit.id === id)!;
}

function act(state: BattleState) {
  const before = structuredClone(state);
  const next = nextEnemyAction(state);
  expect(state).toEqual(before);
  expect(nextEnemyAction(state)).toEqual(next);
  return next;
}

test("attacks an adjacent Hero without moving", () => {
  const state = setup();
  Object.assign(unit(state, "hero"), { column: 3, row: 1 });
  const next = act(state);
  expect(unit(next, "grunt_1")).toMatchObject({ column: 3, row: 0, hasMoved: false, hasActed: false });
  const moved = act(next);
  expect(unit(moved, "grunt_1")).toMatchObject({ column: 5, row: 2, hasMoved: true, hasActed: true });
  expect(moved.log).toEqual(next.log);
  expect(unit(moved, "grunt_2")).toEqual(unit(state, "grunt_2"));
  expect(next.log).toEqual([{
    type: "attack", turn: 1, attackerId: "grunt_1", targetId: "hero",
    damage: 1, targetHpAfter: 29, defeated: false,
  }]);
});

test("moves through friendly units to the lowest row among equally short attacks", () => {
  const state = setup();
  Object.assign(unit(state, "hero"), { column: 5, row: 2 });
  const next = act(state);
  expect(unit(next, "grunt_1")).toMatchObject({ column: 5, row: 1, hasMoved: true, hasActed: true });
  expect(next.log[0]).toMatchObject({ targetId: "hero" });
});

test("the weaker distant Archer takes priority over the key Hero", () => {
  const state = setup();
  Object.assign(unit(state, "hero"), { column: 3, row: 2 });
  Object.assign(unit(state, "archer"), { column: 0, row: 0 });
  const next = act(state);
  expect(unit(next, "grunt_1")).toMatchObject({ column: 1, row: 0 });
  expect(next.log[0]).toMatchObject({ targetId: "archer" });
});

test("enemy movement crosses its side but cannot cross the player side", () => {
  const state = setup();
  const tiles = reachableTiles(state, "grunt_1");
  expect(tiles).toContainEqual({ column: 7, row: 0 });
  expect(tiles).not.toContainEqual({ column: 4, row: 0 });
  Object.assign(unit(state, "hero"), { column: 6, row: 0 });
  expect(reachableTiles(state, "grunt_1")).not.toContainEqual({ column: 7, row: 0 });
  expect(reachableTiles(state, "hero")).toEqual([]);
});

test.each([[30, "archer"], [20, "hero"]] as const)("chooses by HP then unit order at Hero HP %i", (hp, id) => {
  const state = setup();
  Object.assign(unit(state, "hero"), { column: 3, row: 1, hp });
  Object.assign(unit(state, "archer"), { column: 2, row: 0 });
  expect(act(state).log[0]).toMatchObject({ targetId: "archer" });
  // Isolate the HP and unit-order tie breakers by equalizing higher priorities.
  state.objectives.lose = [];
  unit(state, "archer").stats.defense = unit(state, "hero").stats.defense;
  expect(act(state).log[0]).toMatchObject({ targetId: id });
});

test("advances one enemy per call in order, without stopping on occupied or off-grid tiles", () => {
  let state = setup();
  const acted: string[] = [];
  for (const id of ["grunt_1", "grunt_2", "bandit_leader"]) {
    state = act(state);
    acted.push(id);
    expect(state.units.filter(unit => unit.hasActed).map(unit => unit.id)).toEqual(acted);
    expect(state.log).toEqual([]);
    const tiles = new Set<string>();
    for (const { column, row } of state.units.filter(isInBattle)) {
      expect(column >= 0 && column < GRID.columns && row >= 0 && row < GRID.rows).toBe(true);
      tiles.add(`${column},${row}`);
    }
    expect(tiles.size).toBe(5);
  }
  expect(unit(state, "grunt_1")).toMatchObject({ column: 5, row: 2 });
  expect(act(state)).toBe(state);
});

test("stays and spends its action if all closer tiles are occupied", () => {
  const state = setup();
  unit(state, "grunt_1").stats.move = 1;
  Object.assign(unit(state, "archer"), { column: 7, row: 0 });
  expect(unit(act(state), "grunt_1")).toMatchObject({ column: 3, row: 0, hasActed: true });
});

test("skips defeated and fled enemies and does nothing during ally phase", () => {
  const state = setup();
  unit(state, "grunt_1").defeated = true;
  unit(state, "grunt_2").fled = true;
  const next = act(state);
  expect(next.units.filter(unit => unit.hasActed).map(unit => unit.id)).toEqual(["bandit_leader"]);
  expect(act(next)).toBe(next);
  const ally = endPhase(next);
  expect(act(ally)).toBe(ally);
});

test("Hero defeat stops the phase before the next enemy", () => {
  const state = setup();
  Object.assign(unit(state, "hero"), { column: 3, row: 1, hp: 1 });
  const next = act(state);
  expect(next.outcome).toBe("defeat");
  expect(next.log.map(event => event.type)).toEqual(["attack", "outcome"]);
  expect(unit(next, "grunt_2").hasActed).toBe(false);
  expect(act(next)).toBe(next);
});

test("an enemy attack can trigger an ally's flight", () => {
  const state = setup();
  Object.assign(unit(state, "hero"), { column: 3, row: 1, hp: 6 });
  state.exit_triggers = [{ ...state.exit_triggers[0], target_id: "hero" }];
  const next = act(state);
  expect(unit(next, "hero").fled).toBe(true);
  expect(next.log[1]).toEqual({ type: "fled", turn: 1, unitId: "hero", hpAfter: 5 });
  expect(next.outcome).toBeNull();
});
