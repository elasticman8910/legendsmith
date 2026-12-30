import { expect, test } from "vitest";
import { skirmish } from "./fixtures/legacy";
import { createBattleState, endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { moveUnit } from "../src/engine/core/movement";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { GRID, placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { battleSummarySchema, summarizeBattle } from "../src/translate/battleSummary";
import { loadRegistries } from "../src/translate/registries";

function setup(rules?: Partial<BattleState["rules"]>) {
  const result = validateBattleConfig(skirmish);
  if (!result.ok) throw new Error(result.errors.join(", "));
  const placement = placeUnits(result.config, GRID.columns, GRID.rows);
  if (!placement.ok) throw new Error(placement.error);
  return createBattleState(result.config, placement.positions, loadRegistries().roster, rules);
}

function enemyPhase(state: BattleState) {
  let current = endPhase(state);
  for (let i = 0; i < 2 * state.units.length; i++) {
    const next = nextEnemyAction(current);
    if (next === current) break;
    current = next;
  }
  return endPhase(current);
}

function checked(state: BattleState) {
  const before = structuredClone(state);
  const result = summarizeBattle(state);
  if (!result.ok) throw new Error(result.error);
  expect(state).toEqual(before);
  expect(summarizeBattle(state)).toEqual(result);
  const { summary } = result;
  expect(battleSummarySchema.parse(summary)).toEqual(summary);
  expect(Object.keys(summary.unit_fates).sort()).toEqual(state.units.map(unit => unit.id).sort());
  expect(JSON.stringify(summary)).not.toMatch(/"(column|row|damage|log|targetHpAfter)"/);
  return summary;
}

test("rejects unfinished battles", () => {
  expect(summarizeBattle(setup())).toEqual({ ok: false, error: expect.any(String) });
});

test("the skirmish ends with the Leader fleeing at 4 of 28 HP", () => {
  let state = setup({ line_of_sight: false });
  // Separate the allies so both can reach the Leader and survive through turn seven.
  state = moveUnit(selectUnit(state, "hero"), 4, 7);
  state = moveUnit(selectUnit(state, "archer"), 9, 9);
  for (let i = 0; i < 4; i++) state = enemyPhase(state);
  for (let turn = 5; turn <= 7; turn++) {
    state = selectUnit(state, "hero");
    if (turn === 5) state = moveUnit(state, 8, 7);
    state = waitUnit(attackUnit(state, "bandit_leader"));
    state = attackUnit(selectUnit(state, "archer"), "bandit_leader");
    if (turn < 7) state = enemyPhase(state);
  }
  expect(checked(state)).toEqual({
    units: state.units.map(u => ({ id: u.id, name: u.name, faction: u.faction, class: expect.any(String),
      fate: u.fled ? "fled" : "standing" })),
    schema_version: "1.4", items_used: [], items_left: [], outcome: "victory", turns: 7,
    key_events: [
      { tag: "near_death", unit_id: "archer", detail: "survived at 10% HP, turn 6" },
      { tag: "fled", unit_id: "bandit_leader", detail: "escaped at 14% HP" },
    ],
    unit_fates: { hero: "standing", archer: "standing", grunt_1: "standing", grunt_2: "standing", bandit_leader: "fled" },
  });
});

test("the failed objective precedes ally deaths in the idle skirmish", () => {
  let state = setup();
  for (let i = 0; i < 9; i++) state = enemyPhase(state);
  const summary = checked(state);
  expect(summary.outcome).toBe("defeat");
  expect(summary.unit_fates.hero).toBe("dead");
  expect(summary.key_events).toEqual([
    { tag: "objective_failed", unit_id: "hero", detail: "Hero was defeated by Bandit Leader on turn 9" },
    { tag: "unit_killed", unit_id: "archer", detail: "defeated by Bandit 1 on turn 6" },
  ]);
});

function hit(targetId: string, targetHpAfter: number, turn: number) {
  return {
    type: "attack" as const, attackerId: "grunt_1", targetId, turn,
    targetHpAfter, defeated: targetHpAfter === 0, damage: 1,
  };
}

test("the critical boundary is inclusive and the lowest surviving HP sets the detail", () => {
  const state = setup();
  state.outcome = "victory";
  state.turn = 7;
  state.units.find(unit => unit.id === "archer")!.hp = 5;
  state.units.find(unit => unit.id === "hero")!.hp = 8;
  state.log = [hit("archer", 5, 2), hit("hero", 8, 2)];
  const summary = checked(state);
  expect(summary.unit_fates.archer).toBe("standing");
  expect(summary.unit_fates.hero).toBe("standing");
  expect(summary.key_events).toEqual([{ tag: "near_death", unit_id: "archer", detail: "survived at 25% HP, turn 2" }]);
  state.units.find(unit => unit.id === "archer")!.hp = 2;
  state.log.push(hit("archer", 2, 6));
  expect(checked(state).key_events).toEqual([
    { tag: "near_death", unit_id: "archer", detail: "survived at 10% HP, turn 6" },
  ]);
});

test("ranks mixed events by drama, turn and log order before keeping six", () => {
  const state = setup();
  state.outcome = "defeat";
  state.turn = 8;
  const hero = state.units.find(unit => unit.id === "hero")!;
  const leader = state.units.find(unit => unit.id === "bandit_leader")!;
  state.units.push({ ...hero, id: "medic", defeated: true, hp: 0 });
  state.units.push({ ...hero, id: "guard", hp: 3 }, { ...hero, id: "scout", hp: 4 });
  for (const unit of state.units) {
    if (["hero", "grunt_1", "grunt_2"].includes(unit.id)) {
      unit.defeated = true;
      unit.hp = 0;
    }
  }
  leader.fled = true;
  leader.hp = 4;
  state.units.find(unit => unit.id === "archer")!.hp = 2;
  state.objectives.lose = [{ type: "unit_dies", target_id: "hero" }];
  state.log = [
    hit("medic", 0, 1), hit("hero", 5, 1), hit("bandit_leader", 4, 2),
    { type: "fled", unitId: leader.id, hpAfter: 4, turn: 2 },
    hit("scout", 4, 3), hit("guard", 3, 3), hit("archer", 2, 4),
    hit("grunt_2", 0, 5), hit("grunt_1", 0, 6), hit("hero", 0, 8),
  ];
  const summary = checked(state);
  expect(summary.key_events.map(event => [event.tag, event.unit_id])).toEqual([
    ["objective_failed", "hero"], ["unit_killed", "medic"], ["near_death", "scout"],
    ["near_death", "guard"], ["near_death", "archer"], ["fled", "bandit_leader"],
  ]);
  state.log = state.log.filter(event => event.type !== "attack" || event.targetId !== "archer");
  expect(checked(state).key_events.at(-1)).toMatchObject({ tag: "unit_killed", unit_id: "grunt_2" });
});

test("schema rejects unknown tags, extra telemetry and oversized event lists", () => {
  const state = setup();
  state.outcome = "victory";
  const summary = checked(state);
  const event = { tag: "near_death", unit_id: "hero", detail: "survived at 7% HP, turn 1" };
  for (const key_events of [[{ ...event, tag: "unknown" }], [{ ...event, row: 1 }], Array(7).fill(event)]) {
    expect(battleSummarySchema.safeParse({ ...summary, key_events }).success).toBe(false);
  }
});
