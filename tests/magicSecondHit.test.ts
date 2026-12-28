import { priorityAction } from "./priorityAction";
import { expect, test } from "vitest";
import { latestEvent } from "../components/latestEvent";
import { castArea, previewArea } from "../src/engine/core/area";
import { selectUnit, type BattleState } from "../src/engine/core/battleState";
import { attackDestination, inspectionArea } from "../src/engine/core/boardReach";
import { attackUnit, hitResult, previewAttack } from "../src/engine/core/combat";
import { enemyReach } from "../src/engine/core/enemyReach";
import { doubleTargets, feedbackSince } from "../src/engine/scene/feedback";
import { attackDamageText } from "../src/translate/battleWords";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = () => prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const tile = (column: number, row: number) => ({ column, row });

function duel(id = "unit_mage_speed", level = 1) {
  const lineup = fieldLineup(base(), 4, [id], level);
  const user = Object.assign(lineup.units[0], tile(4, 6));
  const target = Object.assign(unit(lineup, "enemy_fighter"), tile(4, 4));
  const state = selectUnit({ ...lineup, phase: "ally", units: [user, target] }, user.id);
  return { state, user, target };
}

test.each(["unit_class_mage", "unit_mage_speed", "unit_acolyte", "unit_acolyte_magic"])(
  "%s can attack at two and approaches from three", id => {
    const { state, user, target } = duel(id);
    expect(previewAttack(state, user.id, target.id)?.hit).toBe(target);
    target.row = 3;
    expect(previewAttack(state, user.id, target.id)).toBeNull();
    expect(attackDestination(state, target.id)).toEqual(tile(4, 5));
  });

test("inspection and basic Reach shrink one tile, but ready Flame Cross keeps its full coverage", () => {
  const state = base();
  const mage = Object.assign(unit(state, "enemy_mage"), tile(4, 0));
  state.units = [mage];
  mage.cooldowns.flame_cross = 1;
  for (const tiles of [inspectionArea(state, mage.id)!.attack, enemyReach(state)]) {
    expect(tiles).toContainEqual(tile(4, 5));
    expect(tiles).not.toContainEqual(tile(4, 6));
  }
  mage.cooldowns.flame_cross = 0;
  expect(enemyReach(state)).toContainEqual(tile(4, 8));
  expect(enemyReach(state)).not.toContainEqual(tile(4, 9));
});

test("Speed Mage preview, x2, feedback, HP and Latest agree on both amounts", () => {
  const { state, user, target } = duel("unit_mage_speed", 10);
  expect(user.stats).toMatchObject({ magic: 30, speed: 11 });
  expect(target.stats).toMatchObject({ resistance: 10, speed: 10 });
  expect(doubleTargets(state, user, [target])).toEqual([target]);
  const preview = previewAttack(state, user.id, target.id)!;
  expect(attackDamageText(preview)).toBe("20 + 4 damage");
  expect(preview.targetHpAfter).toBe(72);
  const after = attackUnit(state, target.id);
  expect(after.log).toMatchObject([{ damage: 20, secondDamage: 4, targetHpAfter: 72 }]);
  expect(unit(after, target.id).hp).toBe(72);
  expect(latestEvent(after)).toBe("Speed Mage hits Enemy Slayer twice for 20 and 4 (72 HP left)");
  expect(feedbackSince(state, after)).toMatchObject([{ amount: -20, delay: 0 }, { amount: -4, delay: 250 }]);
});

test("equal Speed, faster Scout, first-hit down, disabled rule and nonpositive differences give one hit", () => {
  const s = base();
  for (const id of ["enemy_fighter", "enemy_scout"]) {
    expect(hitResult(unit(s, "mage"), unit(s, id), true)).not.toHaveProperty("secondDamage");
  }
  const { state, user, target } = duel("unit_mage_speed", 10);
  expect(hitResult(user, target, true).secondDamage).toBe(4);
  expect(hitResult(user, target, false)).not.toHaveProperty("secondDamage");
  expect(hitResult(user, { ...target, stats: { ...target.stats, resistance: 99 } }, true))
    .toMatchObject({ damage: 8, targetHpAfter: 88 });
  state.units.push(unit(base(), "enemy_guard"));
  target.hp = 20;
  const result = attackUnit(state, target.id);
  expect(unit(result, target.id)).toMatchObject({ hp: 0, downed: true });
  expect(result.log[0]).not.toHaveProperty("secondDamage");
  expect(doubleTargets(state, user, [target])).toEqual([]);
});

test("a Speed-focused Magic Acolyte uses Resistance on both hits through a raised shield and Stalwart halves the second", () => {
  const id = "unit_acolyte_magic";
  const s = fieldLineup(base(), 4, [id], 40, { [id]: ["speed"] });
  const user = Object.assign(s.units[0], tile(4, 6));
  const guard = Object.assign(unit(s, "enemy_guard"), tile(4, 4));
  guard.facing = "down";
  guard.shield = { fraction: .5, priorFacing: "down" };
  expect(hitResult(user, guard, true)).toMatchObject({ damage: 36, secondDamage: 7 });
});

test("channel vulnerability rounds each magic hit separately", () => {
  const { user, target } = duel("unit_mage_speed", 10);
  target.channel = { skillId: "firestorm", remaining: 1, started: 1, order: 1,
    target: { kind: "area", centre: tile(4, 4) }, priorMove: null, priorFacing: "up" };
  expect(hitResult(user, target, true)).toMatchObject({ damage: 30, secondDamage: 6 });
});

test("Speed Mage Flame Cross still reaches four and strikes each unit once", () => {
  const { state, user, target } = duel();
  target.row = 2;
  const other = Object.assign(unit(base(), "enemy_guard"), tile(5, 2));
  state.units.push(other);
  expect(previewArea(state, user.id, "flame_cross", tile(4, 1))).toBeNull();
  const after = castArea(state, user.id, "flame_cross", tile(4, 2));
  expect(after.log).toMatchObject([{ type: "cast", hits: [
    { targetId: target.id, damage: 13, targetHpAfter: 47 },
    { targetId: other.id, damage: 13, targetHpAfter: 47 },
  ] }]);
  expect(feedbackSince(state, after)).toHaveLength(2);
});

test("an enemy Mage moves into staff range and ranks two magic hits above a stronger single", () => {
  const s = base();
  const enemy = Object.assign(unit(s, "enemy_mage"), tile(4, 2), { exactSpeed: 9 });
  enemy.stats.speed = 9;
  enemy.cooldowns.flame_cross = 1;
  const slow = Object.assign(unit(s, "fighter"), tile(4, 5));
  slow.stats.resistance = 9;
  const fast = Object.assign(unit(s, "scout"), tile(5, 2));
  const next = priorityAction({ ...s, phase: "enemy", units: [fast, slow, enemy] });
  expect(unit(next, enemy.id)).toMatchObject(tile(4, 3));
  expect(next.log.at(-1)).toMatchObject({ targetId: slow.id, damage: 10, secondDamage: 5 });
});
