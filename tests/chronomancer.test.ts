import { expect, test } from "vitest";
import { endPhase } from "../src/engine/core/battleState";
import { beginChannel, opponentTurns, releasePreview } from "../src/engine/core/channel";
import { previewAttack } from "../src/engine/core/combat";
import { moveLeft } from "../src/engine/core/ice";
import { previewDispel, previewSkill, skillStatus, useSkill } from "../src/engine/core/skills";
import { startStatuses, endStatuses } from "../src/engine/core/status";
import { fieldLineup } from "../src/translate/standaloneParty";
import { prepareBattle } from "../src/translate/prepareBattle";
import { at, get, skill } from "./lightningSetup";

function lab(level = 20) {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const s = fieldLineup(base, 4, ["unit_scout", "unit_class_mage", "unit_acolyte", "unit_guard"], level,
    { unit_scout: ["speed", "resistance"], unit_acolyte: ["speed", "resistance"] },
    ["unit_scout:chronomancer", "unit_acolyte:chronomancer", "unit_class_mage"]);
  s.phase = "ally";
  s.selectedUnitId = "scout";
  s.units.forEach((u,i) => Object.assign(u, at(i,9), { exactSpeed: 10 }));
  const user = Object.assign(get(s,"scout"), at(2));
  const other = Object.assign(get(s,"unit_acolyte"), at(5));
  const mage = Object.assign(get(s,"mage"), at(4), { stats: { ...get(s,"mage").stats, speed: 10 } });
  const foe = Object.assign(get(s,"enemy_mage"), at(4,4));
  return { s, user, other, mage, foe };
}

test.each([12.3, 18])("Haste adds a quarter of exact Speed %f, lasts through the enemy phase, then expires", speed => {
  const { s, user, mage } = lab();
  Object.assign(user, { exactSpeed: speed });
  const p = previewSkill(s, "haste", mage.id)!;
  expect(p.result.undoableUnitId).toBeNull();
  expect(get(p.result,user.id).cooldowns.haste).toBe(1);
  expect(get(endPhase(p.result), mage.id).exactSpeed).toBe(10 + speed / 4);
  const expired = get(endPhase(endPhase(p.result)),mage.id);
  expect(expired.exactSpeed).toBe(10);
  expect(expired.haste).toBeUndefined();
  expect(previewSkill(s,"haste",user.id)).toBeNull();
  expect(previewSkill(s,"haste","unit_acolyte")).toBeNull();
});


test("Haste grants and denies a second hit and accelerates a new countdown", () => {
  const { s, mage, foe, user } = lab();
  Object.assign(foe, { exactSpeed: 14 });
  Object.assign(user, { exactSpeed: 25 });
  const faster = useSkill(s,"haste",mage.id);
  expect(previewAttack(s,mage.id,foe.id)!.secondDamage).toBeUndefined();
  expect(previewAttack(faster,mage.id,foe.id)!.secondDamage).toBeGreaterThan(0);
  expect(previewAttack({ ...s, phase: "enemy" },foe.id,mage.id)!.secondDamage).toBeGreaterThan(0);
  expect(previewAttack({ ...faster, phase: "enemy" },foe.id,mage.id)!.secondDamage).toBeUndefined();
  expect(opponentTurns(s,mage)).toBe(4);
  const started = beginChannel({ ...faster, selectedUnitId: mage.id },mage.id,"archmage_firestorm",{ kind:"unit", unitId:foe.id });
  expect(get(started,mage.id).channel?.remaining).toBe(3);
});

test("a fractional Haste just below the countdown threshold stays below it", () => {
  const { s, mage, user } = lab();
  Object.assign(user, { exactSpeed: 20 - 1 / 60 });
  const faster = useSkill(s, "haste", mage.id);
  const caster = get(faster, mage.id);
  expect(caster.stats.speed).toBe(15);
  expect(caster.exactSpeed).toBeCloseTo(15 - 1 / 240, 10);
  expect(opponentTurns(faster, caster)).toBe(4);
});

test.each([[12,18],[18,12]])("Haste uses the larger bonus %i then %i, Dispel restores exact Speed", (a,b) => {
  const { s, user, other, mage, foe } = lab();
  Object.assign(user, { exactSpeed: a });
  Object.assign(other, { exactSpeed: b });
  const first = useSkill(s,"haste",mage.id);
  const both = useSkill({ ...first, selectedUnitId: other.id },"haste",mage.id);
  expect(get(both,mage.id).exactSpeed).toBe(14.5);
  foe.skills = [skill("dispel")];
  const cleared = previewDispel({ ...both, phase:"enemy", selectedUnitId:foe.id }, "dispel", mage)!;
  expect(cleared.removed).toContain("Haste");
  expect(get(cleared.result,mage.id).exactSpeed).toBe(10);
});

test("Quickening snapshots adjacency, does not stack, and modifies equipped Move before chill", () => {
  const { s, user, mage, other } = lab();
  Object.assign(user, at(3));
  const start = startStatuses(s);
  expect(moveLeft(get(start, user.id))).toBe(user.stats.move);
  expect(moveLeft(get(start, other.id))).toBe(other.stats.move);
  const fast = get(start,mage.id);
  expect(mage.stats.move).toBe(3);
  expect(moveLeft(fast)).toBe(4);
  expect(moveLeft({ ...fast, chill: 1 })).toBe(2);
  expect(moveLeft({ ...fast, chill: 2 })).toBe(0);
  expect(moveLeft({ ...fast, pinned: true })).toBe(0);
  const guard = Object.assign(get(start, "guard"), at(2));
  expect(moveLeft(guard)).toBe(guard.stats.move);
  expect(moveLeft(get(endStatuses(start),mage.id))).toBe(3);
  expect(get(startStatuses(lab(10).s), mage.id).quickening).toBeUndefined();
});

test("Time Slip requires another ally in range with a countdown or cooldown, including a just-blocked zero", () => {
  const { s, user, other, mage } = lab();
  expect(skillStatus(s,user,skill("time_slip"))).toBe("Nothing to speed up");
  expect(previewSkill(s,"time_slip",mage.id)).toBeNull();
  user.cooldowns.stealth = 1;
  expect(previewSkill(s,"time_slip",user.id)).toBeNull();
  other.cooldowns.haste = 1;
  const p = previewSkill(s,"time_slip",other.id)!;
  expect(get(p.result,other.id).cooldowns).toEqual({});
  expect(get(p.result,user.id).cooldowns.time_slip).toBe(2);
  expect(p.result.undoableUnitId).toBeNull();
  Object.assign(other, at(6));
  expect(previewSkill(s,"time_slip",other.id)).toBeNull();
  mage.cooldowns = { flame_cross: 0, archmage_firestorm: 2 };
  expect(get(useSkill(s,"time_slip",mage.id), mage.id).cooldowns).toEqual({ archmage_firestorm: 1 });
});

test.each(["archmage_firestorm","frost_shards","cleansing_fire"])("Time Slip releases %s using the normal resolution", id => {
  const { s, mage, foe, user } = lab();
  mage.skills = [skill(id)];
  const pending = beginChannel({ ...s, selectedUnitId: mage.id },mage.id,id,{ kind:"unit",unitId:foe.id });
  const caster = get(pending,mage.id);
  expect(caster.channel!.remaining).toBe(4);
  caster.cooldowns = {};
  const expected = releasePreview(pending,caster)!;
  const p = previewSkill({ ...pending, selectedUnitId:user.id }, "time_slip", mage.id)!;
  expect(p).toMatchObject({ support: { release: { hits: expected.hits } } });
  expect(get(p.result,mage.id).channel).toBeUndefined();
  expect(get(p.result,foe.id)).toEqual(get(expected.result,foe.id));
  expect(p.result.log.at(-1)).toMatchObject({ type:"cast", released:true });
});

test("Haste snapshots a hasted caster's exact Speed", () => {
  const { s, user, other, mage } = lab();
  Object.assign(user, { exactSpeed: 17.1 });
  Object.assign(other, at(3));
  const first = useSkill(s, "haste", other.id);
  const second = useSkill({ ...first, selectedUnitId: other.id }, "haste", mage.id);
  expect(get(second, mage.id).exactSpeed).toBeCloseTo(10 + (10 + 17.1 / 4) / 4);
});
