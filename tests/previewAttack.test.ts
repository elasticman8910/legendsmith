import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { type BattleRules, createBattleState, selectUnit } from "../src/engine/core/battleState";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

function setup(attack = 1, rules: Partial<BattleRules> = {}) {
  const units = skirmish.units.map(unit =>
    unit.id === "hero" ? { ...unit, stat_mods: { attack } } : unit
  );
  const result = validateBattleConfig({ ...skirmish, units });
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  const state = createBattleState(result.config, placement.positions, loadRegistries().roster, rules);
  const hero = state.units.find(unit => unit.id === "hero")!;
  const archer = state.units.find(unit => unit.id === "archer")!;
  const bandit = state.units.find(unit => unit.id === "grunt_2")!;
  hero.row = 1;
  archer.row = 3;
  return { state, hero, archer, bandit };
}

test.each([
  { attacker: "hero", target: "grunt_2", modifier: 1, damage: 6 },
  { attacker: "archer", target: "bandit_leader", modifier: 1, damage: 3 },
  { attacker: "archer", target: "grunt_2", modifier: 1, damage: 4 },
  { attacker: "hero", target: "grunt_2", modifier: 3, damage: 22 },
  { attacker: "hero", target: "grunt_2", modifier: 0.1, damage: 1 },
])("$attacker vs $target previews $damage damage without changing state", ({
  attacker, target, modifier, damage,
}) => {
  const { state } = setup(modifier, { line_of_sight: false });
  const before = structuredClone(state);
  const preview = previewAttack(state, attacker, target);
  expect(state).toEqual(before);
  const after = attackUnit(selectUnit(state, attacker), target);
  const hit = after.units.find(unit => unit.id === target)!;
  expect(preview).toEqual({
    hit: before.units.find(unit => unit.id === target), friendly: false,
    damage, targetHpAfter: hit.hp, defeats: hit.defeated,
  });
  expect(after.log[0]).toMatchObject({ type: "attack", damage, targetId: target });
});

test("rejects distant, friendly, wrong-phase and spent attacks and finished battles", () => {
  const { state, hero, archer, bandit } = setup(1, { friendly_fire: false });
  expect(previewAttack(state, hero.id, "grunt_1")).toBeNull();
  expect(previewAttack(state, archer.id, hero.id)).toBeNull();
  expect(previewAttack(state, bandit.id, hero.id)).toBeNull();
  expect(previewAttack({ ...state, outcome: "victory" }, hero.id, bandit.id)).toBeNull();
  hero.hasActed = true;
  expect(previewAttack(state, hero.id, bandit.id)).toBeNull();
});

test.each(["fled", "defeated"] as const)("excludes a %s attacker or target", flag => {
  const { state, hero, bandit } = setup();
  hero[flag] = true;
  expect(previewAttack(state, hero.id, bandit.id)).toBeNull();
  hero[flag] = false;
  bandit[flag] = true;
  expect(previewAttack(state, hero.id, bandit.id)).toBeNull();
});
