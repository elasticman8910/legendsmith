import { expect, test } from "vitest";
import { previewArea } from "../src/engine/core/area";
import { endPhase } from "../src/engine/core/battleState";
import { attackUnitById, previewAttack } from "../src/engine/core/combat";
import { previewDispel, previewSkill, skillStatus, useSkill } from "../src/engine/core/skills";
import { activeEffects, startStatuses } from "../src/engine/core/status";
import { fieldLineup } from "../src/translate/standaloneParty";
import { prepareBattle } from "../src/translate/prepareBattle";
import { at, get, skill } from "./lightningSetup";

function lab(level = 20) {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const s = fieldLineup(base, 4, ["unit_fighter", "unit_class_mage", "unit_scout", "unit_monk"], level,
    { unit_monk: ["hp", "resistance"] }, ["unit_monk:warden"]);
  s.phase = "ally";
  s.selectedUnitId = "unit_monk";
  s.units.forEach((u, i) => Object.assign(u, at(i,9)));
  const user = Object.assign(get(s, "unit_monk"), at(4));
  const ally = Object.assign(get(s, "fighter"), at(6));
  const foe = Object.assign(get(s, "enemy_fighter"), at(7), { exactSpeed: 1 });
  foe.stats = { ...foe.stats, attack: ally.stats.defense + 35 };
  const linked = useSkill(s, "lifelink", ally.id);
  return { s, user, ally, foe, linked };
}

test("Lifelink is other-only, in range two, committed, replaceable and expires after the enemy phase", () => {
  const { s, user, ally, foe, linked } = lab();
  expect(previewSkill(s, "lifelink", user.id)).toBeNull();
  expect(previewSkill(s, "lifelink", foe.id)).toBeNull();
  expect(previewSkill(s, "lifelink", "scout")).toBeNull();
  expect(get(linked, user.id)).toMatchObject({ hasAttacked: true, cooldowns: { lifelink: 1 } });
  expect(linked.undoableUnitId).toBeNull();
  const enemy = endPhase(linked);
  expect(get(enemy, ally.id).lifelink).toBe(user.id);
  expect(get(endPhase(enemy), ally.id).lifelink).toBeUndefined();
  get(linked, user.id).cooldowns = {};
  get(linked, user.id).hasAttacked = false;
  Object.assign(get(linked, "scout"), at(3));
  const changed = useSkill(linked, "lifelink", "scout");
  expect(get(changed, ally.id).lifelink).toBeUndefined();
  expect(get(changed, "scout").lifelink).toBe(user.id);
});

test("Lifelink splits odd hits after defense. Its share bypasses all protections and does not trigger healing", () => {
  const { user, ally, foe, linked } = lab();
  const w = get(linked, user.id);
  Object.assign(w, { elementalShield: "ice", ward: true, aegis: 99, skills: [...w.skills, skill("retaliate")] });
  linked.phase = "enemy";
  const hit = previewAttack(linked, foe.id, ally.id)!;
  expect(hit).toMatchObject({ damage: 18, shared: { damage: 17, name: "Warden" } });
  const result = attackUnitById(linked, foe.id, ally.id);
  expect(get(result, user.id)).toMatchObject({ hp: user.hp - 17, elementalShield: "ice", ward: true });
  expect(get(result, user.id).marks).toBeUndefined();
  expect(get(result, ally.id).hp).toBe(ally.hp - 18);
  expect(get(result, foe.id).hp).toBe(foe.hp);
});

test.each([true, false])("split each hit separately, Warden falls on first hit = %s", falls => {
  const { user, ally, foe, linked } = lab();
  linked.phase = "enemy";
  Object.assign(get(linked, foe.id), { exactSpeed: 100 });
  if (falls) get(linked, user.id).hp = 16;
  get(linked, ally.id).hp = falls ? 34 : 60;
  // Isolate the two shares from the Slayer’s low-HP damage bonus.
  get(linked, foe.id).skills = foe.skills.filter(k => k.id !== "executioner");
  const preview = previewAttack(linked, foe.id, ally.id)!;
  expect(preview).toMatchObject({ damage: 18, secondDamage: falls ? 35 : 18 });
  const result = attackUnitById(linked, foe.id, ally.id);
  expect(get(result, user.id).hp).toBe(falls ? 0 : user.hp - 34);
  expect(get(result, ally.id).hp).toBe(falls ? 0 : 24);
  expect(get(result, ally.id).lifelink).toBe(falls ? undefined : user.id);
});

test("a direct hit heals the linked ally, rounded down and capped", () => {
  const { user, ally, foe, linked } = lab();
  linked.phase = "enemy";
  Object.assign(foe, at(3), { stats: { ...foe.stats, attack: user.stats.defense + 35 } });
  for (const missing of [7, 30]) {
    get(linked, ally.id).hp = ally.maxHp - missing;
    const result = attackUnitById(linked, foe.id, user.id);
    expect(get(result, ally.id).hp).toBe(Math.min(ally.maxHp, ally.maxHp - missing + 17));
  }
});

test("friendly Fire in an area splits and a dispelled link stops sharing", () => {
  const { user, ally, linked } = lab();
  linked.selectedUnitId = "mage";
  Object.assign(get(linked, "mage"), at(6,7));
  const p = previewArea(linked, "mage", "flame_cross", ally)!;
  const hit = p.hits.find(h => h.hit.id === ally.id)!;
  expect(hit.shared!.damage).toBe(Math.floor((get(linked, "mage").stats.magic - ally.stats.resistance) / 2));
  expect(get(p.result,user.id).hp).toBe(user.hp - hit.shared!.damage);
  const sage = get(linked, "enemy_mage");
  Object.assign(sage, at(7,6), { skills: [skill("dispel")] });
  linked.phase = "enemy";
  linked.selectedUnitId = sage.id;
  expect(get(previewDispel(linked, "dispel", ally)!.result, ally.id).lifelink).toBeUndefined();
});

test("a linked Berserker spends its own HP", () => {
  const { user, ally, foe, linked } = lab();
  get(linked, ally.id).skills = [skill("reckless_strike")];
  linked.selectedUnitId = ally.id;
  const result = useSkill(linked, "reckless_strike", foe.id);
  expect(get(result, ally.id).hp).toBe(ally.hp - Math.ceil(ally.maxHp / 4));
  expect(get(result, user.id).hp).toBe(user.hp);
});

test.each([[16,0,8],[25,0,13],[16,10,13]])("Wellspring with Resistance %i and bonus %i", (resistance, sanctuary, heal) => {
  const { s, user } = lab();
  Object.assign(user, { hp: 25, maxHp: 100, sanctuary, stats: { ...user.stats, resistance } });
  const start = startStatuses(s);
  expect(get(start, user.id).hp).toBe(25 + heal);
  expect(start.log.at(-1)).toMatchObject({ type: "wellspring", healed: heal });
  user.hp = 99;
  expect(get(startStatuses(s), user.id).hp).toBe(100);
  Object.assign(user, { hp: 0, downed: true });
  expect(get(startStatuses(s), user.id).hp).toBe(0);
  expect(lab(10).user.skills.some(sk => sk.id === "wellspring")).toBe(false);
});

test("Sacrifice pays once, clears every harmful effect and heals adjacent standing allies only", () => {
  const { s, user, ally } = lab();
  const near = Object.assign(get(s, "mage"), at(4,4));
  const other = Object.assign(get(s, "scout"), at(3));
  Object.assign(user, { hp: 81, maxHp: 101, pinned: true, chill: 2, sunderedUntil: "enemy",
    recovery: .25, judgment: 0, skills: [...user.skills, skill("devotion")] });
  Object.assign(near, { chill: 3, pinned: true, silencePhases: 1, dazzled: 2, blinded: true, sunderedUntil: "enemy", aegis: 4, hp: 10 });
  other.hp -= 3;
  ally.hp = 20;
  ally.chill = 1;
  const p = previewSkill(s, "sacrifice", user.id)!;
  expect(p).toMatchObject({ support: { cost: 21 } });
  expect(get(p.result, user.id)).toMatchObject({ hp: 60, cooldowns: { sacrifice: 2 }, judgment: 0 });
  for (const id of [user.id,near.id]) expect(activeEffects(get(p.result, id),"harmful")).toEqual([]);
  expect(get(p.result, near.id)).toMatchObject({ hp: 31, aegis: 4 });
  expect(get(p.result, other.id).hp).toBe(other.maxHp);
  expect(get(p.result, ally.id)).toMatchObject({ hp: 20, chill: 1 });
  expect(p.result.undoableUnitId).toBeNull();
});

test("Sacrifice can cleanse the Warden alone but cannot cost the last HP", () => {
  const { s, user } = lab();
  const cost = Math.ceil(user.maxHp / 5);
  user.pinned = true;
  user.hp = cost;
  expect(skillStatus(s,user,skill("sacrifice"))).toBe("Not enough HP");
  expect(previewSkill(s,"sacrifice",user.id)).toBeNull();
  user.hp++;
  const after = get(useSkill(s, "sacrifice",user.id),user.id);
  expect(after.hp).toBe(1);
  expect(after.pinned).toBeUndefined();
});

test("the Warden can fall from the first share while the other ally survives the follow-up", () => {
  const { user, ally, foe, linked } = lab();
  linked.phase = "enemy";
  Object.assign(foe, { exactSpeed: 100 });
  get(linked, user.id).hp = 1;
  const result = attackUnitById(linked, foe.id, ally.id);
  expect(get(result, user.id).downed).toBe(true);
  expect(get(result, ally.id).hp).toBe(ally.hp - 18 - 35);
  expect(get(result, ally.id).lifelink).toBeUndefined();
});

test("a hostile area spell can hit both ends, sharing only the ally's hit", () => {
  const { user, ally, linked } = lab();
  const mage = Object.assign(get(linked, "enemy_mage"), at(5, 3));
  linked.phase = "enemy";
  const p = previewArea(linked, mage.id, "flame_cross", at(5))!;
  const focused = Math.round((mage.stats.magic - ally.stats.resistance) * 1.2);
  const share = Math.floor(focused / 2);
  const direct = Math.round((mage.stats.magic - user.stats.resistance) * 1.2);
  expect(get(p.result, user.id).hp).toBe(user.hp - share - direct);
  expect(get(p.result, ally.id).hp).toBe(Math.min(ally.hp, ally.hp - (focused - share) + Math.floor(direct / 2)));
});
