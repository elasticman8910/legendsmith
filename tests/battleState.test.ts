import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import {
  createBattleState, deselect, endPhase, selectUnit, waitUnit,
} from "../src/engine/core/battleState";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { loadRegistries } from "../src/translate/registries";

const { roster } = loadRegistries();

function initialState() {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  return createBattleState(result.config, placement.positions, roster);
}

test("turn one starts with five unspent units at full roster HP", () => {
  const state = initialState();
  expect(state).toMatchObject({ turn: 1, phase: "ally", selectedUnitId: null });
  expect(state.units).toHaveLength(5);
  for (const [index, unit] of state.units.entries()) {
    const entry = roster.units.find(item => item.id === skirmish.units[index].roster_ref)!;
    expect(unit).toMatchObject({
      name: ["Hero", "Archer", "Bandit 1", "Bandit 2", "Bandit Leader"][index],
      stats: entry.stats, hp: entry.stats.hp, maxHp: entry.stats.hp, hasActed: false,
    });
    expect(unit.stats).not.toBe(entry.stats);
  }
});

test("selection toggles, switches allies and can be cleared", () => {
  const state = initialState();
  const selected = selectUnit(state, "hero");
  expect(selected.selectedUnitId).toBe("hero");
  expect(selectUnit(selected, "archer").selectedUnitId).toBe("archer");
  expect(selectUnit(selected, "hero")).toEqual(state);
  expect(deselect(selected)).toEqual(state);
  expect(selectUnit(selected, "bandit_leader")).toBe(selected);
  expect(selectUnit(selected, "missing")).toBe(selected);
});

test("waiting spends only the selected ally and prevents reselection", () => {
  const state = initialState();
  expect(waitUnit(state)).toBe(state);
  const waited = waitUnit(selectUnit(state, "hero"));
  expect(waited.selectedUnitId).toBeNull();
  expect(waited.units.filter(unit => unit.hasActed).map(unit => unit.id)).toEqual(["hero"]);
  expect(selectUnit(waited, "hero")).toBe(waited);
  expect(selectUnit(waited, "archer").selectedUnitId).toBe("archer");
});

test("each phase refreshes only the incoming side and a new ally phase advances the turn", () => {
  const state = initialState();
  const leader = state.units.find(unit => unit.id === "bandit_leader")!;
  leader.hasActed = true;
  const waited = waitUnit(selectUnit(state, "hero"));
  const enemy = endPhase(selectUnit(waited, "archer"));
  expect(enemy).toMatchObject({ phase: "enemy", turn: 1, selectedUnitId: null });
  expect(enemy.units.filter(unit => unit.hasActed).map(unit => unit.id)).toEqual(["hero"]);
  for (const unit of enemy.units) expect(selectUnit(enemy, unit.id)).toBe(enemy);
  expect(endPhase(enemy)).toEqual({ ...initialState(), turn: 2 });
});

test("each transition leaves its input unchanged", () => {
  const initial = initialState();
  const selected = selectUnit(initial, "hero");
  const waited = waitUnit(selected);
  const enemy = endPhase(waited);
  for (const state of [initial, selected, waited, enemy]) {
    const before = structuredClone(state);
    selectUnit(state, "archer");
    deselect(state);
    waitUnit(state);
    endPhase(state);
    expect(state).toEqual(before);
  }
});
