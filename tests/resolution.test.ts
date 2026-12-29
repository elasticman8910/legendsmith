import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import {
  createBattleState, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";
import { attackTargets, attackUnit } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { resolveBattle } from "../src/engine/core/resolution";

function setup() {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  expect(result.warnings).toEqual([]);
  const placed = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placed.ok) throw new Error(placed.error);
  const state = createBattleState(result.config, placed.positions, loadRegistries().roster);
  const leader = state.units.find(unit => unit.id === "bandit_leader")!;
  const hero = state.units.find(unit => unit.id === "hero")!;
  hero.column = leader.column;
  hero.row = 1;
  return { state, leader, hero };
}

test.each([
  ["objective", "hp_below_pct"],
  ["trigger", "defeat_target"],
  ["trigger", "unit_dies"],
])("rejects %s with the wrong vocabulary value %s", (field, value) => {
  const input = structuredClone(skirmish);
  if (field === "objective") input.objectives.win[0].type = value;
  else input.exit_triggers[0].condition = value;
  const result = validateBattleConfig(input);
  if (result.ok) throw new Error("Expected rejection");
  expect(result.errors.join(" ")).toContain(field);
});

test("requires the trigger threshold", () => {
  const exit_triggers = [{ ...skirmish.exit_triggers[0], threshold: undefined }];
  const result = validateBattleConfig({ ...skirmish, exit_triggers });
  if (result.ok) throw new Error("Expected rejection");
  expect(result.errors.join(" ")).toContain("threshold");
});

test("the Leader flees once below 20% and the skirmish ends in victory", () => {
  const { state, leader, hero } = setup();
  expect(state.outcome).toBeNull();
  expect(state.units.every(unit => !unit.fled)).toBe(true);
  let current = state;
  for (let turn = 1; turn <= 5; turn++) {
    const selected = selectUnit(current, hero.id);
    const before = structuredClone(selected);
    current = attackUnit(selected, leader.id);
    expect(selected).toEqual(before);
    if (turn < 5) {
      expect(current.outcome).toBeNull();
      current = endPhase(endPhase(current));
    }
  }
  expect(current.outcome).toBe("victory");
  expect(current.selectedUnitId).toBeNull();
  expect(current.log).toHaveLength(7);
  expect(current.log.slice(-2)).toEqual([
    { type: "fled", turn: 5, unitId: leader.id, hpAfter: 3 },
    { type: "outcome", turn: 5, outcome: "victory" },
  ]);
  expect(resolveBattle(current)).toBe(current);
});

test("exact threshold does not trigger flight", () => {
  const { state, leader } = setup();
  leader.maxHp = 30;
  leader.hp = 11;
  const after = attackUnit(selectUnit(state, "hero"), leader.id);
  expect(after.units.find(unit => unit.id === leader.id)).toMatchObject({ hp: 6, fled: false });
  expect(after.outcome).toBeNull();
});

test.each(["unit_dies", "defeat_target"] as const)("%s accepts death without flight", type => {
  const { state, leader } = setup();
  state.objectives.win[0].type = type;
  leader.hp = 5;
  const result = attackUnit(selectUnit(state, "hero"), leader.id);
  expect(result.outcome).toBe("victory");
  expect(result.log.map(event => event.type)).toEqual(["attack", "outcome"]);
});

test("flight frees the tile without satisfying unit_dies, even with duplicate triggers", () => {
  const { state, leader } = setup();
  state.objectives.win[0].type = "unit_dies";
  state.exit_triggers.push({ ...state.exit_triggers[0] });
  leader.hp = 5;
  const before = structuredClone(state);
  const after = resolveBattle(state);
  expect(state).toEqual(before);
  expect(after.outcome).toBeNull();
  expect(after.log).toHaveLength(1);
  expect(attackTargets(after, "hero")).toEqual([]);
  const moved = moveUnit(selectUnit(after, "hero"), leader.column, leader.row);
  expect(moved.units.find(unit => unit.id === "hero")).toMatchObject({ column: 5, row: 0 });
});

test("a fled ally cannot be selected, moved or used to attack", () => {
  const { state, hero } = setup();
  hero.fled = true;
  expect(selectUnit(state, hero.id)).toBe(state);
  expect(reachableTiles(state, hero.id)).toEqual([]);
  expect(attackTargets(state, hero.id)).toEqual([]);
  expect(resolveBattle(state).outcome).toBeNull();
});

test.each(["ally", "enemy"])("all %s units out resolves independently of objectives", faction => {
  const { state } = setup();
  state.objectives.win[0].type = "unit_dies";
  for (const unit of state.units) if (unit.faction === faction) unit.fled = true;
  expect(resolveBattle(state).outcome).toBe(faction === "ally" ? "defeat" : "victory");
});

test("defeat takes priority when the hero dies and the leader flees", () => {
  const { state, hero, leader } = setup();
  hero.defeated = true;
  leader.hp = 1;
  const result = resolveBattle(selectUnit(state, "archer"));
  expect(result.outcome).toBe("defeat");
  expect(result.selectedUnitId).toBeNull();
  expect(result.log.at(-1)).toEqual({ type: "outcome", outcome: "defeat", turn: 1 });
});

test.each(["victory", "defeat"] as const)("all actions are locked after %s", outcome => {
  const { state } = setup();
  const selected = selectUnit(state, "hero");
  const moved = moveUnit(selected, 5, 2);
  for (const input of [state, selected, moved]) {
    const finished = { ...input, outcome };
    const before = structuredClone(finished);
    expect(selectUnit(finished, "archer")).toBe(finished);
    expect(deselect(finished)).toBe(finished);
    expect(moveUnit(finished, 5, 2)).toBe(finished);
    expect(undoMove(finished)).toBe(finished);
    expect(waitUnit(finished)).toBe(finished);
    expect(attackUnit(finished, "bandit_leader")).toBe(finished);
    expect(endPhase(finished)).toBe(finished);
    expect(finished).toEqual(before);
  }
});
