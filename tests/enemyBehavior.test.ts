import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish.json";
import { type BattleState, createBattleState, endPhase } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { distance } from "../src/engine/core/combat";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { loadBattle, loadBattleIndex } from "../src/translate/battleIndex";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

function tile(column: number, row: number) {
  return { column, row };
}

function setup(behavior?: string, friendly_fire = true) {
  const units = skirmish.units.map(unit => unit.id === "grunt_1" ? { ...unit, behavior } : unit);
  const result = validateBattleConfig({ ...skirmish, units });
  if (!result.ok) throw new Error(result.errors.join(", "));
  const initial = createBattleState(result.config, {
    hero: tile(4, 5), archer: tile(5, 4), grunt_1: tile(4, 4),
    grunt_2: tile(9, 8), bandit_leader: tile(9, 9),
  }, loadRegistries().roster, { friendly_fire });
  const state = endPhase(initial);
  const [hero, archer, enemy, blocker] = state.units;
  expect(enemy.behavior).toBe(behavior);
  return { state, hero, archer, enemy, blocker };
}

function act(state: BattleState) {
  const before = structuredClone(state);
  const result = nextEnemyAction(state);
  expect(nextEnemyAction(state)).toEqual(result);
  expect(state).toEqual(before);
  expect(result.units[2].hasActed).toBe(true);
  return result;
}

test.each(["aggressive_charge", "keep_distance"])("%s ranks defeat, damage and remaining HP", behavior => {
  const { state, hero, archer } = setup(behavior);
  archer.hp = 3;
  expect(act(state).log[0]).toMatchObject({ targetId: archer.id, defeated: true });
  archer.hp = 20;
  expect(act(state).log[0]).toMatchObject({ targetId: archer.id, damage: 3 });
  hero.hp = 1;
  expect(act(state).log[0]).toMatchObject({ targetId: hero.id, damage: 1, defeated: true });
  state.objectives.lose = [{ type: "defeat_all" }];
  hero.hp = 2;
  expect(act(state).log[0]).toMatchObject({ targetId: archer.id, damage: 3 });
});

test("charge chooses the best target before steps, then breaks tile ties by row and column", () => {
  const { state, hero, archer } = setup("aggressive_charge");
  Object.assign(hero, tile(6, 6));
  hero.hp = 1;
  const result = act(state);
  expect(result.log[0]).toMatchObject({ targetId: hero.id });
  expect(result.units[2]).toMatchObject(tile(6, 5));
  Object.assign(hero, tile(4, 6));
  Object.assign(archer, tile(4, 5));
  expect(act(state).units[2]).toMatchObject(tile(3, 6));
});

test("keep_distance retreats to the farthest clear tile, then minimizes steps", () => {
  const { state, hero, archer, enemy } = setup("keep_distance");
  enemy.stats.range = 3;
  Object.assign(archer, tile(9, 0));
  const result = act(state);
  expect(result.log[0]).toMatchObject({ targetId: hero.id });
  expect(distance(result.units[2], hero)).toBe(3);
  expect(result.units[2]).toMatchObject(tile(4, 2));
  Object.assign(archer, tile(4, 1));
  const moved = act(state).units[2];
  expect(Math.min(distance(moved, hero), distance(moved, archer))).toBe(3);
});

test("hunt_target takes a key hit over an easy defeat", () => {
  const { state, hero, archer } = setup("hunt_target");
  archer.hp = 1;
  expect(act(state).log[0]).toMatchObject({ targetId: hero.id, defeated: false });
});

test("a hunter advances toward a distant key unit and attacks from the destination", () => {
  const { state, hero, archer } = setup("hunt_target");
  Object.assign(hero, tile(4, 0));
  Object.assign(archer, tile(5, 2));
  state.units[2].stats.move = 2;
  const result = act(state);
  expect(result.units[2]).toMatchObject(tile(4, 2));
  expect(result.log[0]).toMatchObject({ targetId: archer.id });
  Object.assign(archer, tile(5, 4));
  expect(act(state).log).toEqual([]);
});

test.each([undefined, "protect_hero", "hunt_target", "keep_distance"])(
  "%s advances like charge without a key or an attack", behavior => {
    const { state, hero, archer } = setup(behavior);
    hero.fled = true;
    Object.assign(archer, tile(9, 5));
    const result = act(state);
    expect(result.units[2]).toMatchObject(tile(8, 4));
    expect(result.log).toEqual([]);
  },
);

test("with no key a hunter takes the same available hit as charge", () => {
  const { state } = setup("hunt_target");
  state.objectives.lose = [];
  expect(act(state).log[0]).toMatchObject({ targetId: "archer" });
});

test("hold_ground rechecks reach and injury each turn and can attack in place", () => {
  const { state, hero, archer, enemy } = setup("hold_ground");
  expect(act(state).units[2].hasMoved).toBe(false);
  expect(act(state).log[0]).toMatchObject({ targetId: archer.id });
  Object.assign(archer, tile(0, 0));
  Object.assign(hero, tile(9, 5));
  const still = act(state);
  expect(still.units[2]).toMatchObject({ ...tile(4, 4), hasMoved: false });
  expect(still.log).toEqual([]);
  const next = endPhase(endPhase(still));
  Object.assign(next.units[0], tile(9, 4));
  expect(act(next).log[0]).toMatchObject({ targetId: hero.id });
  enemy.hp--;
  expect(act(state).units[2]).toMatchObject(tile(8, 4));
});

for (const behavior of ["aggressive_charge", "keep_distance", "hunt_target", "hold_ground"]) {
  test.each([true, false])(behavior + " avoids a blocked shot with friendly fire %s", friendly => {
    const { state, hero, archer, enemy, blocker } = setup(behavior, friendly);
    Object.assign(blocker, tile(4, 3));
    Object.assign(hero, tile(4, 1));
    Object.assign(archer, tile(6, 4));
    enemy.stats.range = 3;
    enemy.stats.move = 1;
    const result = act(state);
    expect(result.log[0]).toMatchObject({ targetId: archer.id });
    expect(result.units[3].hp).toBe(blocker.hp);
  });
}

test("when two aims hit the same unit the enemy aims directly", () => {
  const { state, enemy, hero, archer } = setup();
  enemy.stats.range = 3;
  Object.assign(hero, tile(4, 7));
  Object.assign(archer, tile(4, 5));
  enemy.stats.move = 1;
  const result = act(state);
  expect(result.log[0]).toMatchObject({ targetId: archer.id });
  expect(result.log[0]).not.toHaveProperty("aimedId");
});

test.each(loadBattleIndex())("$title has a repeatable full enemy phase", ({ id }) => {
  const battle = loadBattle(id);
  if (!battle?.result.ok) throw new Error(id);
  const { config, warnings } = battle.result;
  expect(warnings).toEqual([]);
  const placed = placeUnits(config, GRID.columns, GRID.rows);
  if (!placed.ok) throw new Error(placed.error);
  const state = endPhase(createBattleState(config, placed.positions, loadRegistries().roster));
  const before = structuredClone(state);
  function run() {
    let current = state;
    for (const unit of state.units.filter(unit => unit.faction === "enemy")) {
      current = nextEnemyAction(current);
      expect(current.units.find(item => item.id === unit.id)?.hasActed).toBe(true);
    }
    expect(nextEnemyAction(current)).toBe(current);
    return current;
  }
  expect(run()).toEqual(run());
  expect(state).toEqual(before);
});
