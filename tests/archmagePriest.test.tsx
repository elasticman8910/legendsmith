import { priorityAction } from "./priorityAction";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import AreaPanel from "../components/AreaPanel";
import { AreaHits } from "../components/AreaHits";
import { ShieldChoice } from "../components/Shield";
import { UnitDetails } from "../components/UnitDetails";
import { endPhase, waitUnitById, type BattleState } from "../src/engine/core/battleState";
import { beginChannel, channelMarks } from "../src/engine/core/channel";
import { previewArea } from "../src/engine/core/area";
import { attackUnitById, effectiveResistance, hitResult } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnitById, undoMove } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useSkill } from "../src/engine/core/skills";
import { silence } from "../src/engine/core/status";
import { starts } from "../src/engine/scene/skillClip";
import { classLabel } from "../src/engine/scene/token";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions } from "../src/translate/promotions";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";
import { presentations } from "../src/translate/skillRegistry";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = ["unit_guard", "unit_scout", "unit_class_mage", "unit_acolyte"];
const priest = "unit_acolyte";
const spell = "archmage_firestorm";
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const tile = (column: number, row: number) => ({ column, row });
const lab = () => fieldLineup(base, 4, team, 10, {}, team);
const cast = (s: BattleState, id: string, skill: string) => useSkill({...s, selectedUnitId:id},skill,id);

test("both needs, variant focus, grants and letters for all four casters", () => {
  const promotions = ["unit_class_mage",priest,"unit_mage_speed","unit_acolyte_magic"];
  const focus = focusForParty();
  expect(eligiblePromotions({promotions},5,focus,base)).toEqual([]);
  expect(eligiblePromotions({promotions},10,focus,base)).toEqual(promotions.slice(0,2));
  focus.unit_mage_speed = ["magic"];
  focus.unit_acolyte_magic = ["resistance"];
  expect(eligiblePromotions({promotions},10,focus,base)).toEqual(promotions);
  const s = fieldLineup(base,4,promotions,10,focus,promotions);
  expect(s.units.slice(0,4).map(u => [u.name,classLabel(u.rosterRef,u.name,u.promotedLetters),u.skills.map(s => s.id)]))
    .toEqual([["Archmage","AR",["flame_cross",spell]],["Speed Archmage","ARs",["flame_cross",spell]],
      ["Priest","PR",["mend","sanctuary"]],["Magic Priest","PRm",["mend","sanctuary"]]]);
  expect(unit(s,"enemy_mage").name).toBe("Enemy Archmage");
});

test("touching Guardians cannot amplify Fortify and the card explains both choices", () => {
  const s = lab();
  const guard = unit(s,"guard");
  s.units.push({...guard,id:"second",...tile(3,8)});
  const first = cast(s,guard.id,"fortify");
  expect(unit(first,"second").fortifyBonus).toBe(9);
  const second = cast(first,"second","fortify");
  expect(unit(second,"guard").fortifyBonus).toBe(9);
  expect(unit(second,"second").fortifyBonus).toBe(9);
  const html = renderToStaticMarkup(<ShieldChoice unit={guard} aim={vi.fn()} wait={vi.fn()} cancel={vi.fn()} />);
  expect(html).toContain("Both halve front physical hits. Hold also stops enemies.");
});

test("Sanctuary covers only touching allies at cast, moves with them, blocks Mend and expires", () => {
  const s = lab();
  const p = unit(s,priest);
  Object.assign(p,tile(4,4));
  Object.assign(unit(s,"mage"),tile(4,3));
  Object.assign(unit(s,"scout"),tile(3,5));
  Object.assign(unit(s,"enemy_guard"),tile(5,4));
  const protectedParty = cast(s,priest,"sanctuary");
  expect(protectedParty.units.filter(u => u.sanctuary).map(u => u.id)).toEqual(["mage",priest]);
  expect(unit(protectedParty,priest)).toMatchObject({sanctuary:9,hasAttacked:true,cooldowns:{sanctuary:1}});
  const mage = unit(protectedParty,"mage");
  expect(effectiveResistance(mage)).toBe(19);
  expect(renderToStaticMarkup(<UnitDetails unit={mage} inspecting />)).toContain("Res <b>19</b>");
  const enemy = unit(s,"enemy_guard");
  expect(hitResult(enemy,mage).damage).toBe(hitResult(enemy,unit(s,"mage")).damage);
  const magic = {...unit(s,"enemy_mage"),exactSpeed:30};
  expect(hitResult(magic,mage,true)).toMatchObject({damage:17,secondDamage:17});
  expect(starts(s,protectedParty)[0].presentation).toEqual({pose:"cast",effects:[{type:"pulse",color:"arcane",on:"group"}]});
  mage.hp--;
  expect(useSkill(protectedParty,"mend","mage")).toBe(protectedParty);
  const moved = moveUnitById(protectedParty,"mage",tile(4,2));
  expect(unit(moved,"mage")).toMatchObject({row:2,sanctuary:9});
  const late = moveUnitById(moved,"scout",tile(4,5));
  expect(unit(late,"scout")).toMatchObject({column:4,row:5});
  expect(unit(late,"scout").sanctuary).toBeUndefined();
  expect(unit(endPhase(late),"mage").sanctuary).toBe(9);
  expect(endPhase(endPhase(late)).units.some(u => u.sanctuary)).toBe(false);
});

test.each([12,26])("a second Priest uses own Resistance %i and only the higher bonus remains", resistance => {
  const s = lab();
  const p = unit(s,priest);
  s.units.push({...p,id:"other",...tile(6,8),stats:{...p.stats,resistance}});
  const result = cast(cast(s,priest,"sanctuary"),"other","sanctuary");
  expect(unit(result,priest).sanctuary).toBe(Math.max(9,resistance/2));
});

test("an enemy Priest uses Sanctuary with a neighbour unless it can Mend", () => {
  const s = lab();
  const p = unit(s,priest);
  p.faction = "enemy";
  const ally = unit(s,"enemy_guard");
  Object.assign(ally,tile(6,8));
  s.phase = "enemy";
  expect(unit(priorityAction(s),ally.id).sanctuary).toBe(9);
  ally.hp--;
  expect(priorityAction(s).log.at(-1)).toMatchObject({type:"heal",skill:"Mend",targetId:ally.id});
});

function incoming(speed = 20) {
  const s = lab();
  s.phase = "enemy";
  const mage = unit(s,"enemy_mage");
  Object.assign(mage,tile(4,4),{exactSpeed:speed});
  for (const u of s.units.slice(0,4)) Object.assign(u,{exactSpeed:10});
  return s;
}
const storm = (s: BattleState, follow = false) => beginChannel(s,"enemy_mage",spell,
  follow ? {kind:"unit",unitId:"scout"} : {kind:"area",centre:tile(4,7)});

test.each([[14.9,4],[15,3],[19.9,3],[20,2]])("exact Speed %f fixes the countdown at %i", (speed,count) => {
  const s = incoming(speed);
  Object.assign(unit(s,"guard"),{hp:0,downed:true,exactSpeed:50});
  const pending = storm(s);
  expect(unit(pending,"enemy_mage")).toMatchObject({cooldowns:{[spell]:2},channel:{remaining:count}});
  Object.assign(unit(pending,"scout"),{exactSpeed:100});
  expect(channelMarks(endPhase(pending))[0].turns).toBe(count);
});

test("a square cast lands after two waits mid-phase, hits both sides, and Undo restores the pending spell", () => {
  const s = incoming();
  Object.assign(unit(s,"enemy_fighter"),tile(3,7));
  const start = endPhase(storm(s));
  const first = waitUnitById(start,"guard");
  expect(channelMarks(first)[0]).toMatchObject({turns:1,centre:tile(4,7)});
  const landed = waitUnitById(first,"scout");
  expect(landed.phase).toBe("ally");
  expect(unit(landed,"mage").hasActed).toBe(false);
  expect(landed.log.at(-1)).toMatchObject({type:"cast",released:true,centre:tile(4,7)});
  expect(unit(landed,"enemy_fighter").hp).toBeLessThan(unit(s,"enemy_fighter").hp);
  expect(unit(landed,"scout").hp).toBe(unit(s,"scout").hp - 39);
  const back = undoMove(landed);
  expect(back.log).toEqual(first.log);
  expect(starts(landed,back)).toEqual([]);
  expect(unit(back,"scout").hp).toBe(unit(s,"scout").hp);
  expect(channelMarks(back)[0].turns).toBe(1);
});

test.each([false,true])("tracks the target to its last square (fled %s)", fled => {
  const s = incoming();
  Object.assign(unit(s,"scout"),tile(4,6));
  const moved = moveUnitById(endPhase(storm(s,true)),"scout",tile(6,6));
  expect(channelMarks(moved)[0].centre).toEqual(tile(6,6));
  unit(moved,"scout").fled = fled;
  const landed = endPhase(moved);
  expect(landed.log.at(-1)).toMatchObject({type:"cast",centre:tile(6,6)});
  expect(unit(landed,"scout").hp < unit(s,"scout").hp).toBe(!fled);
});

test("the enemy phase finishes the count when only two allies are left", () => {
  const s = incoming(10);
  s.units = s.units.filter(u => u.faction === "enemy" || u.id === "scout" || u.id === "guard");
  const halfway = endPhase(endPhase(storm(s)));
  expect(channelMarks(halfway)[0].turns).toBe(2);
  const next = endPhase(halfway);
  expect(channelMarks(next)).toEqual([]);
  expect(next.log.at(-1)).toMatchObject({type:"cast",released:true,turn:halfway.turn});
});

test("changing facing to raise a shield counts once, attacking before moving only counts on finish", () => {
  const s = incoming(15);
  Object.assign(unit(s,"enemy_guard"),tile(4,8));
  const first = endPhase(storm(s));
  const raised = raiseShield({...first,selectedUnitId:"guard"},"right");
  expect(channelMarks(raised)[0].turns).toBe(2);
  const attacked = attackUnitById(raised,"scout","enemy_guard");
  expect(attacked.log.at(-1)).toMatchObject({type:"attack"});
  expect(channelMarks(attacked)[0].turns).toBe(2);
  expect(channelMarks(moveUnitById(attacked,"scout",tile(4,8)))[0].turns).toBe(2);
  expect(channelMarks(moveUnitById(attacked,"scout",tile(3,8)))[0].turns).toBe(1);
});

test("Sanctuary is included before the 150% multiplier in preview, hit list and release", () => {
  const s = lab();
  Object.assign(unit(s,"enemy_guard"),tile(5,5),{sanctuary:9});
  const preview = previewArea({...s,selectedUnitId:"mage"},"mage",spell,tile(5,5))!;
  const hit = preview.hits.find(h => h.hit.id === "enemy_guard")!;
  expect(hit.damage).toBe(26);
  expect(renderToStaticMarkup(<AreaPanel preview={preview} skill={preview.skill} />)).toContain("Lands after 4 enemy turns");
  expect(renderToStaticMarkup(<AreaHits preview={preview} />)).toContain("Standing in the area now");
  expect(channelMarks(preview.result)[0].tiles).toHaveLength(13);
  const enemy = endPhase(preview.result);
  unit(enemy,"enemy_guard").sanctuary = 9;
  const released = endPhase(enemy);
  expect(unit(released,"enemy_guard").hp).toBe(hit.hit.hp-26);
  expect(presentations.get(spell)).toEqual({pose:"cast",effects:[{type:"pulse",color:"fire",on:"user"}],
    release:[{type:"burst",color:"fire"},{type:"shake",style:"strong"}]});
});

test("silence or falling ends a vulnerable channel without a refund or burst", () => {
  const s = incoming();
  const mage = unit(s,"enemy_mage");
  Object.assign(unit(s,"scout"),tile(4,5));
  mage.hp = 1;
  const pending = endPhase(storm(s));
  const caster = unit(pending,mage.id);
  expect(hitResult(unit(s,"scout"),caster).damage).toBe(24);
  for (const result of [silence(pending,"scout",mage.id),attackUnitById(pending,"scout",mage.id)]) {
    expect(channelMarks(result)).toEqual([]);
    expect(unit(result,mage.id).cooldowns[spell]).toBe(2);
    expect(endPhase(result).log.some(e => e.type === "cast")).toBe(false);
  }
});

test("an enemy Archmage channels at a group using its own skill ID", () => {
  const s = incoming();
  s.units = [unit(s,"enemy_mage"),...s.units.slice(0,4)];
  const cast = nextEnemyAction(s);
  expect(channelMarks(cast)[0]).toMatchObject({ turns:2, skill:{id:spell} });
});

test("moving and entering Stealth count together as one finish against an allied spell", () => {
  const s = lab();
  s.selectedUnitId = "mage";
  const scout = unit(s,"enemy_scout");
  s.units = [scout, ...s.units.filter(u => u !== scout)];
  const pending = beginChannel(s,"mage",spell,{kind:"area",centre:tile(5,6)});
  const enemy = endPhase(pending);
  const next = nextEnemyAction(enemy);
  expect(unit(next,scout.id)).toMatchObject({hasMoved:true,hasActed:true,stealth:{hidden:true}});
  expect(channelMarks(next)[0].turns).toBe(3);
});
