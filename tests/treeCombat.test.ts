import { expect, test } from "vitest";
import { latestEvent } from "../components/latestEvent";
import { endPhase, waitUnitById, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnitById, hitResult, pushPlan } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveLeft } from "../src/engine/core/ice";
import { reachableTiles, undoMove } from "../src/engine/core/movement";
import { previewDispel, previewSkillById } from "../src/engine/core/skills";
import { pathPlan } from "../src/engine/core/spellstrike";
import { breaks } from "../src/engine/core/treeCombat";
import { prepareBattle } from "../src/translate/prepareBattle";
import { gearReason, skillsById } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function setup(level = 20) {
  const s = fieldLineup(base, 4, ["unit_fighter","unit_guard","unit_class_mage"], level,
    {unit_fighter:["attack","defense"], unit_guard:["defense","hp"]}, ["unit_fighter:knight","unit_guard:sentinel"]);
  const [knight, sentinel, mage, foe, guard, , arch] = s.units;
  Object.assign(knight, {column:4,row:5});
  Object.assign(sentinel, {column:5,row:6});
  Object.assign(foe, {column:5,row:5,facing:"left"});
  Object.assign(guard, {column:4,row:4});
  Object.assign(arch, {column:4,row:3});
  Object.assign(mage, {column:4,row:7});
  s.phase = "ally";
  s.selectedUnitId = knight.id;
  return {s, knight, sentinel, mage, foe, guard, arch};
}

test("Retaliate marks an attacker until the Knight finishes, including Wait undo", () => {
  const {s, knight, foe} = setup();
  s.phase = "enemy";
  const struck = attackUnitById(s, foe.id, knight.id);
  expect(unit(struck, knight.id).marks).toEqual([foe.id]);
  const allies = endPhase(struck);
  expect(unit(allies, knight.id).marks).toEqual([foe.id]);
  const waited = waitUnitById(allies, knight.id);
  expect(unit(waited, knight.id).marks).toBeUndefined();
  expect(unit(undoMove(waited), knight.id).marks).toEqual([foe.id]);
  expect(unit(endPhase(allies), knight.id).marks).toBeUndefined();
});

test("Skill hits, area hits and even halved spells mark their sources", () => {
  const {s, knight, guard, arch} = setup();
  s.phase = "enemy";
  const bash = previewSkillById(s, guard.id, "guard_bash", knight.id)!;
  expect(unit(bash.result, knight.id).marks).toEqual([guard.id]);
  for (const shield of [false,true]) {
    if (shield) knight.elementalShield = "fire";
    const after = unit(previewArea(s,arch.id,"flame_cross",knight)!.result, knight.id);
    expect(after.hp).toBe(knight.hp - Math.round(Math.round(1.1 * (arch.stats.magic - knight.stats.resistance))/(shield ? 2 : 1)));
    expect(after.marks).toEqual([arch.id]);
  }
});

test("Retaliate boosts both hits, adds to Stealth and applies to every Knight strike", () => {
  const {s, knight, foe} = setup();
  knight.stats.attack = 40;
  foe.stats.defense = 20;
  Object.assign(knight, {exactSpeed: 2 * foe.exactSpeed});
  expect(hitResult(knight, foe, true)).toMatchObject({damage:20,secondDamage:20});
  knight.marks = [foe.id];
  expect(hitResult(knight, foe, true)).toMatchObject({damage:25,secondDamage:25});
  for (const id of ["guarded_strike","shieldbreaker"]) {
    expect(previewSkillById(s,knight.id,id,foe.id)).toMatchObject({damage:25,retaliate:0.25,targetHpAfter:foe.hp-25});
  }
  expect(previewArea(s,knight.id,"sweep",foe)!.hits.find(h => h.hit.id === foe.id)?.damage).toBe(19);
  knight.stealth = {hidden:false,bonus:0.5};
  expect(hitResult(knight, foe, true)).toMatchObject({damage:35,secondDamage:35});
});

test("No Retaliate or Hold Fast below 16", () => {
  const {s, knight, sentinel, foe} = setup(15);
  s.phase = "enemy";
  expect(unit(attackUnitById(s,foe.id,knight.id),knight.id).marks).toBeUndefined();
  sentinel.hp = 1;
  expect(unit(attackUnitById(s,foe.id,sentinel.id),sentinel.id).hp).toBe(0);
});

const shield = {fraction:0.5,priorFacing:"left"} as const;
const cases = [
  ["Raise Shield", {shield}],
  ["Hold the Line", {shield:{...shield,holding:true}}],
  ["Guarded Strike", {shield:{...shield,strike:true}}],
  ["Confront", {confronting:{priorFacing:"left"}}],
  ["Fortify", {fortifyBonus:15}],
  ["Aegis", {aegis:14}],
] as const;

for (const [name, protection] of cases) {
  test("Shieldbreaker ignores and strips " + name, () => {
    const {s, knight, foe} = setup();
    const expected = hitResult(knight, foe).damage;
    Object.assign(foe, protection);
    expect(breaks(foe)).toEqual([name]);
    const preview = previewSkillById(s, knight.id, "shieldbreaker", foe.id)!;
    expect(preview.damage).toBe(expected);
    const after = unit(preview.result,foe.id);
    expect(after.hp).toBe(foe.hp-expected);
    expect(breaks(after)).toEqual([]);
    expect(hitResult(knight,after).damage).toBe(expected);
  });
}

test("Shieldbreaker strips only physical protections and triggers a melee burn", () => {
  const {s, knight, foe} = setup();
  const kept = {sanctuary:8, recovery:0.2, stealth:{hidden:false,bonus:0.5}, chill:1, sunderedUntil:"ally"};
  Object.assign(foe, kept);
  const expected = hitResult(knight, foe).damage;
  Object.assign(foe, ...cases.map(([,fields]) => fields), {elementalShield:"fire"});
  const preview = previewSkillById(s,knight.id,"shieldbreaker",foe.id)!;
  expect(preview.damage).toBe(expected);
  expect(gearReason(skillsById.get("shieldbreaker")!)).toBe("Needs the sword");
  const after = unit(preview.result, foe.id);
  expect(breaks(after)).toEqual([]);
  expect(after).toMatchObject(kept);
  expect(after.elementalShield).toBeUndefined();
  expect(unit(preview.result,knight.id).hp).toBeLessThan(knight.hp);
  expect(unit(preview.result,knight.id).cooldowns.shieldbreaker).toBe(2);
  expect(undoMove(preview.result)).toBe(preview.result);
});

test("Hold Fast saves a lethal ordinary blow only once", () => {
  const {s, sentinel, foe} = setup();
  s.phase = "enemy";
  sentinel.hp = 2;
  const after = attackUnitById(s,foe.id,sentinel.id);
  expect(unit(after,sentinel.id)).toMatchObject({hp:1,holdFastUsed:true});
  expect(latestEvent(after)).toContain("Hold Fast");
  expect(hitResult(foe,unit(after,sentinel.id)).defeats).toBe(true);
});

test("A follow-up can down the Sentinel after Hold Fast saves the first hit", () => {
  const {s, sentinel, foe} = setup();
  s.phase = "enemy";
  Object.assign(foe, {exactSpeed: 2 * sentinel.exactSpeed});
  sentinel.hp = 2;
  expect(hitResult(foe,sentinel,true)).toMatchObject({holdFast:true,defeats:true,targetHpAfter:0});
  const after = attackUnitById(s,foe.id,sentinel.id);
  expect(unit(after,sentinel.id)).toMatchObject({hp:0,holdFastUsed:true});
  expect(latestEvent(after)).toContain("Downed by the next hit");
});

test("Hold Fast works on a lethal area spell or friendly Sweep and on reflected damage", () => {
  const {s, sentinel, foe, knight, mage} = setup();
  sentinel.hp = 2;
  for (const [caster, skill] of [[knight,"sweep"],[mage,"flame_cross"]] as const) {
    s.selectedUnitId = caster.id;
    const preview = previewArea(s,caster.id,skill,foe)!;
    expect(preview.hits.find(h => h.hit.id === sentinel.id)).toMatchObject({holdFast:true,targetHpAfter:1});
    expect(unit(preview.result,sentinel.id)).toMatchObject({hp:1,holdFastUsed:true});
  }
  foe.elementalShield = "fire";
  const burn = previewSkillById(s,sentinel.id,"pin",foe.id)!;
  expect(unit(burn.result,sentinel.id)).toMatchObject({hp:1,holdFastUsed:true});
});

test("Pin costs the action, allows a stationary enemy attack, then ends", () => {
  const {s, sentinel, foe} = setup();
  const preview = previewSkillById(s,sentinel.id,"pin",foe.id)!;
  expect(preview.damage).toBe(Math.round(hitResult(sentinel,foe).damage * 0.75));
  expect(unit(preview.result,sentinel.id).cooldowns.pin).toBe(2);
  expect(undoMove(preview.result)).toBe(preview.result);
  const enemy = endPhase(preview.result);
  expect(unit(enemy,foe.id).pinned).toBe(true);
  expect(reachableTiles(enemy,foe.id)).toEqual([]);
  const acted = nextEnemyAction(enemy);
  expect(unit(acted,foe.id)).toMatchObject({column:foe.column,row:foe.row,hasActed:true});
  expect(unit(acted,foe.id).pinned).toBeUndefined();
  expect(acted.log.length).toBeGreaterThan(enemy.log.length);
});

test("Pin blocks movement skills, allows pushes and is harmful for Dispel", () => {
  const {s, knight, mage, foe} = setup();
  knight.pinned = true;
  knight.skills = [...knight.skills, skillsById.get("ice_illusion")!];
  expect(moveLeft(knight)).toBe(0);
  const cast = previewSkillById(s,knight.id,"ice_illusion",knight.id)!;
  expect(reachableTiles(cast.result,knight.id)).toEqual([]);
  expect(pathPlan(s,knight,skillsById.get("spellstrike")!,foe)).toBeNull();
  expect(pushPlan(s,foe,knight).blocked).toBe(false);
  s.selectedUnitId = mage.id;
  mage.skills = [...mage.skills, skillsById.get("dispel")!];
  const cleared = previewDispel(s,"dispel",knight)!;
  expect(cleared.removed).toContain("Pinned");
  expect(moveLeft(unit(cleared.result,knight.id))).toBeGreaterThan(0);
});

test("Pinned melee enemy out of range waits in place and is free next turn", () => {
  const {s, foe} = setup();
  s.phase = "enemy";
  Object.assign(foe, {column:2,row:6,pinned:true});
  const after = nextEnemyAction(s);
  expect(unit(after,foe.id)).toMatchObject({column:2,row:6,hasActed:true});
  expect(unit(after,foe.id).pinned).toBeUndefined();
  expect(after.log).toEqual(s.log);
});

test("Hold Fast can trigger on the second hit when the first is survivable", () => {
  const {s, sentinel, foe} = setup();
  s.phase = "enemy";
  Object.assign(foe,{exactSpeed:sentinel.exactSpeed*2});
  const damage = hitResult(foe,sentinel).damage;
  sentinel.hp = damage + 5;
  sentinel.maxHp = sentinel.hp * 2; // Executioner starts on the follow-up.
  expect(hitResult(foe,sentinel,true)).toMatchObject({secondDamage:Math.round(damage * 1.25),holdFast:true,targetHpAfter:1});
  const result = attackUnitById(s,foe.id,sentinel.id);
  expect(unit(result,sentinel.id)).toMatchObject({hp:1,holdFastUsed:true});
});
