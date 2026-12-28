import { priorityAction } from "./priorityAction";
import { expect, test } from "vitest";
import { fieldLineup } from "../src/translate/standaloneParty";
import { base } from "./outriderSetup";
import { get, at, skill } from "./lightningSetup";
import { areaHits, previewArea } from "../src/engine/core/area";
import { advanceChannels, channelMarks, releasePreview, beginChannel } from "../src/engine/core/channel";
import { attackOptions, attackUnitById, effectiveResistance, hitResult } from "../src/engine/core/combat";
import { damagingAims, skillOptions, skillStatus, useSkill, previewDispel, previewSkill } from "../src/engine/core/skills";
import { activeEffects, startStatuses, silence } from "../src/engine/core/status";
import { moveUnit } from "../src/engine/core/movement";
import { effectCount } from "../src/engine/core/hybridStrikes";
import { statusEffects } from "../src/engine/core/statusEffects";
import { endPhase, waitUnitById, type BattleState } from "../src/engine/core/battleState";

const priestId = "unit_acolyte";
const party = ["unit_class_mage", "unit_guard", priestId, "unit_scout"];
const storm = "archmage_firestorm";

function lab(selected = "mage", level = 20) {
  const s = fieldLineup(base, 4, party, level, {}, party);
  s.phase = "ally";
  s.selectedUnitId = selected;
  s.units.forEach((u, i) => Object.assign(u, at(i, 9)));
  const mage = get(s, "mage"), guard = get(s, "guard"), priest = get(s, priestId);
  const foe = get(s, "enemy_fighter"), other = get(s, "enemy_guard");
  Object.assign(get(s, selected), at(4, 7));
  Object.assign(foe, at(4, 3));
  return { s, mage, guard, priest, foe, other };
}

test.each(["flame_cross", storm])("Focus on a square scales every %s hit with the enemy count", id => {
  const { s, mage, guard, foe, other } = lab();
  Object.assign(guard, at(4, 4));
  const plain = { ...mage, skills: mage.skills.filter(a => a.id !== "focus") };
  for (let n = 1; n <= 3; n++) {
    if (n === 2) Object.assign(other, at(3, 3));
    if (n === 3) Object.assign(get(s, "enemy_monk"), at(5, 3));
    const hits = previewArea(s, mage.id, id, foe)!.hits;
    const normal = areaHits(s, plain, skill(id), foe);
    expect(hits).toHaveLength(n + 1);
    expect(hits.some(h => h.friendly)).toBe(true);
    hits.forEach((h, i) => {
      expect(h.focus).toBe("Focus +" + n * 10 + "%");
      expect(h.damage).toBe(Math.round(normal[i].damage * (1 + n / 10)));
    });
  }
  expect(hitResult(mage, foe)).toEqual(hitResult(plain, foe));
});

test("Firestorm recalculates Focus at impact and follows the lock", () => {
  const { s, mage, guard, foe } = lab();
  const pending = previewArea(s, mage.id, storm, foe, foe.id)!;
  const normal = areaHits(s, { ...mage, skills: [] }, skill(storm), foe)[0].damage;
  expect(pending.hits[0]).toMatchObject({ focus: "Focus ×2", damage: normal * 2 });
  const state = pending.result;
  Object.assign(get(state, foe.id), at(5, 4));
  Object.assign(get(state, guard.id), at(6, 4));
  const release = () => releasePreview(state, get(state, mage.id))!;
  expect(release().hits).toHaveLength(2);
  expect(release().hits.find(h => h.hit.id === foe.id)!.damage).toBe(normal);
  expect(release().hits[0].focus).toBeUndefined();
  Object.assign(get(state, guard.id), at(0, 9));
  expect(release().hits[0].damage).toBe(normal * 2);
});

test("Summons, beasts and free horses count for Focus, rubble, illusions and covered horses do not", () => {
  const { s, mage, foe, other } = lab();
  s.rubble = [{ ...at(4, 2), ownerId: mage.id, stacks: 1 }];
  mage.illusion = at(3, 3);
  const hits = () => areaHits(s, mage, skill(storm), foe);
  expect(hits()[0].focus).toBe("Focus +10%");
  Object.assign(other, at(5, 3), { creature: { ownerId: foe.id, element: "ice", leash: 3 } });
  get(s, "enemy_scout").companion = { kind: "wolf", ownerId: foe.id };
  Object.assign(get(s, "enemy_scout"), at(4, 4));
  const horse = get(s, "enemy_monk");
  horse.companion = { kind: "horse", ownerId: foe.id, mountOnly: true };
  Object.assign(horse, at(6, 3));
  expect(hits()[0].focus).toBe("Focus +40%");
  horse.companion.coveredBy = foe.id;
  expect(hits()[0].focus).toBe("Focus +30%");
});

test("Hex at range four strips helpful effects before halving, expires on the Archmage phase and counts for Condemn", () => {
  const { s, mage, foe } = lab();
  Object.assign(foe, { stats: { ...foe.stats, resistance: 15 }, fortifyBonus: 5, sanctuary: 8, aegis: 12,
    aegisSources: { guard: 12 }, elementalShield: "ice", imbue: "fire", iced: true,
    lifelink: "enemy_guard", haste: { base: 10, bonus: 5 }, stealth: { hidden: false, bonus: .5 } });
  const p = previewSkill(s, "hex", foe.id)!;
  const target = get(p.result, foe.id);
  expect(activeEffects(foe, "helpful")).toHaveLength(statusEffects.filter(e => e.disposition === "helpful").length);
  expect(activeEffects(target, "helpful")).toHaveLength(0);
  expect(target.hp).toBe(foe.hp);
  expect(effectiveResistance(target)).toBe(8);
  expect(hitResult(mage, target).damage).toBeGreaterThan(hitResult(mage, foe).damage);
  expect(effectCount(target, 3)).toBe(1);
  expect(get(p.result, mage.id).cooldowns.hex).toBe(2);
  const next = startStatuses({ ...p.result, phase: "enemy" });
  expect(effectiveResistance(get(next, foe.id))).toBe(8);
  expect(effectiveResistance(get(startStatuses({ ...next, phase: "ally" }), foe.id))).toBe(15);
  foe.row--;
  expect(previewSkill(s, "hex", foe.id)).toBeNull();
});

test("Spell Ward blocks the Hexed status and consumes one ward", () => {
  const { s, foe } = lab();
  foe.ward = true;
  const target = get(useSkill(s, "hex", foe.id), foe.id);
  expect(target.ward).toBe(false);
  expect(target.hexedUntil).toBeUndefined();
});

test.each(["dispel", "sacrifice"])("%s clears Hexed and Challenged", id => {
  const { s, mage, guard } = lab();
  Object.assign(guard, at(4, 6), { hexedUntil: "enemy", challenged: "enemy_guard" });
  mage.skills.push(skill(id));
  const result = id === "dispel" ? previewDispel(s, id, guard)!.result : useSkill(s, id, mage.id);
  expect(activeEffects(get(result, guard.id), "harmful")).toHaveLength(0);
});

test.each(["guard_bash", "kick", "charge", "shove", "finish"])("Stalwart blocks %s displacement after damage", action => {
  const { s, guard, other } = lab("guard");
  Object.assign(other, at(4, 6), { skills: [skill("stalwart")] });
  const id = ["shove", "finish"].includes(action) ? "bull_rush" : action;
  if (id !== "guard_bash") guard.skills.push(skill(id));
  const result = skill(id).area ? previewArea(s, guard.id, id, action === "shove" ? at(4, 5) : other)!.result
    : useSkill(s, id, other.id);
  expect(get(result, other.id).hp).toBeLessThan(other.hp);
  expect(get(result, other.id)).toMatchObject(at(4, 6));
  expect(get(result, guard.id)).toMatchObject(at(4, 7));
});

test("Stalwart halves only the follow-up", () => {
  const { guard, foe } = lab();
  const fast = { ...foe, exactSpeed: guard.exactSpeed * 2, stats: { ...foe.stats, attack: guard.stats.defense + 11 } };
  const plain = hitResult(fast, { ...guard, skills: [] }, true);
  expect(plain.secondDamage).toBe(11);
  expect(hitResult(fast, guard, true)).toMatchObject({ damage: plain.damage, secondDamage: 6 });
});

test("Challenge respects radius and wards, lasts across the enemy phase and ends when the Guardian falls", () => {
  const { s, guard, foe, other } = lab("guard");
  Object.assign(foe, at(3, 6));
  Object.assign(other, at(5, 7), { ward: true });
  const far = Object.assign(get(s, "enemy_monk"), at(4, 4));
  const result = previewArea(s, guard.id, "challenge", guard)!.result;
  expect(get(result, guard.id).cooldowns.challenge).toBe(2);
  expect(get(result, other.id).ward).toBe(false);
  expect(get(result, other.id).challenged).toBeUndefined();
  expect(get(result, far.id).challenged).toBeUndefined();
  const turn = startStatuses({ ...result, phase: "enemy" });
  expect(get(turn, foe.id).challenged).toBe(guard.id);
  expect(get(startStatuses({ ...turn, phase: "ally" }), foe.id).challenged).toBeUndefined();
  Object.assign(get(turn, foe.id), at(4, 6));
  get(turn, guard.id).hp = 1;
  const down = attackUnitById(turn, foe.id, guard.id);
  expect(get(down, guard.id).downed).toBe(true);
  expect(get(down, foe.id).challenged).toBeUndefined();
});

test("A challenged enemy cannot attack a substitute, can move, and can heal", () => {
  const { s, guard, foe, mage, other } = lab("guard");
  s.phase = "enemy";
  Object.assign(foe, at(1, 1), { challenged: guard.id });
  Object.assign(mage, at(2, 1));
  expect(attackOptions(s, foe.id)).toEqual([]);
  const moved = priorityAction(s);
  expect(get(moved, foe.id)).not.toMatchObject(at(1, 1));
  expect(get(moved, mage.id).hp).toBe(mage.hp);
  Object.assign(other, at(1, 2), { hp: 1 });
  foe.skills.push(skill("mend"));
  expect(get(priorityAction(s), other.id).hp).toBeGreaterThan(1);
  Object.assign(foe, at(4, 6));
  expect(get(priorityAction(s), guard.id).hp).toBeLessThan(guard.hp);
});

test("Enemy area casts and countdowns must include the Guardian when started", () => {
  const { s, guard, mage } = lab("guard");
  const caster = get(s, "enemy_mage");
  s.phase = "enemy";
  Object.assign(caster, at(4, 4), { challenged: guard.id });
  Object.assign(mage, at(2, 4));
  for (const id of ["flame_cross", storm]) {
    expect(previewArea(s, caster.id, id, mage)).toBeNull();
    expect(previewArea(s, caster.id, id, at(4, 6))).toBeTruthy();
  }
  expect(beginChannel(s, caster.id, storm, { kind: "unit", unitId: mage.id })).toBe(s);
});

test.each([15, 16, 20])("Blessing changes only Mend reach at level %i", level => {
  const { s, priest, guard, mage } = lab(priestId, level);
  Object.assign(mage, at(4, 6));
  s.rubble = [{ ...at(4, 5), ownerId: priest.id, stacks: 1 }];
  guard.hp--;
  for (let range = 1; range <= 4; range++) {
    Object.assign(guard, at(4, 7 - range));
    expect(skillOptions(s, priestId, "mend").some(o => o.hit === guard)).toBe(range <= (level < 16 ? 1 : 3));
  }
});

function pray(s: BattleState) {
  return previewArea(s, priestId, "prayer", get(s, priestId))!.result;
}

test.each([1, 100])("Prayer always starts at four at Speed %i and uses normal countdown ticks", exactSpeed => {
  const { s, priest } = lab(priestId);
  Object.assign(priest, { exactSpeed });
  let active = pray(s);
  expect(get(active, priestId).cooldowns.prayer).toBe(2);
  for (let remaining = 4; remaining > 0; remaining--) {
    expect(get(active, priestId).channel?.remaining).toBe(remaining);
    active = advanceChannels({ ...active, phase: "enemy" }, "enemy_guard");
  }
  expect(get(active, priestId).channel).toBeUndefined();
  expect(active.log.at(-1)).toMatchObject({ type: "cast", skill: "Prayer", released: true });
});

test("Prayer heals and cleanses each side and the caster, skipping downed units", () => {
  const { s, priest, mage, guard, foe } = lab(priestId);
  Object.assign(mage, at(5, 7));
  Object.assign(foe, at(4, 5));
  Object.assign(guard, at(3, 7), { hp: 0, downed: true });
  const pending = pray(s);
  for (const unit of [mage, foe, priest]) {
    Object.assign(get(pending, unit.id), { hp: unit.maxHp - 50, silencePhases: 1, sunderedUntil: "enemy",
      pinned: true, dazzled: 1, blinded: true, bleed: 2, chill: 3, hexedUntil: "enemy", challenged: "guard" });
  }
  const p = releasePreview(pending, get(pending, priest.id))!;
  expect(p.hits).toHaveLength(3);
  for (const unit of [mage, foe, priest]) {
    const next = get(p.result, unit.id);
    expect(next.hp).toBe(Math.min(next.maxHp, unit.maxHp - 50 + priest.stats.magic));
    expect(activeEffects(next, "harmful")).toHaveLength(0);
  }
  expect(get(p.result, guard.id).hp).toBe(0);
});

test("Prayer follows a move and releases when the Priest ends its next turn", () => {
  const { s, priest, mage } = lab(priestId);
  Object.assign(mage, at(7, 7), { hp: 1 });
  const pending = pray(s);
  const moved = moveUnit(pending, 5, 7);
  expect(channelMarks(moved)[0].centre).toEqual(at(5, 7));
  const enemy = endPhase(moved);
  enemy.units.filter(u => u.faction === "enemy").slice(1).forEach(u => { u.hasActed = true; });
  const next = endPhase(enemy);
  expect(get(next, priest.id).channel?.remaining).toBe(3);
  const release = waitUnitById(next, priest.id);
  expect(get(release, mage.id).hp).toBe(1 + priest.stats.magic);
});

test("Silence interrupts Prayer and Time Slip can release it immediately", () => {
  const { s, mage, priest } = lab(priestId);
  mage.skills.push(skill("time_slip"));
  Object.assign(mage, at(5, 7), { hp: 1 });
  const pending = pray(s);
  expect(get(silence(pending, "enemy_mage", priest.id), priest.id).channel).toBeUndefined();
  const early = useSkill({ ...pending, selectedUnitId: mage.id }, "time_slip", priest.id);
  expect(get(early, priest.id).channel).toBeUndefined();
  expect(get(early, mage.id).hp).toBe(1 + priest.stats.magic);
});

test("an enemy Challenge limits the player's attack, skill buttons, marks and cast", () => {
  const { s, mage, guard, foe, other } = lab();
  Object.assign(other, at(4, 6));
  Object.assign(foe, at(3, 7));
  Object.assign(guard, at(2, 7));
  const cast = previewArea({ ...s, phase: "enemy" }, other.id, "challenge", other)!;
  const turn: BattleState = { ...cast.result, phase: "ally", selectedUnitId: mage.id };
  const caster = get(turn, mage.id);
  expect(caster.challenged).toBe(other.id);
  expect(attackOptions(turn, mage.id).map(o => o.hit.id)).toEqual([other.id]);
  expect(attackUnitById(turn, mage.id, foe.id)).toBe(turn);
  const cross = skill("flame_cross");
  const aims = damagingAims(turn, caster, cross);
  expect(aims).toContainEqual(at(4, 5));
  expect(aims).not.toContainEqual(at(3, 7));
  expect(previewArea(turn, mage.id, cross.id, foe)).toBeNull();
  expect(beginChannel(turn, mage.id, storm, { kind: "area", centre: at(2, 7) })).toBe(turn);
  Object.assign(caster, at(9, 0));
  expect(skillStatus(turn, caster, cross)).toBe("Challenged");
});
