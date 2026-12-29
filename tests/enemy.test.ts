import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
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
    damage: 2, targetHpAfter: 28, defeated: false,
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
  expect(next.log[1]).toEqual({ type: "fled", turn: 1, unitId: "hero", hpAfter: 4 });
  expect(next.outcome).toBeNull();
});

function finishEnemyPhase(state: BattleState) {
  for (let beat = 0; beat < 6; beat++) {
    const next = act(state);
    if (next === state) return state;
    state = next;
  }
  expect(act(state)).toBe(state);
  return state;
}

test("idle Bandit 2 steps beside the Hero on turn 7 and hits on turns 7 and 8", () => {
  let state = setup();
  for (let turn = 1; turn <= 5; turn++) state = endPhase(endPhase(finishEnemyPhase(state)));
  expect(unit(state, "grunt_2")).toMatchObject({ column: 6, row: 9 });
  // Bandit 1 kills the Archer before Bandit 2 acts, so the route opens on turn 6.
  state = finishEnemyPhase(state);
  expect(unit(state, "archer").defeated).toBe(true);
  expect(unit(state, "grunt_2")).toMatchObject({ column: 3, row: 8 });
  for (const turn of [7, 8]) {
    state = finishEnemyPhase(endPhase(endPhase(state)));
    expect(unit(state, "grunt_2")).toMatchObject({ column: 3, row: 9 });
    expect(state.log).toContainEqual(expect.objectContaining({
      type: "attack", turn, attackerId: "grunt_2", targetId: "hero",
    }));
  }
});

test("from the original stalled turn 7 position, Bandit 2 detours and attacks on turn 8", () => {
  const state = setup();
  state.turn = 7;
  unit(state, "archer").defeated = true;
  Object.assign(unit(state, "grunt_1"), { column: 5, row: 9, hasActed: true });
  Object.assign(unit(state, "bandit_leader"), { column: 4, row: 8 });
  Object.assign(unit(state, "grunt_2"), { column: 6, row: 9 });
  const moved = act(state);
  expect(unit(moved, "grunt_2")).toMatchObject({ column: 3, row: 8, hasMoved: true });
  const next = finishEnemyPhase(endPhase(endPhase(finishEnemyPhase(moved))));
  expect(next.log).toContainEqual(expect.objectContaining({
    type: "attack", turn: 8, attackerId: "grunt_2", targetId: "hero",
  }));
});

test("a hunter takes a sideways step around a wall of allies", () => {
  const state = setup();
  const hunter = unit(state, "grunt_1");
  Object.assign(hunter, { column: 2, row: 4, behavior: "hunt_target", hasAttacked: true });
  hunter.stats.move = 1;
  Object.assign(unit(state, "hero"), { column: 6, row: 4 });
  const wall = unit(state, "archer");
  Object.assign(wall, { column: 3, row: 4 });
  state.units.push({ ...wall, id: "upper", row: 3 }, { ...wall, id: "lower", row: 5 });
  expect(unit(act(state), hunter.id)).toMatchObject({ column: 2, row: 3 });
});

test("after shooting, stop at the first tile in range and stay if already there", () => {
  const state = setup();
  const shooter = unit(state, "grunt_1");
  Object.assign(shooter, { column: 4, row: 3, hasAttacked: true });
  shooter.stats.range = 3;
  unit(state, "archer").fled = true;
  Object.assign(unit(state, "grunt_2"), { column: 4, row: 5 });
  expect(unit(act(state), shooter.id)).toMatchObject({ column: 4, row: 6 });
  shooter.row = 6;
  expect(unit(act(state), shooter.id)).toMatchObject({ column: 4, row: 6, hasMoved: false });
});

test("occupied attack tiles leave straight-line approach as the fallback", () => {
  const state = setup();
  unit(state, "archer").fled = true;
  Object.assign(unit(state, "hero"), { column: 0, row: 9 });
  Object.assign(unit(state, "grunt_2"), { column: 0, row: 8 });
  Object.assign(unit(state, "bandit_leader"), { column: 1, row: 9 });
  expect(unit(act(state), "grunt_1")).toMatchObject({ column: 0, row: 1 });
});

test("a full player wall cuts off even free attack tiles, so the enemy falls back to straight-line progress", () => {
  const state = setup();
  const enemy = unit(state, "grunt_1");
  Object.assign(enemy, { column: 2, row: 2, hasAttacked: true });
  Object.assign(unit(state, "hero"), { column: 8, row: 5 });
  const wall = unit(state, "archer");
  Object.assign(wall, { column: 4, row: 0 });
  for (let row = 1; row < GRID.rows; row++) {
    state.units.push({ ...wall, id: "wall_" + row, row });
  }
  unit(state, "hero").hp = 1;
  expect(unit(act(state), enemy.id)).toMatchObject({ column: 3, row: 5 });
});
