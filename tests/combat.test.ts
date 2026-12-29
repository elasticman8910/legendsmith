import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { type BattleRules, createBattleState, endPhase, selectUnit } from "../src/engine/core/battleState";
import { attackTargets, attackUnit } from "../src/engine/core/combat";
import { moveUnit, reachableTiles } from "../src/engine/core/movement";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

function setup(modifiers = {}, rules: Partial<BattleRules> = {}) {
  const units = skirmish.units.map(unit =>
    unit.id === "hero" ? { ...unit, stat_mods: modifiers } : unit
  );
  const result = validateBattleConfig({ ...skirmish, units });
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  const { roster } = loadRegistries();
  const inputs = [result.config, placement.positions, roster, rules] as const;
  const before = structuredClone(inputs);
  const state = createBattleState(...inputs);
  expect(inputs).toEqual(before);
  const hero = state.units.find(unit => unit.id === "hero")!;
  const archer = state.units.find(unit => unit.id === "archer")!;
  const bandit = state.units.find(unit => unit.id === "grunt_2")!;
  hero.row = 1;
  archer.row = 3;
  return { state, hero, archer, bandit };
}

test("multipliers round, clamp and update both HP fields", () => {
  const { hero, state } = setup({ hp: 1.25, attack: 0.01, defense: 0.5, move: 1.5, range: 2 });
  expect(hero.stats).toEqual({ hp: 38, attack: 1, defense: 2, move: 6, range: 2, magic: 2, resistance: 3, speed: 6 });
  expect(hero).toMatchObject({ hp: 38, maxHp: 38, defeated: false });
  expect(state.log).toEqual([]);
});

test("melee and ranged targets use orthogonal distance, faction, phase and action status", () => {
  const { state, hero, archer, bandit } = setup({}, { line_of_sight: false });
  expect(attackTargets(state, hero.id)).toEqual([bandit]);
  expect(attackTargets(state, archer.id).map(unit => unit.id)).toEqual(["grunt_2", "bandit_leader"]);
  expect(attackTargets(endPhase(state), hero.id)).toEqual([]);
  expect(attackTargets(state, bandit.id)).toEqual([]);
  hero.hasActed = true;
  expect(attackTargets(state, hero.id)).toEqual([]);
  bandit.defeated = true;
  expect(attackTargets(state, archer.id)).not.toContain(bandit);
});

test("move then attack commits the move, spends the action and appends one event", () => {
  const { state, hero, bandit } = setup({}, { action_order: "move_then_attack", line_of_sight: false });
  hero.row = 4;
  const moved = moveUnit(selectUnit(state, hero.id), 4, 1);
  expect(moved.units.find(unit => unit.id === hero.id)?.hasMoved).toBe(true);
  const before = structuredClone(moved);
  const after = attackUnit(moved, bandit.id);
  expect(moved).toEqual(before);
  expect(after.selectedUnitId).toBeNull();
  expect(after.units.find(unit => unit.id === hero.id)).toMatchObject({ hasActed: true, movedFrom: null });
  expect(after.units.find(unit => unit.id === bandit.id)?.hp).toBe(12);
  expect(after.log).toEqual([{
    type: "attack", turn: 1, attackerId: hero.id, targetId: bandit.id,
    damage: 6, targetHpAfter: 12, defeated: false,
  }]);
  const second = attackUnit(selectUnit(after, "archer"), bandit.id);
  expect(second.log).toEqual([...after.log, {
    type: "attack", turn: 1, attackerId: "archer", targetId: bandit.id,
    damage: 4, targetHpAfter: 8, defeated: false,
  }]);
});

test("high defense still takes the damage floor and attacking in place prevents movement", () => {
  const { state, hero, bandit } = setup({}, { action_order: "move_then_attack" });
  bandit.stats.defense = 20;
  const after = attackUnit(selectUnit(state, hero.id), bandit.id);
  expect(after.log[0]).toMatchObject({ damage: 2, targetHpAfter: 16 });
  expect(reachableTiles(after, hero.id)).toEqual([]);
  expect(moveUnit(selectUnit(after, hero.id), 4, 2)).toBe(after);
});

test.each([1, 6])("defeat at %i HP frees the tile and preserves the defeated unit", hp => {
  const { state, hero, bandit } = setup();
  bandit.hp = hp;
  const after = attackUnit(selectUnit(state, hero.id), bandit.id);
  expect(after.log[0]).toMatchObject({ defeated: true, targetHpAfter: 0, damage: 6 });
  expect(after.units.find(unit => unit.id === bandit.id)).toMatchObject({ hp: 0, defeated: true });
  const next = selectUnit(endPhase(endPhase(after)), hero.id);
  expect(next.log).toEqual(after.log);
  expect(attackTargets(next, hero.id)).toEqual([]);
  expect(attackUnit(next, bandit.id)).toBe(next);
  const moved = moveUnit(next, bandit.column, bandit.row);
  expect(moved.units.find(unit => unit.id === hero.id)).toMatchObject({ column: 4, row: 0 });
});

test("invalid attacks and defeated allies leave state unchanged", () => {
  const { state, hero, bandit } = setup();
  const selected = selectUnit(state, hero.id);
  const before = structuredClone(selected);
  expect(attackUnit(state, bandit.id)).toBe(state);
  for (const id of ["archer", "grunt_1", "missing"]) {
    expect(attackUnit(selected, id)).toBe(selected);
  }
  expect(selected).toEqual(before);
  hero.defeated = true;
  expect(selectUnit(state, hero.id)).toBe(state);
  expect(attackTargets(state, hero.id)).toEqual([]);
  expect(reachableTiles(state, hero.id)).toEqual([]);
});
