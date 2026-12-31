import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { UnitDetails } from "../components/UnitDetails";
import { SkillList } from "../components/BattleSkills";
import { previewArea } from "../src/engine/core/area";
import { endPhase, openingSide, selectUnit, statsAtLevel, waitUnit } from "../src/engine/core/battleState";
import { hasHide, type BeastKind } from "../src/engine/core/beasts";
import { tickBleed } from "../src/engine/core/bleed";
import { attackUnit, attackUnitById, hitResult, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit, reachableTiles, undoableUnit } from "../src/engine/core/movement";
import { resolveBattle, tickDowned } from "../src/engine/core/resolution";
import { previewDispel, previewSkill, useItem, useSkill } from "../src/engine/core/skills";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { beasts, beastsFor } from "../src/translate/beastChoice";
import { fieldLineup, defaultTicks } from "../src/translate/standaloneParty";
import { qualifies, selectedPromotion } from "../src/translate/promotions";
import { at, get, skill } from "./lightningSetup";
import { base } from "./outriderSetup";

function setup(kind: BeastKind = "wolf", ref = "unit_scout", level = 20) {
  const s = fieldLineup(base,4,defaultTicks(base).map(id => id === "unit_scout" ? ref : id),level,
    { [ref]: ["speed","hp"] },[ref+":beastmaster"],{},undefined,undefined,undefined,{[ref]:kind});
  const pet = s.units.find(u => u.companion)!;
  const owner = get(s,pet.companion!.ownerId);
  s.phase = "ally";
  return { s, owner, pet, foe: get(s,"enemy_fighter"), mage: get(s,"mage") };
}

test.each(["unit_scout","unit_monk"])("%s qualifies at both thresholds, keeps its weapon and gains class Move", ref => {
  const {owner} = setup("wolf",ref,10);
  const rule = selectedPromotion(ref,[ref+":beastmaster"])!;
  expect(owner.promotedLetters).toBe("BS");
  const scout = ref === "unit_scout";
  expect([owner.weapon?.id,owner.stats.move,owner.skills[0].id]).toEqual(scout ? ["daggers",5,"stealth"] : ["fists",4,"recovery"]);
  const stats = { ...owner.stats, hp: scout ? 88 : 155, speed: scout ? 16 : 11 };
  expect(qualifies(rule.needs,10,stats)).toBe(true);
  expect(qualifies(rule.needs,9,stats)).toBe(false);
  for (const stat of ["hp","speed"] as const) expect(qualifies(rule.needs,10,{...stats,[stat]:stats[stat]-1})).toBe(false);
});

test("Beast choice round trips by owner, old or invalid choices get a Wolf", () => {
  const promotions = ["unit_scout:beastmaster","unit_monk:beastmaster"];
  const choices = {unit_scout:"bear",unit_monk:"wolf"} as const;
  let raw = "";
  vi.stubGlobal("local"+"Storage",{setItem: (_:string,v:string)=>raw=v,getItem:()=>raw});
  try {
    saveStandaloneLineup("lab",Object.keys(choices),20,{},promotions,{},undefined,undefined,undefined,choices);
    expect(beastsFor(loadStandaloneLineup("lab"),promotions)).toEqual(choices);
    expect(beastsFor({beasts:{unit_scout:"unknown"}},promotions)).toEqual({unit_scout:"wolf",unit_monk:"wolf"});
    expect(beastsFor({},promotions).unit_scout).toBe("wolf");
  } finally { vi.unstubAllGlobals(); }
});

test.each([1,10,20])("Independent unfocused beast growth at %i", level => {
  for (const entry of beasts) {
    const grown = statsAtLevel(entry,level);
    const [hp,attack,defense,magic,resistance,speed,move] = {
      wolf: [40,17,5,0,5,9,5], bear: [90,19,8,0,5,4,3], hawk: [30,12,4,0,6,10,6],
      horse: [30,14,6,0,6,8,5], boar: [70,18,7,0,4,6,4], spider: [45,15,5,0,5,8,4],
    }[entry.id];
    const stats = [hp,attack,defense,magic,resistance,speed].map(n=>Math.round(n*(14+level)/15));
    expect(Object.values(grown.stats)).toEqual([...stats,move,1]);
    if (level >= 10) for (const ref of ["unit_scout","unit_monk"]) {
      const {pet} = setup(entry.id,ref,level);
      expect(pet).toMatchObject({...grown,level,attackType:"physical",maxHp:stats[0]});
    }
  }
});

test("Formation places the beast after the four allies and excludes it from opening Speed and survival", () => {
  const {s,pet,owner} = setup();
  const formation = openFormation(s);
  expect(formation.board.units).toHaveLength(9);
  const placed = startBattle(s,formation)!;
  const rider = get(placed,owner.id);
  expect(get(placed,pet.id)).toMatchObject(at(rider.column,rider.row-1));
  pet.stats.speed = 999;
  expect(openingSide(s.units)).toBe(openingSide(s.units.filter(u=>u!==pet)));
  for (const u of s.units) if (u.faction==="ally" && u!==pet) u.defeated=true;
  expect(resolveBattle(s).outcome).toBe("defeat");
});

test("The pair shares a single countdown tick and focus lock without a leash", () => {
  const {s,pet,owner,foe} = setup();
  foe.channel = {skillId:"archmage_firestorm",remaining:4,opponentTurns:true,started:1,order:1,
    priorFacing:"down",priorMove:null,target:{kind:"area",centre:at(0)}};
  Object.assign(pet,at(4));
  Object.assign(owner,at(4,6));
  const moved = moveUnit(selectUnit(s,pet.id),0,5);
  expect(get(moved,pet.id)).toMatchObject(at(0));
  expect(selectUnit(moved,"fighter")).toBe(moved);
  const first = waitUnit(selectUnit(moved,owner.id));
  expect(get(first,foe.id).channel?.remaining).toBe(4);
  const last = waitUnit(selectUnit(first,pet.id));
  expect(get(last,foe.id).channel?.remaining).toBe(3);
  expect(get(last,pet.id).defeated).toBe(false);
  expect(selectUnit(last,"fighter").selectedUnitId).toBe("fighter");
});

test("The Wolf is an enemy target, can take friendly fire, be healed and cleansed", () => {
  const {s,pet,foe,mage} = setup();
  Object.assign(foe,at(5),{pinned:true});
  Object.assign(pet,at(4));
  Object.assign(mage,at(3));
  const enemy = nextEnemyAction({...s,phase:"enemy"});
  expect(get(enemy,pet.id).hp).toBeLessThan(pet.hp);
  const blast = previewArea(selectUnit(s,"mage"),mage.id,"flame_cross",at(4))!;
  expect(get(blast.result,pet.id).hp).toBeLessThan(pet.hp);
  pet.hp = 10;
  mage.skills.push(skill("mend"),skill("dispel"));
  pet.chill = 2;
  const healed = useSkill(selectUnit(s,"mage"),"mend",pet.id);
  expect(get(healed,pet.id).hp).toBeGreaterThan(10);
  const clean = previewDispel(selectUnit(s,"mage"),"dispel",pet)!;
  expect(get(clean.result,pet.id).chill).toBeUndefined();
  expect(get(clean.result,pet.id).hp).toBe(10);
});

test("Borrowed kit disappears on a fall, returns on revival and stays gone on death", () => {
  const {s,owner,pet,foe} = setup();
  Object.assign(pet,at(4),{hp:1});
  Object.assign(foe,at(5));
  Object.assign(get(s,"fighter"),at(3));
  const down = attackUnitById({...s,phase:"enemy"},foe.id,pet.id);
  expect(get(down,pet.id).downed).toBe(true);
  const revived = useItem(selectUnit(endPhase(down),"fighter"),"smelling_salts",pet.id);
  const dead = tickDowned(tickDowned({...down,phase:"ally"}));
  expect(get(dead,pet.id).defeated).toBe(true);
  for (const state of [s,down,revived,dead]) {
    const user = get(state,owner.id);
    const active = state===s || state===revived;
    expect(user.skills.map(k=>k.id)).toEqual(active ? ["stealth","tamer","lifeshare","rend","pounce","pack_tactics"] : ["stealth","tamer","lifeshare"]);
    const pane = renderToStaticMarkup(<UnitDetails unit={user} inspecting={false} state={state}/>);
    const list = renderToStaticMarkup(<SkillList state={state} user={user} choose={()=>{}} cancel={()=>{}}/>);
    for (const text of [pane,list]) {
      expect(text).toContain("Rend · from Wolf");
      expect(text).toContain("Pack Tactics · from Wolf");
      expect(text.includes("Wolf is down")).toBe(!active);
    }
  }
});

test.each(["owner","pet"] as const)("Rend and Thick Hide on the %s", key => {
  for (const kind of ["wolf","bear"] as const) {
    const setupData = setup(kind, "unit_scout", 10);
    const {s,foe} = setupData;
    const body = setupData[key];
    Object.assign(body,at(4),{exactSpeed:100});
    Object.assign(foe,at(5),{hp:300,maxHp:300});
    const attack = () => attackUnit(selectUnit(s,body.id),foe.id);
    expect(get(attack(),foe.id).bleed).toBe(kind==="wolf" ? 2 : undefined);
    if (kind==="wolf") {
      foe.bleed=2;
      expect(get(attack(),foe.id).bleed).toBe(3);
      delete foe.bleed;
      Object.assign(body,{exactSpeed:1});
      expect(get(attack(),foe.id).bleed).toBe(1);
      continue;
    }
    Object.assign(body,{exactSpeed:1});
    const raw = hitResult(foe,{...body,hideSpent:true},true);
    s.phase="enemy";
    const first=previewAttack(s,foe.id,body.id)!;
    expect(first.damage).toBe(Math.round(raw.damage/2));
    expect(first.secondDamage).toBe(raw.secondDamage);
    expect(first.secondDamage).toBeGreaterThan(0);
    const after=attackUnitById(s,foe.id,body.id);
    expect(hasHide(get(after,body.id))).toBe(false);
    expect(hitResult(foe,get(after,body.id)).damage).toBe(raw.damage);
    expect(hasHide(get(endPhase(after),body.id))).toBe(true);
    body.bleed=2;
    const tick = tickBleed({...s,phase:"ally"});
    expect(hasHide(get(tick,body.id))).toBe(true);
  }
});

test.each([[1,0],[-1,0],[0,1],[0,-1]])("Pounce %i,%i can strike the enemy jumped over or a different one", (dx,dy) => {
  const {s,owner,foe} = setup();
  Object.assign(owner,at(4),{exactSpeed:99});
  Object.assign(foe,at(4+dx,5+dy),{confronting:{priorFacing:"up"}});
  const other=Object.assign(get(s,"enemy_guard"),at(4+3*dx,5+3*dy));
  const stop=at(4+2*dx,5+2*dy);
  const ready=selectUnit(s,owner.id);
  for (const target of [foe,other]) {
    const p=previewArea(ready,owner.id,"pounce",stop,target.id)!;
    expect(p.hits).toHaveLength(1);
    expect(p.hits[0].damage).toBe(Math.round(hitResult(owner,target).damage*1.25));
    expect(p.hits[0].secondDamage).toBeUndefined();
    expect(get(p.result,target.id).bleed).toBe(1);
    expect(get(p.result,owner.id)).toMatchObject({...stop,hasMoved:false,hasAttacked:true,cooldowns:{pounce:1}});
    expect(undoableUnit(p.result)).toBeNull();
    expect(reachableTiles(p.result,owner.id).length).toBeGreaterThan(0);
  }
});

test("Pounce needs an obstacle, a free landing and a visible enemy. Cooldowns are independent", () => {
  const {s,owner,pet,foe,mage}=setup();
  Object.assign(owner,at(4));
  Object.assign(foe,at(7));
  const ready=selectUnit(s,owner.id);
  const jump=()=>previewArea(ready,owner.id,"pounce",at(6));
  expect(jump()).toBeNull();
  Object.assign(mage,at(5));
  expect(jump()).toBeTruthy();
  Object.assign(mage,at(6));
  ready.rubble=[{...at(5),ownerId:foe.id,stacks:1}];
  expect(jump()).toBeNull();
  Object.assign(mage,at(3));
  ready.rubble.push({...at(6),ownerId:foe.id,stacks:1});
  expect(jump()).toBeNull();
  ready.rubble.pop();
  Object.assign(foe,at(9));
  expect(jump()).toBeNull();
  Object.assign(foe,at(7));
  Object.assign(pet,at(7,4));
  const first=jump()!.result;
  expect(get(first,pet.id).cooldowns.pounce).toBeUndefined();
  const second=previewArea(selectUnit(first,pet.id),pet.id,"pounce",at(7,6))!.result;
  expect(get(second,pet.id).cooldowns.pounce).toBe(1);
  expect(get(second,foe.id).bleed).toBe(2);
  Object.assign(owner,at(1));
  Object.assign(foe,at(0));
  expect(previewArea(ready,owner.id,"pounce",at(-1))).toBeNull();
});

test.each(["owner","pet"] as const)("Maul uses Pin's damage, blocking and duration on the %s", key => {
  const data=setup("bear");
  const {s,foe}=data;
  const body=data[key];
  Object.assign(body,at(4));
  Object.assign(foe,at(5));
  body.skills=[...body.skills,skill("pin")];
  const ready=selectUnit(s,body.id);
  for (const rune of ["fire","ice"] as const) {
    foe.rune=rune;
    const pin=previewSkill(ready,"pin",foe.id)!;
    const maul=previewSkill(ready,"maul",foe.id)!;
    expect(maul.damage).toBe(pin.damage);
    expect(get(maul.result,foe.id).pinned).toBe(rune==="ice"?undefined:true);
    expect(get(maul.result,body.id).cooldowns.maul).toBe(2);
    expect(get(endPhase(endPhase(maul.result)),foe.id).pinned).toBeUndefined();
  }
});

test("Thick Hide halves a damaging spell but leaves HP costs alone", () => {
  const {s,owner,pet,foe,mage}=setup("bear");
  Object.assign(owner,at(4));
  Object.assign(foe,at(5));
  Object.assign(mage,at(1));
  Object.assign(pet,at(4,6));
  owner.skills.push(skill("reckless_strike"));
  const paid = useSkill(selectUnit(s,owner.id),"reckless_strike",foe.id);
  expect(get(paid,owner.id).hp).toBe(owner.hp-Math.ceil(owner.maxHp/4));
  expect(hasHide(get(paid,owner.id))).toBe(true);
  const cast = () => previewArea(selectUnit(s,mage.id),mage.id,"flame_cross",at(4))!.result;
  const guarded = cast();
  owner.hideSpent = pet.hideSpent = true;
  const full = cast();
  for (const body of [pet,owner]) {
    const raw = body.hp-get(full,body.id).hp;
    expect(raw).toBeGreaterThan(0);
    expect(body.hp-get(guarded,body.id).hp).toBe(Math.ceil(raw/2));
    expect(hasHide(get(guarded,body.id))).toBe(false);
  }
});
