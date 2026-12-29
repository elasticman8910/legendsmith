import { expect, test } from "vitest";
import { classLabel, weaponIcon, unitNumber } from "../src/engine/scene/token";
import { createBattleState } from "../src/engine/core/battleState";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";
import skirmish from "../data/battles/test_skirmish_legacy.json";

test.each([
  ["unit_hero_swordsman", "sword"],
  ["unit_knight", "shield"],
  ["unit_militia_archer", "bow"],
  ["unit_bandit_archer", "bow"],
  ["unit_bandit_scout", "dagger"],
  ["unit_bandit_grunt", "axe"],
  ["unit_bandit_leader", "crown"],
  ["unit_mage", "staff"],
  ["unit_bandit_mage", "staff"],
  ["unit_brute", "club"],
  ["unit_villager", "pitchfork"],
])("%s has a %s regardless of range", (id, expected) => {
  expect(weaponIcon(id, 1)).toBe(expected);
  expect(weaponIcon(id, 4)).toBe(expected);
});

test.each([
  ["unit_fighter", "FI"], ["unit_guard", "GU"], ["unit_scout", "SC"],
  ["unit_class_mage", "MA"], ["unit_acolyte", "AC"], ["unit_monk", "MO"],
])("%s shows its letters followed by any unit number", (id, code) => {
  expect(classLabel(id, "Unnumbered")).toBe(code);
  expect(classLabel(id, "Enemy Unit 2")).toBe(code + "2");
});

test("legacy units keep weapon icons even when their class name matches", () => {
  expect(classLabel("unit_mage", "Mage")).toBeNull();
  expect(classLabel("unit_bandit_scout", "Bandit Scout 2")).toBeNull();
});

test("unknown units use the range boundary", () => {
  expect(weaponIcon("unknown", 1)).toBe("sword");
  expect(weaponIcon("unknown", 2)).toBe("bow");
});

test("only a trailing unit number appears beside the icon", () => {
  expect(unitNumber("Bandit 2")).toBe(2);
  expect(unitNumber("Bandit Archer 1")).toBe(1);
  expect(unitNumber("Hero")).toBeNull();
});

test("battle state carries the roster reference independently of display names", () => {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placed = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placed.ok) throw new Error(placed.error);
  const state = createBattleState(result.config, placed.positions, loadRegistries().roster);
  expect(state.units.map(unit => unit.rosterRef)).toEqual(skirmish.units.map(unit => unit.roster_ref));
});
