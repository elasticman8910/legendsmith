import { expect, test, vi } from "vitest";
import { areaCentres, previewArea, resolveArea } from "../src/engine/core/area";
import { endPhase, type BattleUnit } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnitById, hitResult } from "../src/engine/core/combat";
import { previewSkill, previewSkillById } from "../src/engine/core/skills";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { silence, startStatuses } from "../src/engine/core/status";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { eligiblePromotions, qualifies, selectedPromotion, weaponsFor } from "../src/translate/promotions";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";
import { prepareBattle } from "../src/translate/prepareBattle";
import { at, get, skill } from "./lightningSetup";

const base = prepareBattle("the-proving-ground")!.initialState!;
const fighter = "unit_fighter";
const key = fighter + ":templar";
const focus = { [fighter]: ["attack", "resistance"] as const };

test.each([
  [fighter, "templar", "sword", 4, "sweep", "smite", 33, 11],
  ["unit_acolyte", "templar", "staff", 3, "mend", "smite", 16, 28],
  [fighter, "berserker", "sword", 4, "sweep", "reckless_strike", 33, 105],
  ["unit_monk", "berserker", "fists", 4, "recovery", "reckless_strike", 155, 28],
] as const)("%s to %s, both thresholds, weapons, inherited skills and saved choice", (id, hybrid, weapon, move, inherited, signature, a, b) => {
  const choice = id + ":" + hybrid;
  const rule = selectedPromotion(id, [choice])!;
  const needs = rule.needs;
  expect(needs.stats.map(n => n.value)).toEqual([a, b]);
  const pair = { [id]: needs.stats.map(n => n.stat) };
  const user = fieldLineup(base, 4, [id], 10, pair, [choice]).units[0];
  expect(user).toMatchObject({ weapon: { id: weapon }, stats: { move }, name: rule.name });
  expect(user.skills.map(s => s.id)).toEqual([inherited, signature]);
  expect(qualifies(needs, 9, user.stats)).toBe(false);
  for (const n of needs.stats) {
    expect(qualifies(needs, 10, { ...user.stats, [n.stat]: n.value - 1 })).toBe(false);
  }
  const other = weapon === "sword" ? "staff" : "sword";
  expect(rule.weapons).toEqual(hybrid === "templar" ? [weapon, other] : undefined);
  const weapons = rule.weapons ? { [id]: other } : {};
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_: string, v: string) => raw = v, getItem: () => raw });
  try {
    saveStandaloneLineup("the-proving-ground", [id], 20, pair, [choice], weapons);
    const saved = loadStandaloneLineup("the-proving-ground");
    const picked = eligiblePromotions(saved, 20, focusForParty(saved), base);
    expect(picked).toEqual([choice]);
    const equipped = weaponsFor(saved, picked);
    expect(equipped).toEqual(weapons);
    const again = fieldLineup(base, 4, [id], 20, pair, picked, equipped).units[0];
    expect(again.stats.move).toBe(weapons[id] === "staff" ? 3 : weapons[id] === "sword" ? 4 : move);
    expect(again.skills.map(s => s.id)).toEqual(expect.arrayContaining(hybrid === "templar"
      ? ["spell_ward", "condemn"] : ["bloodrage", "bloodthirst"]));
  } finally { vi.unstubAllGlobals(); }
});

function lab(staff = false, level = 20) {
  const s = fieldLineup(base, 4, [fighter, "unit_guard"], level, focus, [key], { [fighter]: staff ? "staff" : "sword" });
  s.phase = "ally";
  s.selectedUnitId = "fighter";
  s.units.forEach((u, i) => Object.assign(u, at(i, 9)));
  const user = Object.assign(get(s, "fighter"), at(4));
  const foe = Object.assign(get(s, "enemy_fighter"), at(5));
  const ally = get(s, "guard");
  return { s, user, foe, ally };
}

test.each([[0,-1],[0,1],[1,0],[-1,0],[-1,-1],[1,-1],[1,1],[-1,1]])("Smite direction %i,%i", (x, y) => {
  const { s, user, foe, ally } = lab();
  Object.assign(user, { exactSpeed: 100 });
  const square = (n: number) => at(4 + n*x, 5 + n*y);
  Object.assign(foe, square(1));
  Object.assign(ally, square(2));
  const cast = previewArea(s, user.id, "smite", square(1))!;
  expect(areaCentres(user, cast.skill)).toHaveLength(8);
  expect(cast.hits.map(h => h.hit)).toEqual(x && y ? [foe] : [foe, ally]);
  expect(cast.friendly).toBe(!(x && y));
  for (const hit of cast.hits) {
    expect(hit.damage).toBe(hitResult(user, hit.hit).damage);
    expect(hit.secondDamage).toBeUndefined();
    expect(get(cast.result, hit.hit.id).silencePhases).toBe(hit.friendly ? 2 : 1);
  }
  expect(get(cast.result, user.id).cooldowns.smite).toBe(2);
  expect(undoMove(cast.result)).toBe(cast.result);
});

test("staff stops on the first body, including an ally, and clips at the board edge", () => {
  const { s, user, ally, foe } = lab(true);
  Object.assign(foe, at(6));
  const aim = () => previewArea(s, user.id, "smite", at(5))!;
  expect(aim().hits[0].damage).toBe(hitResult(user, foe).damage);
  Object.assign(ally, at(5));
  expect(aim().hits.map(h => h.hit)).toEqual([ally]);
  Object.assign(user, at(8));
  expect(previewArea(s, user.id, "smite", at(9))!.hits).toHaveLength(0);
});

test.each([false, true])("Smite interrupts a channel, persists through the enemy phase and respects the rune, staff %s", staff => {
  const { s, user } = lab(staff);
  const mage = Object.assign(get(s, "enemy_mage"), at(4, 4));
  const channeling = beginChannel({ ...s, phase: "enemy" }, mage.id, "archmage_firestorm", { kind: "unit", unitId: user.id });
  expect(get(channeling, mage.id).channel).toBeTruthy();
  const cast = () => previewArea({ ...channeling, phase: "ally" }, user.id, "smite", mage)!.result;
  expect(get(cast(), mage.id).channel).toBeUndefined();
  const enemy = endPhase(cast());
  expect(get(enemy, mage.id).silencePhases).toBe(1);
  expect(get(endPhase(enemy), mage.id).silencePhases).toBeUndefined();
  get(channeling, mage.id).rune = "lightning";
  expect(get(cast(), mage.id).channel).toBeTruthy();
});

test.each([true,false])("Smite is directional when Blinded, shortened when Dazzled and stopped by rubble, staff %s", staff => {
  const { s, user, foe } = lab(staff);
  Object.assign(foe, at(6));
  const aim = () => previewArea(s, user.id, "smite", at(5))!;
  s.rubble = [{ ...at(5), stacks: 2, ownerId: foe.id }];
  expect(aim().hits).toHaveLength(0);
  expect(aim().result.rubble![0].stacks).toBe(staff ? 2 : 1);
  s.rubble = [];
  user.dazzled = 1;
  user.blinded = true;
  expect(aim().hits).toHaveLength(0);
  expect(areaCentres(user, aim().skill)).toHaveLength(4);
  Object.assign(foe, at(5));
  expect(aim().hits[0].silenced).toBe(true);
});

test.each(["fire","ice","lightning"] as const)("%s answers Smite by distance and damage type", element => {
  for (const staff of [false, true]) for (const near of [false, true]) {
    const { s, user, foe } = lab(staff);
    Object.assign(foe, at(near ? 5 : 6), { elementalShield: element });
    const hit = previewArea(s, user.id, "smite", at(5))!.hits[0];
    expect(!!hit.answered).toBe(element === "fire" ? near : element === "ice" ? !staff : !near);
    expect(hit.silenced).toBe(true);
  }
});

test.each([false, true])("Condemn counts each stack and harmful effect once up to three, staff %s", staff => {
  const { s, user, foe } = lab(staff);
  Object.assign(foe, at(6), { hp: 400, maxHp: 400 });
  const aim = () => previewSkill(s, "condemn", foe.id);
  expect(!!aim()).toBe(staff);
  if (!staff) Object.assign(foe, at(5));
  for (let n = 0; n <= 4; n++) {
    foe.chill = Math.min(2, n);
    foe.pinned = n > 2 ? true : undefined;
    foe.silencePhases = n > 3 ? 1 : undefined;
    const cast = aim()!;
    expect(cast.damage).toBe(Math.round(hitResult(user, foe).damage * (1 + Math.min(n,3) / 2)));
    const target = get(cast.result, foe.id);
    expect([target.chill, target.pinned, target.silencePhases]).toEqual([foe.chill, foe.pinned, foe.silencePhases]);
    expect(get(cast.result, user.id).cooldowns.condemn).toBe(2);
    expect(undoMove(cast.result)).toBe(cast.result);
  }
});

test("Spell Ward halves the first allied spell and prevents its status, then refills only at turn start", () => {
  const { s, user, ally } = lab();
  expect(lab(false, 15).user.ward).toBeUndefined();
  Object.assign(ally, at(3), { stats: { ...ally.stats, magic: 44 } });
  user.chill = 1;
  const cast = (target: BattleUnit) => resolveArea({ ...s, units: s.units.map(u => u === user ? target : u) },
    ally, skill("lightning_bolt"), user, false);
  const first = cast(user);
  const spent = get(first.result, user.id);
  expect(spent).toMatchObject({ ward: false, chill: 1 });
  expect(spent.dazzled).toBeUndefined();
  const second = cast(spent);
  expect(first.hits[0].damage).toBe(Math.round(second.hits[0].damage / 2));
  expect(get(second.result, user.id).dazzled).toBe(1);
  expect(get(startStatuses(second.result), user.id).ward).toBe(true);
});

test("a plain staff leaves the ward, an imbued hit or Silence spends it without curing", () => {
  const { s, user, foe } = lab();
  Object.assign(foe, { attackType: "magic" });
  user.pinned = true;
  const hit = () => get(attackUnitById({ ...s, phase: "enemy" }, foe.id, user.id), user.id);
  expect(hit().ward).toBe(true);
  foe.imbue = "ice";
  expect(hit()).toMatchObject({ ward: false, pinned: true });
  expect(hit().chill).toBeUndefined();
  const blocked = silence({ ...s, phase: "enemy" }, foe.id, user.id);
  expect(get(blocked, user.id).ward).toBe(false);
  expect(get(blocked, user.id).silencePhases).toBeUndefined();
  expect(get(silence(blocked, foe.id, user.id), user.id).silencePhases).toBe(1);
});

test("an enemy illusion spends the ward on entry, and move Undo restores it", () => {
  const { s, user, foe } = lab();
  foe.illusion = at(3);
  const moved = moveUnit(s, 1, 5);
  expect(get(moved, user.id)).toMatchObject({ column: 1, ward: false });
  expect(get(moved, user.id).chill).toBeUndefined();
  expect(get(undoMove(moved), user.id).ward).toBe(true);
});

test.each(["pin", "sunder"])("%s spends the ward while its physical damage lands", id => {
  const { s, foe, user } = lab();
  foe.skills = [skill(id)];
  const cast = previewSkillById({ ...s, phase: "enemy" }, foe.id, id, user.id)!;
  const target = get(cast.result, user.id);
  expect(target.hp).toBe(user.hp - cast.damage);
  expect(target.ward).toBe(false);
  expect(target.pinned).toBeUndefined();
  expect(target.sunderedUntil).toBeUndefined();
});

test("staff Smite spends just one ward to halve damage and keep Silence off", () => {
  const { s, foe, user } = lab(true);
  const regular = previewArea(s, user.id, "smite", foe)!.hits[0];
  foe.ward = true;
  const cast = previewArea(s, user.id, "smite", foe)!;
  expect(cast.hits[0]).toMatchObject({ damage: Math.round(regular.damage / 2), warded: true });
  expect(get(cast.result, foe.id).silencePhases).toBeUndefined();
  expect(get(cast.result, foe.id).ward).toBe(false);
});

test("Conduct and an elemental shield answer can each spend a ward", () => {
  const { s, user, foe, ally } = lab();
  Object.assign(ally, at(5,6));
  foe.chill = 1;
  const bolt = resolveArea(s, ally, skill("lightning_bolt"), at(6,6), false);
  expect(get(bolt.result, user.id).ward).toBe(true);
  const zap = resolveArea(s, ally, skill("arc"), at(5), false);
  expect(get(zap.result, user.id).ward).toBe(false);
  expect(get(zap.result, user.id).chill).toBeUndefined();
  foe.elementalShield = "ice";
  const result = attackUnitById(s, user.id, foe.id);
  expect(get(result, user.id).ward).toBe(false);
  expect(get(result, user.id).chill).toBeUndefined();
});
