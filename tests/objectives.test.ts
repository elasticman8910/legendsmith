import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { summarizeBattle } from "../src/translate/battleSummary";
import { loadRegistries } from "../src/translate/registries";
import { createBattleState, endPhase, selectUnit } from "../src/engine/core/battleState";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { resolveBattle } from "../src/engine/core/resolution";

const eliminate = { type: "defeat_all" };
const survive = { type: "survive_turns", turns: 3 };

function validate(win: unknown, lose: unknown = skirmish.objectives.lose[0]) {
  return validateBattleConfig({ ...skirmish, objectives: { win: [win], lose: [lose] } });
}

function setup(win: unknown, lose?: unknown) {
  const result = validate(win, lose);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  return createBattleState(result.config, placement.positions, loadRegistries().roster);
}

test("inbound config 1.2 rejects 1.0 and the roster and weapon versions are current", () => {
  expect(validateBattleConfig({ ...skirmish, schema_version: "1.0" }).ok).toBe(false);
  expect(validateBattleConfig(skirmish).ok).toBe(true);
  const { roster, skills, weapons, ...others } = loadRegistries();
  expect(skills.schema_version).toBe("1.8");
  expect(roster.schema_version).toBe("1.15");
  expect(weapons.schema_version).toBe("1.5");
  for (const registry of Object.values(others)) expect(registry.schema_version).toBe("1.0");
});

test.each(["defeat_target", "unit_dies"])("%s requires only a target", type => {
  const goal = { type, target_id: "hero" };
  expect(validate(goal, goal).ok).toBe(true);
  expect(validate({ type }).ok).toBe(false);
  expect(validate({ ...goal, turns: 3 }).ok).toBe(false);
});

test("defeat_all accepts only its type on either side", () => {
  expect(validate(eliminate, eliminate).ok).toBe(true);
  expect(validate({}).ok).toBe(false);
  expect(validate({ ...eliminate, target_id: "hero" }).ok).toBe(false);
  expect(validate(eliminate, { ...eliminate, turns: 1 }).ok).toBe(false);
});

test("survival requires positive whole turns, no target and the win list", () => {
  expect(validate(survive).ok).toBe(true);
  expect(validate(eliminate, survive).ok).toBe(false);
  expect(validate({ ...survive, target_id: "hero" }).ok).toBe(false);
  for (const turns of [0, -1, 1.5, undefined, "3"]) {
    expect(validate({ ...survive, turns }).ok).toBe(false);
  }
});

test.each([3, 8])("defeat_all waits for the last enemy to die or flee from %i HP", hp => {
  const state = setup(eliminate);
  const leader = state.units.find(unit => unit.id === "bandit_leader")!;
  leader.hp = hp;
  leader.row = 8;
  for (const unit of state.units) {
    if (unit.faction === "enemy" && unit !== leader) unit.defeated = true;
  }
  // Isolate lethal damage from the separate flight case.
  if (hp === 3) state.exit_triggers = [];
  expect(resolveBattle(state).outcome).toBeNull();
  const result = attackUnit(selectUnit(state, "archer"), leader.id);
  const final = result.units.find(unit => unit.id === leader.id)!;
  expect(final.fled).toBe(hp > 3);
  expect(final.defeated).toBe(hp === 3);
  expect(result.outcome).toBe("victory");
});

test("defeat_all loss retains both kills and has no failed target", () => {
  let state = setup(eliminate, eliminate);
  for (let turn = 1; turn <= 9; turn++) {
    state = endPhase(state);
    for (let i = 0; i < 6; i++) state = nextEnemyAction(state);
    if (turn < 9) expect(state.outcome).toBeNull();
    state = endPhase(state);
  }
  expect(state.outcome).toBe("defeat");
  const result = summarizeBattle(state);
  if (!result.ok) throw new Error(result.error);
  expect(result.summary.key_events.map(event => event.tag)).toEqual(["unit_killed", "unit_killed"]);
});

function thirdEnemyPhase() {
  let state = setup(survive);
  for (let i = 0; i < 5; i++) {
    state = endPhase(state);
    expect(state.outcome).toBeNull();
  }
  expect(state).toMatchObject({ turn: 3, phase: "enemy" });
  return state;
}

test("survival wins only at the end of enemy turn 3 and preserves its number", () => {
  let state = thirdEnemyPhase();
  for (let i = 0; i < 3; i++) {
    state = nextEnemyAction(state);
    expect(state.outcome).toBeNull();
  }
  const before = structuredClone(state);
  const result = endPhase(state);
  expect(state).toEqual(before);
  expect(result).toMatchObject({ turn: 3, outcome: "victory" });
  expect(result.log.at(-1)).toEqual({ type: "outcome", outcome: "victory", turn: 3 });
  expect(endPhase(result)).toBe(result);
  expect(summarizeBattle(result)).toMatchObject({
    ok: true, summary: { turns: 3, schema_version: "1.0", outcome: "victory" },
  });
  expect(endPhase({ ...state, turn: 4 })).toMatchObject({ turn: 4, outcome: "victory" });
});

test("death during the final enemy phase takes priority over survival", () => {
  const state = thirdEnemyPhase();
  Object.assign(state.units.find(unit => unit.id === "hero")!, { hp: 1, row: 1, column: 3 });
  const lost = nextEnemyAction(state);
  expect(lost.outcome).toBe("defeat");
  expect(endPhase(lost)).toBe(lost);
});
