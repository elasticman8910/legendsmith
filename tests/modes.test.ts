import { expect, test } from "vitest";
import { applyMode } from "../src/translate/mode";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { fieldLineup } from "../src/translate/standaloneParty";
import { selectUnit, type BattleState } from "../src/engine/core/battleState";
import { damagedUnit, attackUnit } from "../src/engine/core/combat";
import { castArea, previewArea } from "../src/engine/core/area";
import { finishBattle, resolveBattle, tickDowned } from "../src/engine/core/resolution";
import { devotion, resolveVigils, revive } from "../src/engine/core/paladin";
import { goals } from "../components/battleGoals";
import { latestEvent } from "../components/latestEvent";
import { at, get } from "./lightningSetup";
import { riding } from "./outriderSetup";

function easy() {
  return applyMode(prepareBattle("the-proving-ground")!.initialState!, "easy");
}

function summary(state: BattleState) {
  const result = summarizeBattle(state);
  if (!result.ok) throw Error(result.error);
  return result.summary;
}

test("Easy has unlimited falls and revivals, but enemy counts still expire", () => {
  let state = easy();
  for (let i = 0; i < 6; i++) {
    state.units[0] = damagedUnit(state, state.units[0], 0);
    state = tickDowned({ ...state, phase: "ally" });
    expect(state.units[0]).toMatchObject({ downed: true, defeated: false });
    expect(state.units[0].downCount).toBeUndefined();
    state.units[0] = revive(state.units[0], 10);
    expect(state.units[0].downCount).toBeUndefined();
  }
  const enemy = state.units.find(u => u.faction === "enemy")!;
  Object.assign(enemy, damagedUnit(state, enemy, 0));
  expect(enemy.downCount).toBe(2);
  state = tickDowned(tickDowned({ ...state, phase: "enemy" }));
  expect(get(state, enemy.id).defeated).toBe(true);
  expect(summary(finishBattle(state, "victory")).unit_fates[enemy.id]).toBe("dead");
});

test("Easy vigil breaks ties in neighbour order and restores no count", () => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const state = applyMode(fieldLineup(base, 4, ["unit_fighter","unit_guard","unit_scout","unit_class_mage"],
    20, {unit_guard:["defense","resistance"]}, ["unit_guard:paladin"]), "easy");
  state.phase = "ally";
  const guard = get(state, "guard");
  Object.assign(guard, at(4));
  Object.assign(get(state,"fighter"),at(4,4), {hp:0, downed:true});
  Object.assign(get(state,"scout"),at(3), {hp:0, downed:true});
  const watched = devotion(state, guard);
  expect(get(watched,"guard").vigil).toBe("fighter");
  const revived = get(resolveVigils(watched),"fighter");
  expect(revived.hp).toBeGreaterThan(0);
  expect(revived.downCount).toBeUndefined();
});

test("Easy defeat leaves every ally on the field and alive, even with eight falls", () => {
  const state = applyMode(prepareBattle("hold-the-pass", "standalone", 8)!.initialState!, "easy");
  const allies = state.units.filter(u => u.faction === "ally");
  for (const unit of allies) Object.assign(unit, damagedUnit(state, unit, 0));
  const result = resolveBattle(state);
  expect(result.outcome).toBe("defeat");
  const report = summary(result);
  expect(allies.map(u => report.unit_fates[u.id])).toEqual(Array(8).fill("down"));
  expect(report.key_events).toHaveLength(6);
  expect(report.key_events.every(e => e.tag === "unit_downed")).toBe(true);
});

test("Easy Flame Cross and a lance charge both record a count-free fall", () => {
  const area = applyMode(prepareBattle("the-burning-ford")!.initialState!, "easy");
  area.selectedUnitId = "mage";
  Object.assign(get(area,"mage"),at(4,8));
  Object.assign(get(area,"hero"),at(4,4),{hp:1});
  const blast = castArea(area,"mage","flame_cross",at(4,4));
  expect(blast.log[0]).toMatchObject({type:"cast", hits:expect.arrayContaining([
    expect.objectContaining({targetId:"hero",downed:true}),
  ])});
  const { state } = riding("lance");
  Object.assign(get(state,"mage"),at(6),{hp:1});
  const charge = previewArea(applyMode(state,"easy"), "scout","charge",at(5))!;
  expect(charge.result.log[0]).toMatchObject({type:"cast", hits:expect.arrayContaining([
    expect.objectContaining({targetId:"mage",downed:true}),
  ])});
  expect(latestEvent(charge.result)).toContain("goes down");
});

test("a second hit drops an ally, with a final event only if still down", () => {
  const state = easy();
  const fighter = get(state, "fighter");
  Object.assign(fighter, { column: get(state, "scout").column, row: 8, hp: 11 });
  const hit = attackUnit(selectUnit(state,"scout"),"fighter");
  expect(hit.log[0]).toMatchObject({ type:"attack", secondDamage:5, downed:true });
  expect(latestEvent(hit)).toContain("goes down");
  const report = summary(finishBattle(hit,"victory"));
  expect(report.unit_fates.fighter).toBe("down");
  expect(report.key_events).toContainEqual({ tag:"unit_downed", unit_id:"fighter", detail:"went down to Scout on turn 1" });
  const raised = { ...hit, units:hit.units.map(u => u.id === "fighter" ? revive(u, 20) : u) };
  const won = summary(finishBattle(raised,"victory"));
  expect(won.unit_fates.fighter).toBe("standing");
  expect(won.key_events.some(e => e.tag === "unit_downed")).toBe(false);
});

test.each(["easy","standard"] as const)("the Villager going down immediately loses in %s", mode => {
  const state = applyMode(prepareBattle("protect-the-villager")!.initialState!, mode);
  const villager = get(state, "villager");
  Object.assign(villager, damagedUnit(state, villager, 0));
  expect(villager.downed).toBe(true);
  expect(goals(state,"lose")).toContain("the Villager goes down");
  const lost = resolveBattle(state);
  expect(lost.outcome).toBe("defeat");
  expect(summary(lost).key_events[0]).toMatchObject({tag:"objective_failed",unit_id:"villager"});
});
