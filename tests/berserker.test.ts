import { expect, test } from "vitest";
import { previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { attackDestination } from "../src/engine/core/boardReach";
import { attackUnit, hitResult } from "../src/engine/core/combat";
import { bloodrage } from "../src/engine/core/hybridStrikes";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { previewSkill, skillStatus, useItem, useSkill } from "../src/engine/core/skills";
import { fieldLineup } from "../src/translate/standaloneParty";
import { prepareBattle } from "../src/translate/prepareBattle";
import { at, get, skill } from "./lightningSetup";

const base = prepareBattle("the-proving-ground")!.initialState!;
const strike = "reckless_strike";

function lab(level = 20) {
  const s = fieldLineup(base, 4, ["unit_fighter", "unit_guard"], level,
    { unit_fighter: ["attack", "hp"] }, ["unit_fighter:berserker"]);
  s.phase = "ally";
  s.selectedUnitId = "fighter";
  s.units.forEach((u, i) => Object.assign(u, at(i, 9)));
  const user = Object.assign(get(s, "fighter"), at(3), { hp: 101, maxHp: 101, exactSpeed: 60 });
  user.stats = { ...user.stats, attack: 50 };
  const foe = Object.assign(get(s, "enemy_fighter"), at(4), { hp: 150, maxHp: 150, exactSpeed: 10 });
  foe.stats = { ...foe.stats, defense: 10 };
  const next = Object.assign(get(s, "enemy_guard"), at(8));
  next.stats = { ...next.stats, defense: 10 };
  return { s, user, foe, next };
}

test.each([[100,0], [75,25], [68,32], [50,50], [10,50]])("Bloodrage at %i HP, both hits, Sweep and additive Reckless Strike", (hp, bonus) => {
  const { s, user, foe } = lab();
  Object.assign(user, { hp, maxHp: 100 });
  expect(bloodrage(user)).toBe(bonus);
  const ordinary = Math.round(40 * (1 + bonus / 100));
  expect(hitResult(user, foe, true)).toMatchObject({ damage: ordinary, secondDamage: ordinary });
  const sweep = previewArea(s, user.id, "sweep", foe)!;
  expect(sweep.hits[0].damage).toBe(Math.round(30 * (1 + bonus / 100)));
  const hit = previewSkill(s, strike, foe.id)!;
  expect(hit.damage).toBe(Math.round(40 * (1.5 + bonus / 100)));
  expect(hit).not.toHaveProperty("secondDamage");
});

test("neither passive below 16 nor drain below 19", () => {
  const { user } = lab(15);
  user.hp = 5;
  expect(bloodrage(user)).toBe(0);
  expect(user.skills.some(s => s.effect.type === "bloodrage")).toBe(false);
  expect(lab(16).user.skills.some(s => s.effect.type === "bloodrage")).toBe(true);
  expect(lab(18).user.skills.some(s => s.drain)).toBe(false);
});

test("a surviving target gives no other attack, no Undo and no cooldown next round", () => {
  const { s, user, foe } = lab();
  const spent = useSkill(s, strike, foe.id);
  expect(get(spent, user.id)).toMatchObject({ hp: 75, hasAttacked: true });
  expect(get(spent, foe.id).hp).toBe(90);
  expect(previewSkill(spent, strike, foe.id)).toBeNull();
  expect(undoMove(spent)).toBe(spent);
  expect(get(endPhase(endPhase(spent)), user.id).cooldowns).not.toHaveProperty(strike);
});

test("a kill restores a full move and one strike at the higher cost, or Wait", () => {
  const { s, user, foe, next } = lab();
  Object.assign(user, at(0));
  foe.hp = next.hp = 1;
  const first = useSkill(moveUnit(s, 3, 5), strike, foe.id);
  const ready = get(first, user.id);
  expect(ready).toMatchObject({ hp: 75, hasMoved: false, hasActed: false, recklessAgain: true });
  expect(undoMove(first)).toBe(first);
  expect(selectUnit(first, "guard")).toBe(first);
  expect(get(waitUnit(first), user.id).hasActed).toBe(true);
  expect(attackDestination(first, next.id)).toBeNull();
  expect(useItem(first, "healing_tonic", user.id)).toBe(first);
  expect(previewArea(first, user.id, "sweep", at(3,4))).toBeNull();
  expect(skillStatus(first, ready, ready.skills.find(s => s.id === "sweep")!)).toBe("Reckless Strike only");
  const moved = moveUnit(first, 7, 5);
  expect(get(moved, user.id).column).toBe(7);
  expect(attackUnit(moved, next.id)).toBe(moved);
  expect(previewSkill(moved, "bloodthirst", next.id)).toBeNull();
  const second = previewSkill(moved, strike, next.id)!;
  expect(second.damage).toBe(70);
  const spent = get(second.result, user.id);
  expect(spent).toMatchObject({ hp: 24, hasActed: true });
  expect(spent.recklessAgain).toBeUndefined();
  expect(undoMove(second.result)).toBe(second.result);
  expect(previewSkill(second.result, strike, next.id)).toBeNull();
});

test.each([false, true])("the blow lands even if payment downs the user, second %s", second => {
  const { s, user, foe, next } = lab();
  user.hp = second ? 77 : 26;
  foe.hp = 1;
  Object.assign(next, at(3,4));
  const first = useSkill(s, strike, foe.id);
  const result = second ? useSkill(first, strike, next.id) : first;
  expect(get(result, foe.id).downed).toBe(true);
  if (second) expect(get(result, next.id).hp).toBeLessThan(next.hp);
  expect(get(result, user.id)).toMatchObject({ downed: true, hp: 0, downCount: 2 });
  expect(get(result, user.id).recklessAgain).toBeUndefined();
  expect(undoMove(result)).toBe(result);
});

test("the HP cost bypasses damage responses, doesn't heal or credit protection", () => {
  const { s, user, foe } = lab();
  user.recovery = 0.1;
  user.aegis = 21;
  user.aegisSources = { guard: 21 };
  get(s, "guard").judgment = 0;
  get(s, "guard").skills.push(skill("devotion"));
  Object.assign(get(s, "guard"), at(2));
  const result = useSkill(s, strike, foe.id);
  expect(get(result, user.id).hp).toBe(75);
  expect(get(result, "guard").judgment).toBe(0);
  expect(result.log.slice(s.log.length).map(e => e.type)).toEqual(["attack"]);
});

test.each([[75, 150, 51, 100], [99, 150, 41, 101], [40, 9, 62, 44]])(
  "Bloodthirst at %i HP returns half actual HP lost, rounded down and capped", (hp, targetHp, damage, after) => {
    const { s, user, foe } = lab();
    user.hp = hp;
    user.stats = { ...user.stats, attack: 51 };
    foe.hp = targetHp;
    const cast = previewSkill(s, "bloodthirst", foe.id)!;
    expect(cast.damage).toBe(damage);
    expect(cast).not.toHaveProperty("secondDamage");
    expect(get(cast.result, user.id)).toMatchObject({ hp: after, cooldowns: { bloodthirst: 2 } });
    expect(undoMove(cast.result)).toBe(cast.result);
  });
