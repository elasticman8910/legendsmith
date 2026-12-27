import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitDetails } from "../components/UnitDetails";
import { SkillList } from "../components/BattleSkills";
import { BeastChoice } from "../components/BeastChoice";
import { selectUnit, type BattleUnit } from "../src/engine/core/battleState";
import { syncBeasts, type BeastKind } from "../src/engine/core/beasts";
import { inspectionArea } from "../src/engine/core/boardReach";
import { attackUnit, hitResult, previewAttack } from "../src/engine/core/combat";
import { dragMove, moveUnitById, reachableTiles, undoMove, undoableUnit } from "../src/engine/core/movement";
import { canBoard, dismount, mount } from "../src/engine/core/riding";
import { previewSkill, previewSkillById, skillStatus, useSkill } from "../src/engine/core/skills";
import { startStatuses } from "../src/engine/core/status";
import { beastsFor } from "../src/translate/beastChoice";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { at, get, skill } from "./lightningSetup";
import { base } from "./outriderSetup";

function setup(kind: BeastKind = "hawk", level = 20) {
  const state = fieldLineup(base, 4, defaultTicks(base), level, { unit_scout: ["hp","speed"] },
    ["unit_scout:beastmaster"], {}, undefined, undefined, undefined, { unit_scout: kind });
  state.phase = "ally";
  state.units.forEach((u,i) => Object.assign(u, at(i,9)));
  const owner = Object.assign(get(state,"scout"),at(1,1));
  const pet = Object.assign(state.units.find(u => u.companion)!,kind === "horse" ? at(1,1) : at(1));
  const foe = Object.assign(get(state,"enemy_scout"),at(4));
  return { state, owner, pet, foe };
}

test("The Hawk flies over obstacles on drawn and automatic routes and can only land on open tiles", () => {
  const {state,pet,foe} = setup();
  Object.assign(foe, at(2));
  Object.assign(get(state,"enemy_guard"),at(4,4),{confronting:{priorFacing:"up"}});
  state.rubble = [{...at(3),ownerId:foe.id,stacks:2}];
  foe.illusion = at(4);
  const s = selectUnit(state,pet.id);
  const path = [1,2,3,4,5,6,7].map(x=>at(x));
  for (const area of [reachableTiles(s,pet.id),inspectionArea(s,pet.id)!.move]) {
    expect(area).toContainEqual(at(7));
    expect(area).not.toContainEqual(at(2));
    expect(area).not.toContainEqual(at(3));
  }
  for (const dest of [2,3,8]) expect(moveUnitById(s,pet.id,at(dest))).toBe(s);
  for (const moved of [dragMove(s,path,at(7)),moveUnitById(s,pet.id,at(7))]) {
    expect(get(moved,pet.id)).toMatchObject(at(7));
    expect(get(moved,pet.id).chill).toBeUndefined();
    expect(get(moved,foe.id).illusion).toEqual(at(4));
  }
  pet.chill=1;
  expect(reachableTiles(s,pet.id)).toContainEqual(at(4));
  expect(reachableTiles(s,pet.id)).not.toContainEqual(at(5));
  pet.chill=2;
  expect(reachableTiles(s,pet.id)).toEqual([]);
  delete pet.chill;
  pet.pinned=true;
  expect(reachableTiles(s,pet.id)).toEqual([]);
});

test.each(["owner","pet"] as const)("Keen Eyes on the %s checks Stealth, movement, Undo and phase start", key => {
  const data=setup();
  const {state,foe}=data;
  const body=data[key];
  if (key==="owner") Object.assign(data.pet,at(0,0));
  Object.assign(body,at(1));
  Object.assign(foe,at(5));
  const hide=()=>previewSkillById({...state,phase:"enemy"},foe.id,"stealth",foe.id)!.result;
  expect(get(hide(),foe.id).stealth?.hidden).toBe(true);
  Object.assign(foe,at(4));
  expect(get(hide(),foe.id).stealth).toBeUndefined();
  foe.stealth={hidden:true,bonus:.5};
  for (const phase of ["ally","enemy"] as const) expect(get(startStatuses({...state,phase}),foe.id).stealth).toBeUndefined();
  Object.assign(foe,at(5));
  const moved=moveUnitById(state,body.id,at(2));
  expect(get(moved,foe.id).stealth).toBeUndefined();
  expect(get(undoMove(moved),foe.id).stealth).toEqual(foe.stealth);
  const approaching=moveUnitById({...state,phase:"enemy"},foe.id,at(4));
  expect(get(approaching,foe.id).stealth).toBeUndefined();
});

test("Keen Eyes is unavailable to both bodies while Hawk is down",()=>{
  const {state,owner,pet,foe}=setup();
  Object.assign(owner,at(3));
  Object.assign(pet,{hp:0,downed:true});
  foe.stealth={hidden:true,bonus:.5};
  expect(get(startStatuses(syncBeasts(state)),foe.id).stealth?.hidden).toBe(true);
});

test.each(["owner","pet"] as const)("Dive by the %s ignores interception, uses one physical hit and leaves Move", key=>{
  const data=setup();
  const {state,foe}=data;
  const body=data[key];
  if (key==="owner") Object.assign(data.pet,at(0,0));
  Object.assign(body,at(1),{exactSpeed:100});
  const s=selectUnit({...state,rules:{...state.rules,line_of_sight:true}},body.id);
  const dive=()=>previewSkill(s,"dive",foe.id);
  for (const x of [2,3,4,5]) {
    Object.assign(foe,at(x));
    expect(!!dive()).toBe(x<5);
  }
  Object.assign(foe,at(4));
  Object.assign(get(state,"fighter"),at(2));
  s.rubble=[{...at(3),ownerId:foe.id,stacks:2}];
  expect(previewAttack(s,body.id,foe.id)).toBeNull();
  const p=dive()!;
  expect(p.damage).toBe(hitResult(body,foe).damage);
  expect(p.targetHpAfter).toBe(foe.hp-p.damage);
  expect(get(p.result,body.id)).toMatchObject({...at(1),hasMoved:false,hasAttacked:true,cooldowns:{dive:1}});
  expect(get(p.result,data[key==="pet"?"owner":"pet"].id).cooldowns).toEqual({});
  expect(undoableUnit(p.result)).toBeNull();
  for (const shield of ["fire","ice","lightning"] as const) {
    foe.elementalShield=shield;
    for (const near of [true,false]) {
      Object.assign(foe,at(near?1:4,near?4:5));
      const answered=shield==="ice" || near===(shield==="fire");
      const result=dive()!.result;
      expect(get(result,body.id).hp<body.hp).toBe(answered);
      expect(get(result,foe.id).elementalShield).toBe(answered?undefined:shield);
    }
  }
});

test("Horse selection uses riding, keeps the original class skills and lends nothing",()=>{
  const {state,owner,pet}=setup("horse");
  expect(owner).toMatchObject({mounted:true,stats:{move:6,range:2}});
  expect(owner.borrowed).toBeUndefined();
  expect(owner.skills.map(s=>s.id)).toEqual(["stealth","tamer","lifeshare"]);
  expect(pet.hp).toBe(Math.ceil(owner.maxHp/2));
  expect(pet.hasActed).toBe(true);
  expect(renderToStaticMarkup(<UnitDetails unit={owner} inspecting={false} state={state}/>)).toContain("Rides a Horse");
  const foot=dismount(selectUnit(state,owner.id));
  expect(get(foot,owner.id).stats.move).toBe(5);
  expect(get(mount(foot),owner.id)).toMatchObject({mounted:true,hasAttacked:true,stats:{move:6}});
  for (const kind of ["wolf","bear","hawk"] as const) {
    expect(canBoard(state,setup(kind).owner,{...pet,companion:{kind:"horse",ownerId:"other"}})).toBe(false);
  }
  for (const kind of ["hawk","horse"]) {
    expect(beastsFor({beasts:{unit_scout:kind}},["unit_scout:beastmaster"]).unit_scout).toBe(kind);
  }
  const panel=renderToStaticMarkup(<BeastChoice level={20} owner={owner.stats} editor={{choose:()=>{},selected:"horse"}}/>);
  for (const name of ["Wolf","Bear","Hawk","Horse"]) expect(panel).toContain(name);
});

test("Tamer adds 50% only to the Beastmaster against creature targets from 16",()=>{
  const {state,owner,pet,foe}=setup("wolf");
  const unit={...owner,skills:[]};
  const raw=hitResult(unit,foe).damage;
  const targets:BattleUnit[]=[
    {...foe,companion:{kind:"hawk",ownerId:"other"}},
    {...foe,companion:{kind:"horse",ownerId:"other"}},
    {...foe,creature:{element:"ice",ownerId:"other",leash:3}},
    {...foe,form:{element:"fire",skills:[],attackType:"physical",range:1,leash:3}},
  ];
  for (const target of targets) {
    expect(hitResult(owner,target).damage).toBe(Math.round(raw*1.5));
    expect(hitResult(pet,target).damage).toBe(hitResult(pet,foe).damage);
  }
  expect(hitResult(owner,{...foe,mounted:true}).damage).toBe(raw);
  expect(hitResult(owner,foe).damage).toBe(raw);
  expect(setup("wolf",15).owner.skills.some(s=>s.id==="tamer")).toBe(false);
  expect(setup("wolf",16).owner.skills.some(s=>s.id==="tamer")).toBe(true);
  Object.assign(foe,targets[0]);
  Object.assign(owner,at(3));
  const strike=attackUnit(selectUnit(state,owner.id),foe.id);
  expect(get(strike,foe.id).bleed).toBeGreaterThan(0);
  owner.stealth={hidden:false,bonus:.5};
  expect(hitResult(owner,foe).damage).toBe(raw*2);
});

test("Maul receives the Tamer bonus against beasts",()=>{
  const {state,owner,foe}=setup("bear");
  Object.assign(owner,at(3));
  const ready=selectUnit(state,owner.id);
  const raw=previewSkill(ready,"maul",foe.id)!.damage;
  foe.companion={kind:"bear",ownerId:"other"};
  expect(previewSkill(ready,"maul",foe.id)!.damage).toBe(Math.round(raw*1.5));
});

test.each(["wolf","bear","hawk","horse"] as const)("Lifeshare heals or revives only the owner's %s", kind=>{
  const fixture=setup(kind);
  const state=kind==="horse" ? dismount(selectUnit(fixture.state,fixture.owner.id)) : fixture.state;
  const owner=get(state,fixture.owner.id), pet=get(state,fixture.pet.id);
  const foe=get(state,fixture.foe.id);
  Object.assign(foe,at(8));
  Object.assign(owner,at(4));
  Object.assign(pet,at(1));
  pet.companion={kind,ownerId:owner.id};
  const cost=Math.ceil(owner.maxHp/5);
  const ready=kind==="horse" ? state : selectUnit(state,owner.id);
  const cast=()=>previewSkill(ready,"lifeshare",pet.id);
  expect(cast()).toBeNull();
  expect(previewSkill(ready,"lifeshare",foe.id)).toBeNull();
  pet.hp=pet.maxHp-1;
  pet.bleed=3;
  pet.column=0;
  expect(cast()).toBeNull();
  pet.column=1;
  const healed=cast()!.result;
  expect(get(healed,pet.id).hp).toBe(pet.maxHp);
  expect(get(healed,pet.id).bleed).toBeUndefined();
  expect(get(healed,owner.id)).toMatchObject({hp:owner.hp-cost,cooldowns:{lifeshare:2}});
  expect(undoableUnit(healed)).toBeNull();
  Object.assign(pet,{hp:0,downed:true,downCount:2});
  const lost=syncBeasts(ready);
  const revived=useSkill(lost,"lifeshare",pet.id);
  expect(get(revived,pet.id)).toMatchObject({hp:cost,downed:false,downCount:2,hasActed:kind==="horse"});
  expect(get(revived,owner.id).skills).toEqual(owner.skills);
  Object.assign(pet,{defeated:true,downed:false});
  expect(cast()).toBeNull();
  Object.assign(pet,{defeated:false,hp:10});
  for (owner.hp of [cost-1,cost]) {
    expect(cast()).toBeNull();
    expect(skillStatus(ready,owner,skill("lifeshare"))).toBe("Not enough HP");
    expect(renderToStaticMarkup(<SkillList user={owner} state={ready} choose={()=>{}} cancel={()=>{}}/>)).toContain("Not enough HP");
  }
  owner.hp=cost+1;
  expect(get(cast()!.result,owner.id).hp).toBe(1);
});

test("Lifeshare on a sheltered Horse targets its shared square",()=>{
  const {state,owner,pet}=setup("horse");
  pet.hp=10;
  const preview=previewSkill(selectUnit(state,owner.id),"lifeshare",owner.id)!;
  expect(preview.hit.id).toBe(pet.id);
  expect(get(preview.result,pet.id).hp).toBe(10+Math.ceil(owner.maxHp/5));
});
