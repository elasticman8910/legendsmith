import { expect, test } from "vitest";
import { latestEvent } from "../components/latestEvent";
import { createUnits, endPhase, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnit, hitResult, previewAttack, secondHitStrength } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { useSkill } from "../src/engine/core/skills";
import { battleIndexSchema, loadBattleIndex } from "../src/translate/battleIndex";
import { summarizeBattle } from "../src/translate/battleSummary";
import { attackDamageText, attackText } from "../src/translate/battleWords";
import { prepareBattle } from "./fixtures/legacy";
import { loadRegistries, rosterSchema } from "../src/translate/registries";

const setup = () => prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

test("numbering restarts for each side and party battles prefix all enemies", () => {
  const factions = ["ally", "enemy", "enemy", "ally", "enemy"];
  const units = factions.map((faction, i) => ({
    id: String(i), faction, disposition: "calm", roster_ref: "unit_scout",
  }));
  const positions = Object.fromEntries(units.map((u, column) => [u.id, { column, row: 0 }]));
  expect(createUnits({ units }, positions, loadRegistries().roster).map(u => u.name)).toEqual([
    "Scout 1", "Enemy Scout 1", "Enemy Scout 2", "Scout 2", "Enemy Scout 3",
  ]);
  expect(setup().units.map(u => u.name)).toEqual([
    "Fighter", "Guard", "Scout", "Mage", "Enemy Fighter", "Enemy Guard", "Enemy Scout", "Enemy Mage", "Enemy Monk",
  ]);
  expect(prepareBattle("bandit-ambush")!.initialState!.units.map(u => u.name)).toEqual([
    "Hero", "Archer", "Bandit 1", "Bandit 2", "Bandit Leader",
  ]);
});

test("shared names identify the enemy in the attack preview and Latest", () => {
  const s = selectUnit(setup(), "scout");
  const target = unit(s, "enemy_mage");
  Object.assign(target, { column: 5, row: 8 });
  const p = previewAttack(s, "scout", target.id)!;
  const action = attackText(unit(s, "scout").name, target.name, p.hit.name, p.hit !== target);
  expect(`${action}: ${attackDamageText(p)}`).toBe("Scout attacks Enemy Mage: 10 + 5 damage");
  expect(latestEvent(attackUnit(s, target.id))).toBe("Scout hits Enemy Mage twice for 10 and 5 (35 HP left)");
});

test("the roster and index validate attack types and the optional battle rule", () => {
  const { roster } = loadRegistries();
  const bad = { ...roster.units[0], attack_type: "spell" };
  expect(rosterSchema.safeParse({ ...roster, units: [bad] }).success).toBe(false);
  expect(roster.units.find(u => u.id === "unit_acolyte")).toMatchObject({
    attack_type: "magic", focus: ["resistance"], stats: { resistance: 9 }, skills: ["mend"],
  });
  expect(prepareBattle("the-proving-ground", "story")!.initialState).toBeNull();
  expect(prepareBattle("hold-the-pass", "story")!.initialState!.rules.second_hit).toBe(true);
  const index = loadBattleIndex();
  expect(battleIndexSchema.safeParse([{ ...index[0], second_hit: 1 }]).success).toBe(false);
  for (const entry of index) {
    const state = prepareBattle(entry.id, "standalone")!.initialState!;
    expect(state.rules.second_hit).toBe(entry.id === "the-proving-ground" || "level" in entry);
    if (!state.rules.second_hit) expect(state.units.every(u => u.attackType === "physical")).toBe(true);
  }
});

test.each([[3, 0], [6, 0], [9, 0.5], [12, 1], [18, 1]])(
  "Speed %i against 6 gives strength %f", (speed, strength) => {
    expect(secondHitStrength(speed, 6)).toBe(strength);
  },
);

test.each([
  ["scout", "enemy_fighter", 10, 5],
  ["scout", "enemy_guard", 7, 4],
  ["scout", "enemy_scout", 10, undefined],
  ["fighter", "enemy_guard", 10, undefined],
] as const)("%s attacking %s spends a single action", (id, target, damage, secondDamage) => {
  const s = selectUnit(setup(), id);
  const defender = unit(s, target);
  Object.assign(defender, { column: unit(s, id).column, row: 8 });
  const before = structuredClone(s);
  const preview = previewAttack(s, id, target)!;
  expect(preview.damage).toBe(damage);
  expect(preview.secondDamage).toBe(secondDamage);
  const result = attackUnit(s, target);
  const hp = defender.hp - damage - (secondDamage ?? 0);
  expect(preview.targetHpAfter).toBe(hp);
  expect(unit(result, target).hp).toBe(hp);
  expect(result.log).toEqual([{ type: "attack", turn: 1, attackerId: id, targetId: target,
    damage, ...(secondDamage && { secondDamage }), defeated: false, targetHpAfter: hp }]);
  expect(attackUnit(result, target)).toBe(result);
  expect(s).toEqual(before);
});

test("a ranged double hit uses the interceptor's Speed and Defense for both hits", () => {
  const s = selectUnit(setup(), "scout");
  unit(s, "scout").stats.range = 4;
  Object.assign(unit(s, "enemy_fighter"), { column: 5, row: 7 });
  Object.assign(unit(s, "enemy_scout"), { column: 5, row: 6 });
  const p = previewAttack(s, "scout", "enemy_scout")!;
  expect(attackDamageText(p)).toBe("10 + 5 damage");
  const after = attackUnit(s, "enemy_scout");
  expect(after.log[0]).toMatchObject({ aimedId: "enemy_scout", targetId: "enemy_fighter", targetHpAfter: 45 });
  expect(latestEvent(after)).toBe("Scout's shot at Enemy Scout hits Enemy Fighter twice for 10 and 5 (45 HP left)");
  const off = { ...s, rules: { ...s.rules, second_hit: false } };
  expect(attackDamageText(previewAttack(off, "scout", "enemy_scout")!)).toBe("10 damage");
  expect(unit(attackUnit(off, "enemy_scout"), "enemy_fighter").hp).toBe(50);
});

test("the second hit rounds halves up, has no floor and applies channel vulnerability separately", () => {
  const s = setup(), scout = unit(s, "scout"), guard = unit(s, "guard");
  Object.assign(scout, { exactSpeed: 9 });
  Object.assign(scout.stats, { speed: 9, attack: 14 });
  expect(hitResult(scout, guard, true)).toMatchObject({ damage: 5, secondDamage: 3 });
  scout.stats.attack = 9;
  expect(hitResult(scout, guard, true).secondDamage).toBeUndefined();
  scout.stats.attack = 6;
  const enemy = endPhase(prepareBattle("the-ember-circle")!.initialState!);
  const id = "bandit_sorcerer";
  const caster = unit(beginChannel(enemy, id, "firestorm", { kind: "unit", unitId: id }), id);
  expect(hitResult(scout, caster, true)).toMatchObject({ damage: 8, secondDamage: 8 });
});

test("a fall on hit one stops the attack, a fall on hit two gives one summary kill", () => {
  // Exercise the original Fainted log and the inventory-free 1.0 summary.
  const initial = setup();
  const s = selectUnit({ ...initial, bag: [], rules: { ...initial.rules, defeat_rule: "fainted" } }, "scout");
  unit(s, "scout").slots = [null, null];
  const target = unit(s, "enemy_fighter");
  Object.assign(target, { column: 5, row: 8, hp: 10 });
  s.units = [unit(s, "scout"), target];
  const first = attackUnit(s, target.id);
  expect(first.log[0]).not.toHaveProperty("secondDamage");
  expect(first.outcome).toBe("victory");
  target.hp = 15;
  const second = attackUnit(s, target.id);
  expect(second.log[0]).toMatchObject({ damage: 10, secondDamage: 5, defeated: true, targetHpAfter: 0 });
  const result = summarizeBattle(second);
  expect(result).toMatchObject({ ok: true, summary: { schema_version: "1.0", outcome: "victory" } });
  if (result.ok) expect(result.summary.key_events.map(e => e.tag)).toEqual(["unit_killed"]);
});

test("ordinary magic uses Magic against Resistance and its quarter floor even when faster", () => {
  const s = selectUnit(setup(), "mage"), enemy = unit(s, "enemy_guard");
  Object.assign(enemy, { column: 6, row: 7 });
  unit(s, "mage").stats.speed = 18;
  Object.assign(unit(s, "mage"), { exactSpeed: 18 });
  expect(unit(attackUnit(s, enemy.id), enemy.id).hp).toBe(34);
  enemy.stats.resistance = 99;
  expect(unit(attackUnit(s, enemy.id), enemy.id).hp).toBe(55);
});

test("a physical skill never earns a second hit", () => {
  const s = selectUnit(prepareBattle("the-rearguard")!.initialState!, "archer");
  const target = unit(s, "grunt_1");
  Object.assign(target, { column: 5, row: 5, hp: 11 });
  unit(s, "archer").stats.speed = 18;
  Object.assign(unit(s, "archer"), { exactSpeed: 18 });
  const result = useSkill({ ...s, rules: { ...s.rules, second_hit: true } }, "aimed_shot", target.id);
  expect(result.log[0]).toMatchObject({ damage: 7, targetHpAfter: 4 });
  expect(result.log[0]).not.toHaveProperty("secondDamage");
});

test("the enemy Scout prefers eight plus four over one hit of ten", () => {
  const s = endPhase(setup()), scout = unit(s, "enemy_scout");
  const slow = unit(s, "fighter"), fast = unit(s, "scout");
  slow.stats.defense = 8;
  Object.assign(scout, { column: 4, row: 9 });
  s.units = [slow, fast, scout];
  const after = nextEnemyAction(s);
  expect(after.log[0]).toMatchObject({ targetId: slow.id, damage: 8, secondDamage: 4 });
  expect(latestEvent(after)).toBe("Enemy Scout hits Fighter twice for 8 and 4 (48 HP left)");
});
