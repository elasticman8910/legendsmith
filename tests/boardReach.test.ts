import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { createBattleState, selectUnit, type BattleUnit } from "../src/engine/core/battleState";
import { attackDestination, inspectionArea } from "../src/engine/core/boardReach";
import { previewAttack } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

const tile = (column: number, row: number) => ({ column, row });
const result = validateBattleConfig(skirmish);
if (!result.ok) throw new Error(result.errors.join(", "));
const initial = createBattleState(result.config, {
  hero: tile(0, 9), archer: tile(4, 8), grunt_1: tile(2, 4), grunt_2: tile(8, 0), bandit_leader: tile(9, 0),
}, loadRegistries().roster);
const [hero, archer, enemy, guard] = initial.units;

function setup(unit: BattleUnit, ...others: BattleUnit[]) {
  return selectUnit({ ...initial, units: [unit, ...others] }, unit.id);
}

test("inspection ignores phase and spent actions, respecting blockers and passage without changing player moves", () => {
  const spent = { ...enemy, ...tile(0, 0), hasMoved: true, hasActed: true, hasAttacked: true };
  const state = setup({ ...hero, ...tile(0, 1) }, spent, { ...guard, ...tile(1, 0) });
  const before = structuredClone(state);
  const moves = reachableTiles(state, hero.id);
  expect(reachableTiles(state, spent.id)).toEqual([]);
  const area = inspectionArea(state, spent.id)!;
  expect(area.move).toContainEqual(tile(4, 0));
  expect(area.move).not.toContainEqual(tile(1, 0));
  expect(area.move).not.toContainEqual(tile(0, 3));
  expect(area.attack).toContainEqual(tile(0, 1));
  expect(area.attack).toContainEqual(tile(1, 0));
  expect(reachableTiles(state, hero.id)).toEqual(moves);
  expect(state).toEqual(before);
});

test.each([1, 3])("range %i adds exactly the clipped fringe, even for hold_ground", range => {
  const unit = { ...enemy, ...tile(0, 0), behavior: "hold_ground", stats: { ...enemy.stats, range } };
  const area = inspectionArea(setup(hero, unit), unit.id)!;
  const move = [], attack = [];
  for (let row = 0; row < 10; row++) {
    for (let column = 0; column < 10; column++) {
      const d = column + row;
      if (d > 0 && d <= 4) move.push(tile(column, row));
      if (d > 4 && d <= 4 + range) attack.push(tile(column, row));
    }
  }
  expect(area.move).toHaveLength(move.length);
  expect(area.move).toEqual(expect.arrayContaining(move));
  expect(area.attack).toEqual(attack);
});

test.each(["fled", "defeated"])("%s units have no area or destination", flag => {
  const state = setup(archer, { ...enemy, [flag]: true });
  expect(inspectionArea(state, enemy.id)).toBeNull();
  expect(attackDestination(state, enemy.id)).toBeNull();
});

test("full range, then fewest steps and lowest row, with a normal undoable move", () => {
  const state = setup(archer, enemy);
  const before = structuredClone(state);
  const dest = attackDestination(state, enemy.id)!;
  expect(dest).toEqual(tile(4, 6));
  const moved = moveUnit(state, dest.column, dest.row);
  expect(moved.selectedUnitId).toBe(archer.id);
  expect(moved.units[0]).toMatchObject({ hasMoved: true, hasActed: false });
  expect(previewAttack(moved, archer.id, enemy.id)?.hit.id).toBe(enemy.id);
  expect(moved.log).toEqual([]);
  expect(undoMove(moved)).toEqual(state);
  expect(state).toEqual(before);
});

test("melee goes adjacent, breaking symmetric detours by lowest column", () => {
  const state = setup({ ...hero, ...tile(2, 7) }, enemy, { ...archer, ...tile(2, 5) });
  expect(attackDestination(state, enemy.id)).toEqual(tile(1, 4));
});

test.each([true, false])("an ally intercepting the first choice forces a clear shot (friendly fire %s)", friendly_fire => {
  const state = setup(archer, enemy, { ...hero, ...tile(3, 5) });
  const rules = { ...state.rules, friendly_fire };
  expect(attackDestination({ ...state, rules }, enemy.id)).toEqual(tile(3, 7));
  expect(attackDestination({ ...state, rules: { ...rules, line_of_sight: false } }, enemy.id)).toEqual(tile(4, 6));
});

test("an intervening enemy also rules out a destination", () => {
  expect(attackDestination(setup(archer, enemy, { ...guard, ...tile(3, 5) }), enemy.id)).toEqual(tile(3, 7));
});

test("never approach an unreachable, already hittable or invalid target or use a spent action", () => {
  for (const flags of [{ hasMoved: true }, { hasAttacked: true }, { hasActed: true }]) {
    expect(attackDestination(setup({ ...archer, ...flags }, enemy), enemy.id)).toBeNull();
  }
  expect(attackDestination(setup(hero, enemy), enemy.id)).toBeNull();
  expect(attackDestination(setup(archer, { ...enemy, ...tile(4, 4) }), enemy.id)).toBeNull();
  const state = setup(archer, enemy, hero);
  expect(attackDestination(state, hero.id)).toBeNull();
  expect(attackDestination({ ...state, selectedUnitId: null }, enemy.id)).toBeNull();
  expect(attackDestination({ ...state, phase: "enemy" }, enemy.id)).toBeNull();
  expect(attackDestination({ ...state, outcome: "victory" }, enemy.id)).toBeNull();
});

test("an aim in range that would hit a blocker can be lined up from another tile", () => {
  const state = setup(archer, { ...enemy, ...tile(4, 4) }, { ...hero, ...tile(4, 6) });
  expect(previewAttack(state, archer.id, enemy.id)?.hit.id).toBe(hero.id);
  const destination = attackDestination(state, enemy.id)!;
  expect(destination).toEqual(tile(3, 7));
  const moved = moveUnit(state, destination.column, destination.row);
  expect(previewAttack(moved, archer.id, enemy.id)?.hit.id).toBe(enemy.id);
});
