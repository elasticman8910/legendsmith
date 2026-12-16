import { expect, test } from "vitest";
import { areaTiles, castArea, previewArea } from "../src/engine/core/area";
import { attackUnit } from "../src/engine/core/combat";
import { skillOptions, useSkill } from "../src/engine/core/skills";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { endPhase, selectUnit, deselect, type BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsSchema, skillRegistry } from "../src/translate/skillRegistry";
import { summarizeBattle } from "../src/translate/battleSummary";
import { latestEvent } from "../components/latestEvent";

const spell = "flame_cross";
const centre = { column: 4, row: 4 };
const cross = { shape: "cross" } as const;
const radius = { shape: "radius", size: 2 } as const;
function setup() {
  const s = prepareBattle("the-burning-ford")!.initialState!;
  s.selectedUnitId = "mage";
  Object.assign(s.units[3], { column: 4, row: 8 });
  Object.assign(s.units[4], { column: 5, row: 4 });
  Object.assign(s.units[5], { column: 4, row: 3 });
  Object.assign(s.units[6], { column: 4, row: 6 });
  return s;
}
function cast(s: BattleState) {
  return castArea(s, "mage", spell, centre);
}

test("both shapes clip to the board and include the centre", () => {
  const corner = { column: 0, row: 0 };
  expect(areaTiles(centre, cross)).toHaveLength(5);
  expect(areaTiles(centre, radius)).toHaveLength(13);
  expect(areaTiles(corner, cross)).toEqual([corner, { column: 1, row: 0 }, { column: 0, row: 1 }]);
  expect(areaTiles(corner, radius)).toHaveLength(6);
});

test("only damage accepts a strict cross or positive integral radius", () => {
  const damage = skillRegistry.skills.find(s => s.id === spell)!;
  const accepts = (area: unknown, skill = damage) =>
    skillsSchema.safeParse({ ...skillRegistry, skills: [{ ...skill, area }] }).success;
  expect(accepts(radius)).toBe(true);
  expect(accepts(cross)).toBe(true);
  for (const bad of [{}, { shape: "circle" }, { ...cross, size: 2 }, { shape: "radius" },
    { ...radius, size: 0 }, { ...radius, size: 1.5 }]) expect(accepts(bad)).toBe(false);
  for (const skill of skillRegistry.skills.filter(s => s.effect.type !== "damage")) {
    expect(accepts(cross, skill)).toBe(false);
  }
});

test("an empty centre bypasses interception and records a single ordered cast", () => {
  const s = setup();
  const before = structuredClone(s);
  const preview = previewArea(s, "mage", spell, centre)!;
  expect(preview.result).toEqual(cast(s));
  expect(preview.result.log).toMatchObject([{ type: "cast", hits: [
    { targetId: "grunt_2", damage: 7 }, { targetId: "grunt_1", damage: 7 },
  ] }]);
  expect(latestEvent(preview.result)).toBe("Mage casts Flame Cross: 2 hit");
  expect(preview.result.units[6].hp).toBe(11);
  expect(cast({ ...s, rules: { ...s.rules, line_of_sight: false } }).log).toEqual(preview.result.log);
  expect(skillOptions(s, "mage", spell)).toEqual([]);
  expect(useSkill(s, spell, "grunt_1")).toBe(s);
  expect(castArea(s, "mage", spell, { column: 4, row: 3 })).toBe(s);
  expect(castArea(s, "mage", spell, { column: 4, row: 10 })).toBe(s);
  expect(s).toEqual(before);
});

test("radius uses ordinary bonus damage, hits the caster and skips fallen units", () => {
  const s = setup();
  const mage = s.units[3];
  mage.skills[0].area = radius;
  mage.skills[0].effect = { type: "damage", bonus: 3 };
  Object.assign(mage, { row: 5 });
  Object.assign(s.units[4], { downed: true, hp: 0, downCount: 2 });
  const result = cast(s);
  expect(result.units[3].hp).toBe(11);
  expect(result.units[4]).toEqual(s.units[4]);
  expect(result.units[6].hp).toBe(7);
  const safe = cast({ ...s, rules: { ...s.rules, friendly_fire: false } });
  expect(safe.units[3].hp).toBe(16);
  expect(safe.units[6].hp).toBe(7);
});

test.each(["fainted", "death", "downed"] as const)("simultaneous falls under %s resolve once", rule => {
  const base = setup();
  const s = { ...base, rules: { ...base.rules, defeat_rule: rule } };
  s.units = s.units.slice(0, 6);
  s.units[4].hp = s.units[5].hp = 7;
  const result = cast(s);
  expect(result.outcome).toBe("victory");
  expect(result.log.filter(e => e.type === "outcome")).toHaveLength(1);
  expect(result.log.filter(e => e.type === "cast")).toHaveLength(1);
  expect(result.units.slice(4).every(u => u.defeated)).toBe(true);
  expect(result.units[4].downCount).toBe(rule === "downed" ? 2 : 3);
  expect(latestEvent(result)).toBe("Mage casts Flame Cross: 2 hit");
  const summary = summarizeBattle(result);
  if (!summary.ok) throw Error(summary.error);
  expect(summary.summary.key_events.filter(e => e.tag === "unit_killed")).toHaveLength(2);
});

test("self down clears selection and simultaneous elimination favors defeat", () => {
  const s = setup();
  Object.assign(s.units[3], { row: 5, hp: 1 });
  expect(cast(s)).toMatchObject({ outcome: null, selectedUnitId: null });
  s.units = [s.units[3], s.units[4]];
  s.units[1].hp = 1;
  expect(cast(s).outcome).toBe("defeat");
});

test("empty cast spends action and cooldown, commits the Mage and cannot be undone", () => {
  const s = setup();
  const result = castArea(s, "mage", spell, { column: 1, row: 8 });
  expect(result.units[3]).toMatchObject({ hasAttacked: true, cooldowns: { flame_cross: 2 } });
  expect(undoMove(result)).toBe(result);
  expect(deselect(result)).toBe(result);
  expect(selectUnit(result, "hero")).toBe(result);
  expect(attackUnit(result, "knight")).toBe(result);
  expect(cast(result)).toBe(result);
  expect(moveUnit(result, 5, 8).selectedUnitId).toBeNull();
  const next = selectUnit(endPhase(endPhase(result)), "mage");
  expect(cast(next)).toBe(next);
  const ready = selectUnit(endPhase(endPhase(next)), "mage");
  expect(cast(ready)).not.toBe(ready);
  const strict = cast({ ...s, rules: { ...s.rules, action_order: "move_then_attack" } });
  expect(strict.units[3].hasActed).toBe(true);
  expect(undoMove(strict)).toBe(strict);
});

test("enemy declines a blast that would hit two companions to drop one player", () => {
  const s = endPhase(setup());
  const mage = s.units[9];
  const hero = s.units[0];
  Object.assign(hero, { column: 0, row: 0, hp: 3 });
  Object.assign(mage, { column: 1, row: 0, hasMoved: true });
  s.units = [hero, mage, ...s.units.slice(4,7)];
  for (const [i, u] of s.units.slice(2).entries()) {
    Object.assign(u, [{ column: 0, row: 1 }, { column: 1, row: 1 }, { column: 0, row: 2 }][i]);
  }
  expect(nextEnemyAction(s).log[0].type).toBe("attack");
  const safe = nextEnemyAction({ ...s, rules: { ...s.rules, friendly_fire: false } });
  expect(safe.log[0].type).toBe("cast");
});

test("area damage spends final counts and leaves other downed units available for revival", () => {
  const s = setup();
  Object.assign(s.units[4], { hp: 1, downCount: 1 });
  s.units[5].hp = 4;
  const result = cast(s);
  expect(result.outcome).toBeNull();
  expect(result.units[4]).toMatchObject({ defeated: true, downed: false, downCount: 0 });
  expect(result.units[5]).toMatchObject({ defeated: false, downed: true, downCount: 2 });
  expect(result.log).toHaveLength(1);
});

test("a tie with an ordinary lethal attack preserves that attack", () => {
  const s = endPhase(setup());
  const mage = s.units[9];
  const hero = s.units[0];
  Object.assign(hero, { column: 0, row: 0, hp: 1 });
  Object.assign(mage, { column: 1, row: 0 });
  s.units = [hero, mage];
  const safe = { ...s, rules: { ...s.rules, friendly_fire: false } };
  expect(nextEnemyAction(safe).log[0].type).toBe("attack");
});
