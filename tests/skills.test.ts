import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries, rosterSchema } from "../src/translate/registries";
import { skillsSchema } from "../src/translate/skillRegistry";
import {
  endPhase, selectUnit, deselect, waitUnit, type BattleRules, type BattleState,
} from "../src/engine/core/battleState";
import { previewSkill, useSkill, skillOptions, skillStatus } from "../src/engine/core/skills";
import { attackUnit, attackOptions } from "../src/engine/core/combat";
import { moveUnit, undoMove, reachableTiles } from "../src/engine/core/movement";
import { latestEvent } from "../components/latestEvent";

function setup(id: string, rules: Partial<BattleRules> = {}) {
  const state = prepareBattle("the-rearguard")!.initialState!;
  return selectUnit({ ...state, rules: { ...state.rules, ...rules } }, id);
}

function unit(s: BattleState, id: string) {
  return s.units.find(u => u.id === id)!;
}

test("skill registry and roster reject invalid effects, cooldowns, duplicate and missing references", () => {
  const { skills, roster } = loadRegistries();
  expect(skillsSchema.parse(skills)).toEqual(skills);
  expect(rosterSchema.parse(roster)).toEqual(roster);
  const skill = skills.skills[0];
  for (const change of [{ cooldown: -1 }, { range: 0.5 }, { effect: { type: "revive", fraction: 2 } },
    { effect: { type: "damage", amount: 0 } }, { effect: { type: "heal", amount: -1 } }]) {
    expect(skillsSchema.safeParse({ ...skills, skills: [{ ...skill, ...change }] }).success).toBe(false);
  }
  expect(skillsSchema.safeParse({ ...skills, skills: [skill, skill] }).success).toBe(false);
  for (const ids of [["unknown"], ["shield_bash", "shield_bash"], undefined]) {
    expect(rosterSchema.safeParse({ ...roster, units: [{ ...roster.units[0], skills: ids }] }).success).toBe(false);
  }
  for (const u of prepareBattle("protect-the-villager")!.initialState!.units) {
    expect(u.skills.some(s => s.id === "field_dressing")).toBe(u.faction === "ally");
  }
});

test("Shield Bash deals exactly five at range one, consumes the action and commits until movement", () => {
  const start = setup("knight");
  unit(start, "grunt_1").column = 4;
  unit(start, "grunt_1").row = 8;
  unit(start, "grunt_1").stats.defense = 30;
  const before = structuredClone(start);
  expect(previewSkill(start, "shield_bash", "grunt_2")).toBeNull();
  expect(previewSkill(start, "shield_bash", "grunt_1")).toMatchObject({ damage: 5, targetHpAfter: 6 });
  const hit = useSkill(start, "shield_bash", "grunt_1");
  expect(start).toEqual(before);
  expect(unit(hit, "grunt_1").hp).toBe(6);
  expect(unit(hit, "knight")).toMatchObject({ hasActed: false, hasAttacked: true });
  expect(selectUnit(hit, "hero")).toBe(hit);
  expect(deselect(hit)).toBe(hit);
  expect(attackUnit(hit, "grunt_1")).toBe(hit);
  expect(useSkill(hit, "shield_bash", "grunt_1")).toBe(hit);
  expect(undoMove(hit)).toBe(hit);
  const moved = moveUnit(hit, 6, 9);
  expect(unit(moved, "knight").hasActed).toBe(true);
  expect(undoMove(moved)).toEqual(hit);
  expect(undoMove(waitUnit(hit))).toEqual(hit);
});

test("move then skill finishes immediately and cannot be undone", () => {
  const s = setup("knight");
  unit(s, "grunt_1").row = 7;
  const moved = moveUnit(s, 3, 7);
  const hit = useSkill(moved, "shield_bash", "grunt_1");
  expect(unit(hit, "knight")).toMatchObject({ hasMoved: true, hasActed: true, hasAttacked: true });
  expect(hit.selectedUnitId).toBeNull();
  expect(undoMove(hit)).toBe(hit);
});

test("damage skills use the actual interceptor, attack plus three before defense and friendly fire", () => {
  const s = setup("archer");
  Object.assign(unit(s, "grunt_1"), { column: 0, row: 9 });
  const preview = previewSkill(s, "aimed_shot", "grunt_1");
  expect(preview).toMatchObject({ friendly: true, hit: { id: "knight" }, damage: 3, targetHpAfter: 33 });
  const hit = useSkill(s, "aimed_shot", "grunt_1");
  expect(hit.log[0]).toMatchObject({ aimedId: "grunt_1", targetId: "knight", damage: 3 });
  expect(unit(hit, "knight").hp).toBe(33);
  const safe = { ...s, rules: { ...s.rules, friendly_fire: false } };
  expect(useSkill(safe, "aimed_shot", "grunt_1")).toBe(safe);
  expect(previewSkill(safe, "aimed_shot", "hero")).toBeNull();
  const clear = { ...safe, rules: { ...safe.rules, line_of_sight: false } };
  expect(previewSkill(clear, "aimed_shot", "grunt_1")).toMatchObject({ friendly: false, damage: 7 });
  expect(attackOptions(clear, "archer").some(o => o.aimed.id === "grunt_1")).toBe(false);
});

test("self heal caps at max, obeys action order, and only the user's own phase reduces cooldown", () => {
  const s = setup("hero", { action_order: "move_then_attack" });
  expect(skillOptions(s, "hero", "second_wind")).toEqual([]);
  const hero = unit(s, "hero");
  expect(skillStatus(s, hero, hero.skills.find(skill => skill.id === "second_wind")!)).toBe("Already at full HP");
  unit(s, "hero").hp = 25;
  expect(previewSkill(s, "second_wind", "knight")).toBeNull();
  const healed = useSkill(s, "second_wind", "hero");
  expect(unit(healed, "hero")).toMatchObject({ hp: 30, hasActed: true, cooldowns: { second_wind: 3 } });
  expect(reachableTiles(healed, "hero")).toEqual([]);
  expect(undoMove(healed)).toBe(healed);
  unit(healed, "hero").hp = 10;
  let state = healed;
  for (const turns of [3, 2, 1]) {
    const enemy = endPhase(state);
    expect(unit(enemy, "hero").cooldowns.second_wind).toBe(turns);
    state = selectUnit(endPhase(enemy), "hero");
    if (turns > 1) expect(useSkill(state, "second_wind", "hero")).toBe(state);
  }
  expect(unit(useSkill(state, "second_wind", "hero"), "hero").hp).toBe(18);
});

test("a skill permits switching when commitment is off, and an attack blocks skills", () => {
  const s = setup("knight", { unit_commitment: false });
  expect(selectUnit(useSkill(s, "shield_bash", "hero"), "archer").selectedUnitId).toBe("archer");
  const hit = attackUnit(s, "hero");
  expect(useSkill(hit, "shield_bash", "hero")).toBe(hit);
});

test("movement keeps a revive available and a revived ally has a fresh turn with existing cooldowns", () => {
  const s = setup("hero");
  Object.assign(unit(s, "archer"), { hp: 0, downed: true, downCount: 1, row: 7,
    hasActed: true, hasMoved: true, hasAttacked: true, cooldowns: { aimed_shot: 2 } });
  const moved = moveUnit(s, 4, 7);
  expect(moved.selectedUnitId).toBe("hero");
  const revived = useSkill(moved, "field_dressing", "archer");
  expect(unit(revived, "archer")).toMatchObject({ hp: 5, downed: false, downCount: 1, hasActed: false,
    hasMoved: false, hasAttacked: false, cooldowns: { aimed_shot: 2 }, column: 5, row: 7 });
  expect(latestEvent(revived)).toContain("revived Archer");
  const selected = selectUnit(revived, "archer");
  expect(selected.selectedUnitId).toBe("archer");
  expect(reachableTiles(selected, "archer").length).toBeGreaterThan(0);
  expect(attackOptions(selected, "archer").length).toBeGreaterThan(0);
  expect(selectUnit(endPhase(endPhase(revived)), "archer").selectedUnitId).toBe("archer");
});

test("revivals can repeat without a cap and always restore at least one HP", () => {
  let state = setup("knight");
  for (let i = 0; i < 6; i++) {
    Object.assign(unit(state, "hero"), { hp: 0, downed: true, downCount: 2, maxHp: i === 0 ? 1 : 30 });
    const raised = useSkill(state, "field_dressing", "hero");
    expect(unit(raised, "hero")).toMatchObject({ hp: i === 0 ? 1 : 8, downCount: 2 });
    expect(unit(state, "hero").downCount).toBe(2);
    state = selectUnit(endPhase(endPhase(endPhase(endPhase(raised)))), "knight");
  }
});

test("reviving below a flee threshold stands the ally up without triggering another attack resolution", () => {
  const s = setup("knight");
  Object.assign(unit(s, "hero"), { downed: true, downCount: 1, hp: 0 });
  s.exit_triggers = [{ target_id: "hero", condition: "hp_below_pct", threshold: 0.5, action: "flee_battle" }];
  const revived = useSkill(s, "field_dressing", "hero");
  expect(unit(revived, "hero")).toMatchObject({ hp: 8, fled: false, downed: false });
});

test("a lethal skill previews the last enemy's immediate death and victory without applying either", () => {
  const s = setup("knight");
  for (const enemy of s.units.slice(4)) Object.assign(enemy, { defeated: true, hp: 0 });
  Object.assign(unit(s, "grunt_1"), { hp: 5, column: 4, row: 8 });
  const before = structuredClone(s);
  const preview = previewSkill(s, "shield_bash", "grunt_1")!;
  expect(preview.result.outcome).toBe("victory");
  expect(unit(preview.result, "grunt_1")).toMatchObject({ defeated: true, downed: false });
  expect(useSkill(s, "shield_bash", "grunt_1")).toEqual(preview.result);
  expect(s).toEqual(before);
});
