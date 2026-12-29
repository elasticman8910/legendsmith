import { expect, test } from "vitest";
import { tickBleed } from "../src/engine/core/bleed";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { effectCount } from "../src/engine/core/hybridStrikes";
import { devotion } from "../src/engine/core/paladin";
import { previewDispel, useItem, useSkill } from "../src/engine/core/skills";
import { startStatuses } from "../src/engine/core/status";
import { previewArea } from "../src/engine/core/area";
import { releasePreview } from "../src/engine/core/channel";
import { at, get, skill } from "./lightningSetup";
import { fieldLineup } from "../src/translate/standaloneParty";
import { base } from "./outriderSetup";
import { ranger } from "./rangerSetup";

test.each([1, 2, 3])("%i stacks round up separately, persist and count for Condemn", bleed => {
  const { s, user, ally, foe } = ranger();
  Object.assign(user, { maxHp: 101, hp: 101, bleed, judgment: 1, elementalShield: "fire",
    lifelink: ally.id, ward: true, skills: [skill("retaliate")] });
  foe.bleed = 3;
  const next = tickBleed(s);
  const after = get(next, user.id);
  expect(after).toMatchObject({ hp: 101 - bleed * 6, bleed, ward: true, judgment: 1, elementalShield: "fire" });
  expect(after.marks).toBeUndefined();
  expect(get(next, ally.id).hp).toBe(ally.hp);
  expect(get(next, foe.id).hp).toBe(foe.hp);
  expect(effectCount(after, 3)).toBe(bleed);
  expect(next.log.at(-1)).toMatchObject({ type: "bleed", lost: bleed * 6 });
  expect(get(tickBleed(next), user.id).hp).toBe(101 - bleed * 12);
});

test("lethal Bleed can use Hold Fast once and down a Sentinel", () => {
  const { s, user } = ranger();
  user.skills.push(skill("hold_fast"));
  Object.assign(user, { hp: 1, bleed: 3 });
  const first = startStatuses(s);
  expect(get(first, user.id)).toMatchObject({ hp: 1, holdFastUsed: true });
  expect(get(startStatuses(first), user.id)).toMatchObject({ downed: true, hp: 0 });
});

function wolf(weapon = "daggers") {
  const s = fieldLineup(base, 4, ["unit_scout"], 20, { unit_scout:["speed","hp"] },
    ["unit_scout:beastmaster"], { unit_scout:weapon });
  s.phase = "ally";
  s.selectedUnitId = "scout";
  const user = Object.assign(get(s, "scout"), at(4), { exactSpeed:20 });
  const foe = Object.assign(get(s, "enemy_fighter"), at(5), { hp:300, maxHp:300, exactSpeed:10 });
  return { s, user, foe, other:get(s, "enemy_guard") };
}

test.each(["daggers", "bow"])("a Wolf owner using %s applies Rend according to the equipped weapon", weapon => {
  const { s, user, foe } = wolf(weapon);
  expect(user.skills.some(k => k.id === "rend")).toBe(true);
  const hit = get(attackUnit(s, foe.id), foe.id);
  expect(hit.hp).toBeLessThan(foe.hp);
  expect(hit.bleed).toBe(weapon === "bow" ? undefined : 2);
});

test("ward stops one application, runes do not and stacks cap at three", () => {
  const { s, user, foe } = wolf();
  for (const rune of ["fire", "ice", "lightning"] as const) {
    foe.rune = rune;
    expect(get(attackUnit(s, foe.id), foe.id).bleed).toBe(2);
  }
  foe.ward = true;
  expect(get(attackUnit(s, foe.id), foe.id)).toMatchObject({ ward: false, bleed: 1 });
  foe.ward = false;
  foe.bleed = 2;
  expect(previewAttack(s, user.id, foe.id)?.bleedHits).toBe(1);
  expect(get(attackUnit(s, foe.id), foe.id).bleed).toBe(3);
});

test("a creature takes Bleed and its own turn-start HP loss", () => {
  const { s, foe, other } = wolf();
  foe.creature = { ownerId: other.id, element: "ice", leash: 3 };
  const after = attackUnit(s, foe.id);
  expect(get(after, foe.id).bleed).toBe(2);
  const tick = tickBleed({ ...after, phase: "enemy" });
  expect(get(tick, foe.id).hp).toBe(get(after, foe.id).hp - 30);
});

test.each(["recovery", "wellspring", "tether", "bloodthirst"])("%s ends Bleed by restoring HP", id => {
  const { s, user, ally, foe } = ranger();
  user.skills = [skill(id)];
  user.bleed = 1;
  user.hp = 150;
  if (id === "recovery") user.recovery = 0.2;
  if (id === "tether") {
    ally.creature = { ownerId: user.id, element: "fire", leash: 3 };
    Object.assign(ally, at(3));
  }
  const after = get(id === "bloodthirst" ? useSkill(s, id, foe.id) : startStatuses(s), user.id);
  expect(after.hp).toBeGreaterThan(135);
  expect(after.bleed).toBeUndefined();
});

test.each(["mend", "devotion", "sacrifice", "healing_tonic", "smelling_salts", "dispel", "purify", "cleansing_fire"])(
  "%s clears every stack", id => {
    const { s, user, ally } = ranger();
    Object.assign(ally, at(3), { hp: 100, bleed: 3 });
    user.skills = id === "healing_tonic" || id === "smelling_salts" ? [] : [skill(id)];
    let result;
    if (id === "devotion") result = devotion(s, user);
    else if (id === "sacrifice") {
      user.bleed = 3;
      result = useSkill(s, id, user.id);
      expect(get(result, user.id).bleed).toBeUndefined();
    } else if (id === "mend" || id === "purify") {
      if (id === "purify") user.skills.push(skill("mend"));
      result = useSkill(s, "mend", ally.id);
    } else if (id === "dispel") result = previewDispel(s, id, ally)!.result;
    else if (id === "cleansing_fire") {
      const pending = previewArea(s, user.id, id, at(3))!.result;
      result = releasePreview(pending, get(pending, user.id))!.result;
    } else {
      user.slots = [id, null];
      if (id === "smelling_salts") Object.assign(ally, { hp: 0, downed: true });
      result = useItem(s, id, ally.id);
    }
    expect(get(result, ally.id).bleed).toBeUndefined();
    if (id !== "dispel" && id !== "cleansing_fire") expect(get(result, ally.id).hp).toBeGreaterThan(ally.hp);
  });
