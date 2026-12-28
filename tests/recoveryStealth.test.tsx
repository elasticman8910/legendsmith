import { priorityAction } from "./priorityAction";
import { weaponsById } from "../src/translate/weapons";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { actionTap } from "../components/actionTap";
import { latestEvent } from "../components/latestEvent";
import { UnitDetails } from "../components/UnitDetails";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnit, attackUnitById, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit, reachableTiles } from "../src/engine/core/movement";
import { previewSkill, skillOptions, skillStatus, useItem, useSkill } from "../src/engine/core/skills";
import { silence } from "../src/engine/core/status";
import { doubleTargets, feedbackSince } from "../src/engine/scene/feedback";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById, skillsSchema } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = () => prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const skill = (id: string) => skillsById.get(id)!;
const round = (s: BattleState) => endPhase(endPhase(s));
const panel = (state: BattleState, id: string) =>
  renderToStaticMarkup(<UnitDetails unit={unit(state, id)} inspecting phase={state.phase} />);

test("the two new skills are self-only and have strict effect shapes", () => {
  const accepts = (s: unknown) => skillsSchema.safeParse({ schema_version: "1.8", skills: [s] }).success;
  for (const s of [skill("stealth"), skill("recovery")]) {
    expect(accepts(s)).toBe(true);
    expect(accepts({ ...s, range: 1 })).toBe(false);
    expect(accepts({ ...s, effect: { ...s.effect, amount: 1 } })).toBe(false);
  }
  for (const fraction of [0, -1, 1.1]) {
    expect(accepts({ ...skill("recovery"), effect: { type: "recovery", fraction } })).toBe(false);
  }
  expect(accepts({ ...skill("stealth"), effect: { type: "stealth", bonus: 0 } })).toBe(false);
});

function monkParty(id = "unit_monk", hp = 10) {
  const s = fieldLineup(base(), 4, ["unit_scout", id]);
  unit(s, id).hp = hp;
  return selectUnit(s, id);
}

function recovering(id = "unit_monk", hp = 10) {
  return useSkill(monkParty(id, hp), "recovery", id);
}

test.each([
  ["unit_monk", 120, [24, 12, 6, 3]],
  ["unit_monk", 90, [18, 9, 5, 2]],
  ["unit_monk_defense", 90, [18, 9, 5, 2]],
] as const)("%s at %i HP halves the share before rounding and heals only on own phase starts", (id, maxHp, amounts) => {
  let s = recovering(id);
  unit(s, id).maxHp = maxHp;
  expect(unit(s, id)).toMatchObject({ hp: 10, hasAttacked: true, cooldowns: { recovery: 0 } });
  expect(skillStatus(s, unit(s, id), skill("recovery"))).toBe("In Recovery");
  for (const healed of amounts) {
    const before = structuredClone(s);
    const enemy = endPhase(s);
    expect(unit(enemy, id).hp).toBe(unit(s, id).hp);
    const next = endPhase(enemy);
    expect(s).toEqual(before);
    expect(unit(next, id).hp).toBe(unit(s, id).hp + healed);
    expect(next.log.at(-1)).toEqual({ type: "recovered", turn: next.turn, unitId: id, healed });
    expect(feedbackSince(enemy, next)).toMatchObject([{ amount: healed }]);
    expect(skillOptions(next, id, "recovery")).toEqual([]);
    s = next;
  }
  for (let i = 0; i < 4; i++) s = round(s);
  expect(s.log.at(-1)).toMatchObject({ healed: 1 });
});

test("Recovery displays the uncapped heal but reports only HP restored", () => {
  const s = recovering("unit_monk", 89);
  expect(panel(s, "unit_monk")).toContain("In Recovery: heals 18 at the start of its next turn");
  expect(latestEvent(round(recovering()))).toBe("Monk recovers 18 HP");
  const next = round(s);
  expect(unit(next, "unit_monk").hp).toBe(90);
  expect(latestEvent(next)).toBe("Monk recovers 1 HP");
  expect(round(next).log).toEqual(next.log);
});

test("moving, waiting, damage and silence keep Recovery", () => {
  const moved = moveUnit(recovering(), 5, 8);
  expect(unit(moved, "unit_monk")).toMatchObject({ hasMoved: true, recovery: .2 });
  const waiting = waitUnit(recovering("unit_monk", 60));
  expect(unit(waiting, "unit_monk").hasActed).toBe(true);
  const enemy = endPhase(waiting);
  Object.assign(unit(enemy, "enemy_fighter"), { column: 5, row: 8 });
  const hit = attackUnitById(enemy, "enemy_fighter", "unit_monk");
  expect(unit(hit, "unit_monk").hp).toBe(47);
  const next = endPhase(silence(hit, "enemy_mage", "unit_monk"));
  expect(unit(next, "unit_monk")).toMatchObject({ silencePhases: 1, recovery: .1, hp: 65 });
});

test.each(["attack", "skill", "item", "fall"])("%s ends Recovery", action => {
  const s = selectUnit(round(recovering()), "unit_monk");
  if (action === "fall") Object.assign(s, { rules: { ...s.rules, defeat_rule: "fainted" } });
  const monk = unit(s, "unit_monk");
  Object.assign(unit(s, "enemy_fighter"), { column: 5, row: 8 });
  monk.skills = [...monk.skills, skill("second_wind")];
  s.bag = [{ id: "bandage", count: 1 }];
  if (action === "fall") monk.hp = 1;
  const after = action === "attack" ? attackUnit(s, "enemy_fighter")
    : action === "skill" ? useSkill(s, "second_wind", monk.id)
    : action === "item" ? useItem(s, "bandage", monk.id)
    : attackUnitById(endPhase(s), "enemy_fighter", monk.id);
  expect(unit(after, monk.id).recovery).toBeUndefined();
  expect(monk.recovery).toBe(.1);
  if (action === "fall") expect(unit(after, monk.id).defeated).toBe(true);
  else {
    const again = useSkill(selectUnit(round(after), monk.id), "recovery", monk.id);
    expect(unit(again, monk.id).recovery).toBe(.2);
  }
});

function hidden() {
  const s = selectUnit(base(), "scout");
  const before = structuredClone(s);
  const result = useSkill(s, "stealth", "scout");
  expect(s).toEqual(before);
  return result;
}

test("Stealth blocks opposing attack, single skill and follow while permitting friendly targeting and area hits", () => {
  const s = hidden();
  const scout = unit(s, "scout");
  expect(latestEvent(s)).toBe("Scout slips into stealth");
  expect(panel(s, scout.id)).toContain("In stealth until its next turn");
  expect(panel(s, scout.id)).toContain("It cannot be targeted. Area attacks still hit it.");
  const own = selectUnit(waitUnit(s), "mage");
  unit(own, "mage").skills = [skill("firestorm")];
  expect(previewAttack(own, "mage", scout.id)?.hit).toBe(unit(own, scout.id));
  const follow = { kind: "unit", unitId: scout.id } as const;
  expect(beginChannel(own, "mage", "firestorm", follow)).not.toBe(own);

  const enemy = endPhase(s);
  const mage = unit(enemy, "enemy_mage");
  Object.assign(mage, { column: 5, row: 7, skills: [...mage.skills, skill("aimed_shot"), skill("firestorm")] });
  expect(previewAttack(enemy, mage.id, scout.id)).toBeNull();
  expect(skillOptions(enemy, mage.id, "aimed_shot").some(o => o.aimed.id === scout.id)).toBe(false);
  expect(beginChannel(enemy, mage.id, "firestorm", follow)).toBe(enemy);
  const cast = castArea(enemy, mage.id, "flame_cross", scout);
  expect(unit(cast, scout.id)).toMatchObject({ hp: 37, stealth: { hidden: true } });
  expect(doubleTargets(enemy, unit(enemy, "enemy_scout"), [scout])).toEqual([]);
});

test("a hidden opponent on a channel centre allows ground targeting only", () => {
  const s = selectUnit(base(), "mage");
  const scout = unit(s, "enemy_scout");
  Object.assign(scout, { column: 6, row: 7, stealth: { hidden: true, bonus: .5 } });
  unit(s, "mage").skills = [skill("firestorm")];
  const tap = actionTap(s, { kind: "area", actionId: "firestorm", id: null, centre: null }, scout);
  expect(tap.focus).toMatchObject({ centre: scout, ask: undefined });
});

test("hidden units block movement but do not intercept", () => {
  const s = endPhase(hidden());
  Object.assign(unit(s, "enemy_mage"), { row: 9, column: 6 });
  Object.assign(unit(s, "mage"), { row: 0, column: 9 });
  unit(s, "enemy_mage").stats.move = 3;
  expect(previewAttack(s, "enemy_mage", "guard")?.hit.id).toBe("guard");
  const tiles = reachableTiles(s, "enemy_mage");
  expect(tiles).not.toContainEqual({ column: 5, row: 9 });
  unit(s, "guard").row = 7;
  expect(reachableTiles(s, "enemy_mage")).not.toContainEqual({ column: 4, row: 9 });
});

test.each([true, false])("on reveal, Stealth increases each ordinary hit and leaves movement available (second hit %s)", two => {
  const s = selectUnit(round(hidden()), "scout");
  const scout = unit(s, "scout");
  expect(scout.stealth?.hidden).toBe(false);
  expect(skillStatus(s, scout, skill("stealth"))).toBe("Ready next turn");
  const target = unit(s, two ? "enemy_fighter" : "enemy_scout");
  Object.assign(target, { column: 5, row: 8 });
  scout.stats.attack = 15;
  const preview = previewAttack(s, scout.id, target.id)!;
  expect(preview.damage).toBe(14);
  expect(preview.secondDamage).toBe(two ? 8 : undefined);
  const after = attackUnit(s, target.id);
  expect(unit(after, target.id).hp).toBe(target.hp - (two ? 22 : 14));
  expect(unit(after, scout.id).stealth?.bonus).toBe(0);
  expect(previewAttack(after, scout.id, target.id)).toBeNull();
  unit(after, scout.id).stats.move = 2;
  const tiles = reachableTiles(after, scout.id);
  expect(tiles).toContainEqual({ column: 5, row: 7 });
  expect(tiles).not.toContainEqual({ column: 5, row: 8 });
  expect(moveUnit(after, 5, 8)).toBe(after);
  expect(unit(moveUnit(after, 5, 7), scout.id).row).toBe(7);
});

test("a skill gets no bonus and an unused bonus expires at phase end", () => {
  const s = selectUnit(round(hidden()), "scout");
  const scout = unit(s, "scout");
  scout.skills = [...scout.skills, skill("guard_bash")];
  Object.assign(unit(s, "enemy_fighter"), { column: 5, row: 8 });
  expect(previewSkill(s, scout.skills[1].id, "enemy_fighter")?.damage).toBe(5);
  const next = endPhase(s);
  expect(unit(next, scout.id).stealth).toBeUndefined();
  const again = endPhase(next);
  expect(previewAttack(again, scout.id, "enemy_fighter")).toMatchObject({ damage: 10, secondDamage: 5 });
  expect(skillStatus(again, unit(again, scout.id), skill("stealth"))).toBe("Ready");
});

function enemyTurn(id: string) {
  const s = endPhase(base());
  s.units = s.units.filter(u => u.id === id || u.faction === "ally");
  return s;
}

test("with everyone hidden enemies approach the nearest and wait, even with a ready skill", () => {
  const s = enemyTurn("enemy_scout");
  for (const ally of s.units.filter(u => u.faction === "ally")) ally.stealth = { hidden: true, bonus: .5 };
  Object.assign(unit(s, "guard"), { column: 4, row: 3 });
  const result = priorityAction(s);
  expect(unit(result, "enemy_scout")).toMatchObject({ column: 4, row: 2, hasActed: true, hasAttacked: false });
  expect(result.log).toEqual([]);
});

test("an enemy Scout moves, hides and on its next phase crosses a Guard to hit the weaker target twice", () => {
  const s = enemyTurn("enemy_scout");
  const result = priorityAction(s);
  const scout = unit(result, "enemy_scout");
  expect(scout).toMatchObject({ hasActed: true, hasMoved: true, stealth: { hidden: true } });
  expect(result.log.at(-1)).toMatchObject({ type: "stealth", unitId: scout.id });
  const next = round(result);
  Object.assign(unit(next, "guard"), { column: scout.column, row: scout.row + 1 });
  Object.assign(unit(next, "fighter"), { column: scout.column, row: scout.row + 3, hp: 29 });
  unit(next, scout.id).stats.move = 2;
  const attack = priorityAction(next);
  expect(attack.log.at(-1)).toMatchObject({ type: "attack", targetId: "fighter", damage: 15, secondDamage: 8 });
  expect(unit(attack, scout.id)).toMatchObject({ column: scout.column, row: scout.row + 2 });
});

test("Scout attacks when possible and cannot hide on cooldown", () => {
  const s = enemyTurn("enemy_scout");
  unit(s, "enemy_scout").cooldowns.stealth = 0;
  expect(nextEnemyAction(s).log).toEqual([]);
  unit(s, "enemy_scout").cooldowns = {};
  unit(s, "fighter").row = 4;
  expect(nextEnemyAction(s).log[0].type).toBe("attack");
});

test("enemy Monk recovers after approaching only at half HP or less, then attacks when possible", () => {
  const s = enemyTurn("enemy_monk");
  const monk = unit(s, "enemy_monk");
  monk.hp = 46;
  expect(priorityAction(s).log).toEqual([]);
  monk.hp = 45;
  const entered = priorityAction(s);
  expect(unit(entered, monk.id)).toMatchObject({ hasMoved: true, hasActed: true, recovery: .2 });
  const next = round(entered);
  expect(unit(next, monk.id).hp).toBe(63);
  unit(next, monk.id).hp = 40;
  Object.assign(unit(next, "fighter"), { column: unit(next, monk.id).column, row: unit(next, monk.id).row + 2 });
  const attack = priorityAction(next);
  expect(attack.log.at(-1)).toMatchObject({ type: "attack", targetId: "fighter" });
  expect(unit(attack, monk.id).recovery).toBeUndefined();
});

test("a visible opponent is chosen even when a hidden one is an easier kill", () => {
  const s = enemyTurn("enemy_scout");
  Object.assign(unit(s, "fighter"), { column: 4, row: 1, hp: 1, stealth: { hidden: true, bonus: .5 } });
  Object.assign(unit(s, "guard"), { column: 6, row: 1 });
  const result = nextEnemyAction(s);
  expect(result.log[0]).toMatchObject({ type: "attack", targetId: "guard" });
  expect(unit(result, "fighter").hp).toBe(1);
});

test("either side can lose a stance to a fall before revival", () => {
  const s = endPhase(recovering("unit_monk", 1));
  Object.assign(unit(s, "enemy_fighter"), { column: 5, row: 8 });
  const downed = attackUnitById({ ...s, rules: { ...s.rules, defeat_rule: "downed" } }, "enemy_fighter", "unit_monk");
  expect(unit(downed, "unit_monk").downed).toBe(true);
  expect(unit(downed, "unit_monk").recovery).toBeUndefined();
  const enemy = unit(s, "enemy_scout");
  Object.assign(enemy, { column: 4, row: 7, hp: 1, stealth: { hidden: true, bonus: .5 } });
  const own = endPhase(s);
  Object.assign(own, { rules: { ...own.rules, defeat_rule: "fainted" } });
  unit(own, "scout").weapon = weaponsById.get("staff");
  unit(own, "scout").skills = [skill("flame_cross")];
  const cast = castArea(selectUnit(own, "scout"), "scout", "flame_cross", enemy);
  expect(unit(cast, enemy.id).defeated).toBe(true);
  expect(unit(cast, enemy.id).stealth).toBeUndefined();
});
