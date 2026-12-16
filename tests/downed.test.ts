import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { endPhase, selectUnit, waitUnitById, onBoard, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { previewAttack, attackUnit, attackOptions } from "../src/engine/core/combat";
import { useSkill, skillOptions } from "../src/engine/core/skills";
import { reachableTiles } from "../src/engine/core/movement";
import { latestEvent } from "../components/latestEvent";
import { goals } from "../components/battleGoals";
import { keyDeath } from "../components/BattleSkills";

function setup() {
  return prepareBattle("the-rearguard")!.initialState!;
}

function unit(s: BattleState, id: string) {
  return s.units.find(u => u.id === id)!;
}

function down(s: BattleState, id: string, count = 2) {
  Object.assign(unit(s, id), { hp: 0, downed: true, downCount: count });
}

function hitHero(s: BattleState) {
  unit(s, "hero").hp = 5;
  return useSkill(selectUnit(s, "knight"), "shield_bash", "hero");
}

test("enemy turn 4 fall costs one immediately, then only ally phases tick to death on turn 6", () => {
  const start = setup();
  expect(start.units.every(u => u.downCount === 3 && !u.downed)).toBe(true);
  start.turn = 4;
  unit(start, "hero").hp = 1;
  Object.assign(unit(start, "grunt_1"), { column: 3, row: 8 });
  const fallen = nextEnemyAction(endPhase(start));
  expect(goals(fallen, "lose")).toBe("Hero dies");
  expect(latestEvent(fallen)).toContain("struck down Hero (down count 2 of 3)");
  const before = structuredClone(fallen);
  const fifth = endPhase(fallen);
  expect(unit(fifth, "hero")).toMatchObject({ downed: true, downCount: 2 });
  const enemy = endPhase(fifth);
  expect(unit(enemy, "hero").downCount).toBe(1);
  const sixth = endPhase(enemy);
  expect(unit(sixth, "hero").downCount).toBe(1);
  expect(sixth.outcome).toBeNull();
  const s = endPhase(sixth);
  expect(fallen).toEqual(before);
  expect(s).toMatchObject({ outcome: "defeat", turn: 6 });
  expect(unit(s, "hero").downCount).toBe(0);
  expect(onBoard(unit(s, "hero"))).toBe(false);
  expect(latestEvent(s)).toBe("Hero died");
  expect(keyDeath(s)?.id).toBe("hero");
  expect(summarizeBattle(s)).toMatchObject({ ok: true, summary: {
    key_events: [{ tag: "objective_failed", unit_id: "hero" }], unit_fates: { hero: "dead" },
  } });
});

test.each(["fainted", "death"] as const)("%s resolves unit_dies immediately, only Death triggers game over", rule => {
  const start = setup();
  const s = hitHero({ ...start, rules: { ...start.rules, defeat_rule: rule } });
  expect(s.outcome).toBe("defeat");
  expect(unit(s, "hero")).toMatchObject({ defeated: true, downed: false });
  expect(keyDeath(s)?.id).toBe(rule === "death" ? "hero" : undefined);
  expect(s.log.filter(e => e.type === "died")).toHaveLength(rule === "death" ? 1 : 0);
  expect(summarizeBattle(s)).toMatchObject({ ok: true, summary: {
    key_events: [{ tag: "objective_failed", unit_id: "hero" }],
  } });
  const noLoseGoal = { ...start, objectives: { ...start.objectives, lose: [] } };
  expect(hitHero({ ...noLoseGoal, rules: s.rules }).outcome).toBeNull();
});

test("a down counts for defeat_target, but unit_dies waits for death", () => {
  for (const type of ["defeat_target", "unit_dies"] as const) {
    const s = setup();
    s.objectives = { ...s.objectives, win: [{ type, target_id: "grunt_1" }] };
    Object.assign(unit(s, "grunt_1"), { column: 3, row: 8, hp: 1 });
    const hit = attackUnit(selectUnit(s, "hero"), "grunt_1");
    if (type === "defeat_target") expect(hit.outcome).toBe("victory");
    else {
      expect(hit.outcome).toBeNull();
      expect(unit(hit, "grunt_1")).toMatchObject({ downed: true, downCount: 2 });
      const enemy = endPhase(hit);
      expect(unit(enemy, "grunt_1").downCount).toBe(2);
      const next = endPhase(enemy);
      expect(unit(next, "grunt_1").downCount).toBe(1);
      expect(endPhase(next).outcome).toBeNull();
      expect(endPhase(endPhase(next)).outcome).toBe("victory");
    }
  }
});

test("all enemies down die at once and victory saves allies still down", () => {
  const s = setup();
  down(s, "archer", 1);
  for (const enemy of s.units.slice(4)) down(s, enemy.id);
  Object.assign(unit(s, "grunt_1"), { column: 3, row: 8, hp: 6 });
  const before = structuredClone(s);
  const won = attackUnit(selectUnit(s, "hero"), "grunt_1");
  expect(s).toEqual(before);
  expect(won.outcome).toBe("victory");
  expect(won.units.slice(3).every(u => u.defeated && !onBoard(u))).toBe(true);
  expect(won.log.filter(e => e.type === "died")).toHaveLength(6);
  expect(summarizeBattle(won)).toMatchObject({ ok: true, summary: {
    schema_version: "1.2", items_left: won.bag, items_used: [], unit_fates: { hero: "standing", knight: "standing", archer: "saved", grunt_1: "dead" },
  } });
});

test("all allies down die immediately even with counts left", () => {
  const s = setup();
  down(s, "knight");
  down(s, "archer");
  unit(s, "hero").hp = 1;
  Object.assign(unit(s, "grunt_1"), { column: 3, row: 8 });
  const lost = nextEnemyAction(endPhase(s));
  expect(lost.outcome).toBe("defeat");
  expect(lost.units.slice(0, 3).every(u => u.defeated && !u.downed)).toBe(true);
  expect(lost.log.filter(e => e.type === "died")).toHaveLength(3);
});

test("downed units cannot act, receive attacks or healing, stop shots or share a tile", () => {
  const s = setup();
  down(s, "knight");
  down(s, "grunt_1");
  Object.assign(unit(s, "grunt_1"), { column: 3, row: 8 });
  Object.assign(unit(s, "grunt_2"), { column: 2, row: 9 });
  const heal = unit(s, "hero").skills.find(skill => skill.id === "second_wind")!;
  heal.range = 2;
  expect(skillOptions(s, "hero", heal.id)).toEqual([]);
  expect(selectUnit(s, "knight")).toBe(s);
  expect(waitUnitById(s, "knight")).toBe(s);
  expect(attackOptions(s, "knight")).toEqual([]);
  expect(skillOptions(s, "knight", "shield_bash")).toEqual([]);
  expect(reachableTiles(s, "knight")).toEqual([]);
  expect(previewAttack(s, "hero", "grunt_1")).toBeNull();
  expect(previewAttack(s, "archer", "knight")).toBeNull();
  expect(previewAttack(s, "archer", "hero")?.hit.id).toBe("hero");
  const moves = reachableTiles(s, "hero");
  expect(moves).not.toContainEqual({ column: 4, row: 9 });
  expect(moves).not.toContainEqual({ column: 3, row: 8 });
  expect(moves).toContainEqual({ column: 3, row: 7 });
});

test("AI skips downed enemies and ignores a downed Hero beside it", () => {
  const s = setup();
  down(s, "hero");
  down(s, "grunt_1");
  Object.assign(unit(s, "grunt_2"), { column: 3, row: 8 });
  const enemy = endPhase(s);
  const before = structuredClone(enemy);
  const next = nextEnemyAction(enemy);
  expect(enemy).toEqual(before);
  expect(next.log[0]).toMatchObject({ type: "attack", attackerId: "grunt_2", targetId: "archer" });
  expect(unit(next, "hero").downCount).toBe(1);
});

test("a different loss while the Hero is down does not trigger the Hero death card", () => {
  const s = setup();
  down(s, "hero");
  unit(s, "archer").hp = 1;
  s.objectives = { ...s.objectives, lose: [...s.objectives.lose, { type: "defeat_target", target_id: "archer" }] };
  const lost = attackUnit(selectUnit(s, "knight"), "archer");
  expect(lost.outcome).toBe("defeat");
  expect(keyDeath(lost)).toBeUndefined();
  expect(summarizeBattle(lost)).toMatchObject({ ok: true, summary: {
    key_events: expect.arrayContaining([expect.objectContaining({ tag: "objective_failed", unit_id: "archer" })]),
  } });
});

test("two revives keep the remaining count and a third fall kills immediately", () => {
  const s = setup();
  s.turn = 4;
  unit(s, "hero").hp = 1;
  Object.assign(unit(s, "grunt_1"), { column: 3, row: 8, stats: { ...unit(s, "grunt_1").stats, attack: 15 } });
  Object.assign(unit(s, "archer"), { column: 2, row: 9 });
  const fifth = endPhase(nextEnemyAction(endPhase(s)));
  const first = useSkill(selectUnit(fifth, "knight"), "field_dressing", "hero");
  expect(unit(first, "hero")).toMatchObject({ downed: false, downCount: 2, hp: 8 });
  const secondFall = nextEnemyAction(endPhase(first));
  expect(latestEvent(secondFall)).toContain("down count 1 of 3");
  const second = useSkill(selectUnit(endPhase(secondFall), "archer"), "field_dressing", "hero");
  expect(unit(second, "hero")).toMatchObject({ downed: false, downCount: 1, hp: 8 });
  const death = nextEnemyAction(endPhase(second));
  expect(unit(death, "hero")).toMatchObject({ downed: false, downCount: 0, defeated: true });
  expect(death.outcome).toBe("defeat");
  expect(latestEvent(death)).toBe("Hero died");
  expect(summarizeBattle(death)).toMatchObject({ ok: true, summary: {
    key_events: [{ tag: "objective_failed", unit_id: "hero" }],
  } });
});

test("a down on the ally phase ticks when that phase ends, ahead of survival", () => {
  const start = setup();
  start.objectives = { ...start.objectives, win: [{ type: "survive_turns", turns: 2 }] };
  const hit = hitHero(start);
  expect(unit(hit, "hero").downCount).toBe(2);
  const enemy = endPhase(hit);
  expect(unit(enemy, "hero").downCount).toBe(1);
  expect(endPhase(endPhase(enemy))).toMatchObject({ outcome: "defeat", turn: 2 });
});
