import { expect, test } from "vitest";
import { castArea } from "../src/engine/core/area";
import { prepareBattle } from "../src/translate/prepareBattle";
import conditions from "../data/conditions.json";
import { healHp, tickBleed } from "../src/engine/core/bleed";
import { devotion, resolveVigils, revive } from "../src/engine/core/paladin";
import { finishBattle } from "../src/engine/core/resolution";
import { useItem, useSkill } from "../src/engine/core/skills";
import { applyMode } from "../src/translate/mode";
import { skillsById } from "../src/translate/skillRegistry";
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
      ...(u.id === "archer" && { condition: "wounded" }),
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

function rows(state: BattleState) {
  const result = summarizeBattle(state);
  if (!result.ok) throw Error(result.error);
  if (result.summary.schema_version !== "1.4") throw Error("Expected a roster");
  return result.summary.units;
}

test.each([-1, 0, 1])("condition uses the final maximum and unrounded HP share (boundary offset %i HP)", delta => {
  const state = setup();
  const archer = state.units.find(u => u.id === "archer")!;
  archer.maxHp = 1000;
  archer.hp = archer.maxHp * conditions.wounded + delta;
  const row = rows(finishBattle(state, "victory")).find(u => u.id === "archer")!;
  if (delta <= 0) expect(row.condition).toBe("wounded");
  else expect(row).not.toHaveProperty("condition");
});

test("healing above the threshold clears a wound from low HP alone", () => {
  const state = setup();
  state.bag = [{ id: "bandage", count: 1 }];
  const archer = state.units.find(u => u.id === "archer")!;
  archer.hp = 1;
  state.log = [hit("archer", 1, 1)];
  const healed = useItem(selectUnit(state, "archer"), "bandage", "archer");
  expect(healed.log.at(-1)).toMatchObject({ type: "item", hpAfter: 4 });
  expect(rows(finishBattle(healed, "victory")).find(u => u.id === "archer")).not.toHaveProperty("condition");
});

test.each(["smelling_salts", "field_dressing", "devotion"])(
  "a fall from Bleed followed by %s and a full heal still leaves a wound", method => {
    const state = applyMode(setup(), "standard");
    state.phase = "ally";
    const hero = state.units.find(u => u.id === "hero")!;
    const archer = state.units.find(u => u.id === "archer")!;
    Object.assign(hero, { column: 4, row: 8, hp: 1, bleed: 1 });
    Object.assign(archer, { column: 4, row: 9 });
    if (method === "devotion") archer.skills.push(skillsById.get(method)!);
    if (method === "smelling_salts") state.bag = [{ id: method, count: 1 }];
    const fallen = selectUnit(tickBleed(state), archer.id);
    expect(fallen.units.find(u => u.id === hero.id)?.downed).toBe(true);
    const raised = method === "devotion" ? resolveVigils(devotion(fallen, archer))
      : method === "field_dressing" ? useSkill(fallen, method, hero.id) : useItem(fallen, method, hero.id);
    expect(raised.log.at(-1)).toMatchObject({
      type: method === "smelling_salts" ? "item" : "revive", targetId: hero.id,
    });
    raised.units = raised.units.map(u => u.id === hero.id ? healHp(u, u.maxHp) : u);
    expect(rows(finishBattle(raised, "victory")).find(u => u.id === hero.id))
      .toMatchObject({ fate: "standing", condition: "wounded" });
  },
);

test.each(["easy", "standard"] as const)("a logged fall and final standing suffice in %s", mode => {
  const state = applyMode(setup(), mode);
  const hero = state.units.find(u => u.id === "hero")!;
  Object.assign(state.units.find(u => u.id === "archer")!, { column: hero.column, row: hero.row - 1, hp: 1 });
  const struck = attackUnit(selectUnit(state, "hero"), "archer");
  expect(struck.units.find(u => u.id === "archer")?.downed).toBe(true);
  struck.units = struck.units.map(u => u.id === "archer" ? revive(u, u.maxHp) : u);
  expect(rows(finishBattle(struck, "victory")).find(u => u.id === "archer")?.condition).toBe("wounded");
});

test.each([
  ["easy", "defeat"], ["easy", "victory"], ["standard", "victory"],
] as const)("living party members in %s on %s", (mode, outcome) => {
  const state = applyMode(setup(), mode);
  Object.assign(state.units.find(u => u.id === "hero")!, { hp: 0, downed: true });
  state.units.find(u => u.id === "archer")!.hp = 1;
  const units = rows(finishBattle(state, outcome));
  expect(units.find(u => u.id === "hero")).toMatchObject({ fate: "down", condition: "downed" });
  expect(units.find(u => u.id === "archer")).toMatchObject({ fate: "standing", condition: "wounded" });
});

test("death and flight take precedence over wounds, even after revival", () => {
  const state = setup();
  Object.assign(state.units.find(u => u.id === "hero")!, { hp: 0, defeated: true });
  Object.assign(state.units.find(u => u.id === "archer")!, { hp: 1, fled: true });
  state.log = ["hero", "archer"].map(targetId => ({
    type: "revive", turn: 1, targetId, unitId: "hero", skill: "Field Dressing", hpAfter: 5,
  }));
  const units = rows(finishBattle(state, "defeat"));
  expect(units.find(u => u.id === "hero")?.fate).toBe("dead");
  expect(units.find(u => u.id === "archer")?.fate).toBe("fled");
  for (const row of units) expect(row).not.toHaveProperty("condition");
});

test.each(["hurt", "down", "revived"])("only party members get a condition when %s", status => {
  const state = setup();
  const base = state.units.find(u => u.id === "archer")!;
  state.units.push(
    { ...base, id: "guest", guest: true },
    { ...base, id: "wolf", companion: { kind: "wolf", ownerId: "hero" } },
    { ...base, id: "horse", companion: { kind: "horse", ownerId: "hero", mountOnly: true } },
    { ...base, id: "summon", creature: { ownerId: "hero", leash: 3 } },
  );
  for (const u of state.units) {
    if (status === "revived") state.log.push({ type: "revive", turn: 1, targetId: u.id, unitId: "hero",
      skill: "Field Dressing", hpAfter: 5 });
    else Object.assign(u, { hp: status === "down" ? 0 : 1, downed: status === "down" });
  }
  state.outcome = "victory";
  expect(rows(state).filter(row => "condition" in row).map(row => row.id).sort()).toEqual(["archer", "hero"]);
});

test("stored 1.4 rows may omit condition and reject unknown conditions", () => {
  const stored = {
    schema_version: "1.4", outcome: "victory", turns: 1, key_events: [], unit_fates: { hero: "standing" },
    items_used: [], items_left: [],
    units: [{ id: "hero", name: "You", faction: "ally", class: "Fighter", fate: "standing" }],
  };
  expect(battleSummarySchema.parse(stored)).toEqual(stored);
  for (const condition of ["unhurt", "down", "dead", null]) {
    expect(battleSummarySchema.safeParse({ ...stored, units: [{ ...stored.units[0], condition }] }).success).toBe(false);
  }
});

test("a cast hit records a fall even when the revived unit has no final down event", () => {
  const state = applyMode(prepareBattle("the-burning-ford")!.initialState!, "easy");
  state.selectedUnitId = "mage";
  Object.assign(state.units.find(u => u.id === "mage")!, { column: 4, row: 8 });
  const target = { column: 4, row: 4 };
  Object.assign(state.units.find(u => u.id === "hero")!, target, { hp: 1 });
  const blast = castArea(state, "mage", "flame_cross", target);
  expect(blast.units.find(u => u.id === "hero")?.downed).toBe(true);
  blast.units = blast.units.map(u => u.id === "hero" ? revive(u, u.maxHp) : u);
  const won = finishBattle(blast, "victory");
  expect(checked(won).key_events.some(event => event.tag === "unit_downed")).toBe(false);
  expect(rows(won).find(u => u.id === "hero")?.condition).toBe("wounded");
});
