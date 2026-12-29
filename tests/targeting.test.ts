import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { createBattleState, endPhase, selectUnit, type BattleRules } from "../src/engine/core/battleState";
import { attackOptions, attackTargets, attackUnit, previewAttack, shotPath } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { loadRegistries } from "../src/translate/registries";
import { validateBattleConfig } from "../src/translate/battleConfig";

function tile(column: number, row: number) {
  return { column, row };
}

function setup(rules: Partial<BattleRules> = {}) {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const initial = createBattleState(result.config, {
    archer: tile(0, 0), hero: tile(1, 0), grunt_1: tile(4, 0),
    grunt_2: tile(2, 0), bandit_leader: tile(9, 9),
  }, loadRegistries().roster, rules);
  const state = selectUnit(initial, "archer");
  const [hero, archer, far, near, leader] = state.units;
  return { state, hero, archer, far, near, leader };
}

test("Bresenham excludes both endpoints and follows the direction of aim", () => {
  const from = tile(0, 0);
  expect(shotPath(from, tile(0, 1))).toEqual([]);
  expect(shotPath(from, tile(1, 1))).toEqual([]);
  expect(shotPath(tile(3, 1), tile(0, 1))).toEqual([tile(2, 1), tile(1, 1)]);
  expect(shotPath(from, tile(3, 3))).toEqual([tile(1, 1), tile(2, 2)]);
  const path = shotPath(from, tile(2, 5));
  expect(path).toEqual([tile(0, 1), tile(1, 2), tile(1, 3), tile(2, 4)]);
  expect(shotPath(from, tile(2, 5))).toEqual(path);
  expect(shotPath(from, tile(2, 1))).toEqual([tile(1, 1)]);
  expect(from).toEqual(tile(0, 0));
});

test("the nearest unit intercepts and takes damage using its own defense", () => {
  const { state, hero, archer, far } = setup();
  expect(state.rules).toMatchObject({ line_of_sight: true, friendly_fire: true });
  const before = structuredClone(state);
  const options = attackOptions(state, archer.id);
  expect(options).toContainEqual({ aimed: far, hit: hero });
  expect(options.some(option => option.aimed === archer)).toBe(false);
  expect(attackTargets(state, archer.id)).toEqual([]);
  expect(previewAttack(state, archer.id, far.id)).toEqual({
    hit: hero, friendly: true, damage: 2, targetHpAfter: 28, defeats: false,
  });
  const result = attackUnit(state, far.id);
  expect(result.units[0].hp).toBe(28);
  expect(result.units[2].hp).toBe(far.hp);
  expect(result.log).toEqual([{
    type: "attack", turn: 1, attackerId: archer.id, targetId: hero.id, aimedId: far.id,
    damage: 2, targetHpAfter: 28, defeated: false,
  }]);
  expect(state).toEqual(before);
});

test("both melee and ranged units can aim at allies, but never themselves", () => {
  const { state, hero, archer, near } = setup();
  expect(previewAttack(state, hero.id, archer.id)?.hit).toBe(archer);
  expect(previewAttack(state, archer.id, hero.id)?.hit).toBe(hero);
  expect(previewAttack(state, hero.id, near.id)?.hit).toBe(near);
  expect(attackUnit(state, archer.id)).toBe(state);
  Object.assign(hero, tile(0, 3));
  expect(previewAttack(state, archer.id, hero.id)).toMatchObject({ hit: hero, friendly: true });
});

test("an intercepted shot can defeat the Hero and lose the battle", () => {
  const { state, hero, far } = setup();
  hero.hp = 1;
  const before = structuredClone(state);
  expect(previewAttack(state, "archer", far.id)).toMatchObject({ defeats: true, targetHpAfter: 0 });
  const result = attackUnit(state, far.id);
  expect(result.outcome).toBe("defeat");
  expect(result.units[0].defeated).toBe(true);
  expect(state).toEqual(before);
});

test("a friendly hit can trigger flight", () => {
  const { state, hero, far } = setup();
  hero.hp = 7;
  state.exit_triggers = [{ ...state.exit_triggers[0], target_id: hero.id }];
  const result = attackUnit(state, far.id);
  expect(result.units[0].fled).toBe(true);
  expect(result.log[1]).toMatchObject({ type: "fled", unitId: hero.id });
});

test.each(["fled", "defeated"] as const)("a %s unit cannot intercept", flag => {
  const { state, hero, near, far } = setup({ friendly_fire: false });
  hero[flag] = true;
  expect(previewAttack(state, "archer", far.id)?.hit).toBe(near);
  expect(attackTargets(state, "archer")).toEqual([near]);
  expect(attackUnit(state, far.id).log[0]).toMatchObject({ targetId: near.id, aimedId: far.id });
});

test("friendly fire off blocks friendly aims and shots through allies", () => {
  const { state, hero, far } = setup({ friendly_fire: false });
  expect(attackOptions(state, "archer")).toEqual([]);
  expect(previewAttack(state, "archer", hero.id)).toBeNull();
  expect(previewAttack(state, "archer", far.id)).toBeNull();
  expect(attackUnit(state, far.id)).toBe(state);
  Object.assign(hero, tile(3, 0));
  expect(previewAttack(state, "archer", hero.id)).toBeNull();
});

test.each([true, false])("sight off hits the aimed unit directly with friendly fire %s", friendly_fire => {
  const { state, archer, far } = setup({ line_of_sight: false, friendly_fire });
  const preview = previewAttack(state, archer.id, far.id);
  expect(preview).toEqual({ hit: far, friendly: false, damage: 4, targetHpAfter: 14, defeats: false });
  const result = attackUnit(state, far.id);
  expect(result.units[2].hp).toBe(preview?.targetHpAfter);
  expect(result.log[0]).toMatchObject({ targetId: far.id, damage: preview?.damage });
  expect(result.log[0]).not.toHaveProperty("aimedId");
});

test("an enemy takes a clear shot instead of hitting a friendly blocker", () => {
  const { state, far, hero, archer } = setup();
  far.stats.range = 4;
  hero.hp = 1;
  Object.assign(archer, tile(4, 3));
  const lethal = nextEnemyAction(endPhase(state));
  expect(lethal.log[0]).toMatchObject({ attackerId: far.id, targetId: hero.id, defeated: true });
  expect(lethal.units[2]).toMatchObject({ column: 2, row: 1, hasMoved: true });
  // With no way around the blocker this turn, the clear shot still wins.
  far.stats.move = 1;
  const enemy = endPhase(state);
  const before = structuredClone(enemy);
  const result = nextEnemyAction(enemy);
  expect(result.log[0]).toMatchObject({ attackerId: far.id, targetId: archer.id });
  expect(result.units[2].hasMoved).toBe(false);
  expect(enemy).toEqual(before);
});

test("an enemy moves to the closest clear firing tile if its current shot is blocked", () => {
  const { state, far, hero, archer } = setup();
  far.stats.range = 4;
  Object.assign(archer, tile(9, 8));
  const result = nextEnemyAction(endPhase(state));
  expect(result.units[2]).toMatchObject({ column: 2, row: 1, hasActed: true });
  expect(result.log[0]).toMatchObject({ attackerId: far.id, targetId: hero.id });
});

test("enemies rank the units they would hit, even when the aimed ally has lower HP", () => {
  const { state, hero, archer, near, far } = setup();
  far.stats.range = 4;
  Object.assign(near, tile(9, 8));
  archer.hp = 1;
  const lethal = nextEnemyAction(endPhase(state));
  expect(lethal.units[2]).toMatchObject({ column: 1, row: 1 });
  expect(lethal.log[0]).toMatchObject({ attackerId: far.id, targetId: archer.id, defeated: true });
  far.stats.move = 1;
  const result = nextEnemyAction(endPhase(state));
  expect(result.log[0]).toMatchObject({ attackerId: far.id, targetId: hero.id });
  expect(result.units[1].hp).toBe(1);
});

test("a friendly hit follows the action order and cannot be repeated", () => {
  for (const action_order of ["free", "move_then_attack"] as const) {
    const { state, hero, archer } = setup({ action_order });
    const result = attackUnit(state, hero.id);
    expect(result.units[1]).toMatchObject({
      hasAttacked: true, hasActed: action_order === "move_then_attack",
    });
    expect(attackOptions(result, archer.id)).toEqual([]);
    expect(attackUnit(result, hero.id)).toBe(result);
  }
});
