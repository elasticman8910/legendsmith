import { renderToStaticMarkup as render } from "react-dom/server";
import { expect, test } from "vitest";
import { AreaHits } from "../components/AreaHits";
import AreaPanel from "../components/AreaPanel";
import { UnitDetails } from "../components/UnitDetails";
import { latestEvent } from "../components/latestEvent";
import { previewArea } from "../src/engine/core/area";
import { endPhase, isInBattle, selectUnit, waitUnitById, type BattleState } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { committedGroup, creatures, outOfReach, type Element } from "../src/engine/core/creatures";
import { undoMove } from "../src/engine/core/movement";
import { reachableTiles } from "../src/engine/core/reachability";
import { skillStatus } from "../src/engine/core/skills";
import { startStatuses } from "../src/engine/core/status";
import { previewForm, previewSummon, summonOptions } from "../src/engine/core/summon";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const at = (column: number, row = 5) => ({column,row});
const get = (state: BattleState, id: string) => state.units.find(u => u.id === id)!;
const round = (state: BattleState) => endPhase(endPhase(state));

function setup(level = 20) {
  const s = fieldLineup(base,4,["unit_class_mage","unit_guard","unit_acolyte"],level,
    {unit_class_mage:["magic","hp"]},["unit_class_mage:summoner"]);
  s.phase = "ally";
  s.selectedUnitId = "mage";
  s.units.forEach((u,i) => Object.assign(u,at(i,9)));
  Object.assign(get(s,"mage"), at(4));
  return s;
}

function summon(element: Element, level = 20) {
  const { result, creature } = previewSummon(setup(level),element,at(5))!;
  const s = selectUnit(result,creature.id);
  return {s,body:get(s,creature.id),owner:get(s,"mage")};
}

function pair(form: boolean) {
  const ice = summon("ice");
  const next = selectUnit(round(ice.s),"mage");
  get(next,"mage").hp = form ? 60 : 129;
  const result = form ? previewForm(next,"fire")!.result : previewSummon(next,"fire",at(3))!.result;
  const id = form ? "mage" : creatures(result,"mage")[1].id;
  return {s:selectUnit(round(result),id),id,ice:ice.body.id};
}

test("Tether starts at 16, needs a living Summoner and creature, and heals only on its side", () => {
  const early = summon("fire",15);
  expect(get(startStatuses(early.s),"mage").hp).toBe(early.owner.hp);
  const alone = setup();
  get(alone,"mage").hp = 10;
  expect(get(startStatuses(alone),"mage").hp).toBe(10);
  const {s,owner} = summon("ice",16);
  Object.assign(owner,{silencePhases:1,hp:10});
  expect(render(<UnitDetails unit={owner} inspecting={false}/>)).toContain("Tether · +5% per creature");
  expect(get(startStatuses({...s,phase:"enemy"}),"mage").hp).toBe(10);
  const gain = Math.round(owner.maxHp*.05);
  expect(latestEvent(startStatuses(s))).toBe("Tether: Summoner +"+gain);
  owner.hp = owner.maxHp-1;
  expect(get(startStatuses(s),"mage").hp).toBe(owner.maxHp);
  Object.assign(owner,{downed:true,hp:0});
  expect(get(startStatuses(s),"mage").hp).toBe(0);
});

test.each([true,false])("Tether counts two creatures and rounds once before Recovery, form %s", form => {
  const {s} = pair(form);
  const owner = get(s,"mage");
  expect(owner.hp).toBe((form ? 60 : 64)+13);
  Object.assign(owner,{hp:100,recovery:.2});
  const result = startStatuses(s);
  expect(result.log.slice(-2)).toMatchObject([{type:"tether",healed:13},{type:"recovered",healed:16}]);
  expect(get(result,"mage")).toMatchObject({hp:129,recovery:.1});
  expect(latestEvent(result)).toBe("Tether: Summoner +13 · Summoner recovers 16 HP");
});

test.each([["fire","flare","detonate"],["ice","ice_spike","frost_nova"]] as const)(
  "%s learns a second skill at 19, paid by the Summoner even in form", (element, first, second) => {
    expect(summon(element,18).body.skills.map(k=>k.id)).toEqual([first]);
    const {s,body,owner} = summon(element,19);
    expect(body.skills.map(k=>k.id)).toEqual([first,second]);
    expect(owner.skills.map(k=>k.id)).not.toContain(second);
    const cost = Math.round(owner.maxHp*.2);
    owner.hp = cost;
    expect(skillStatus(s,body,body.skills[1])).toBe("Summoner needs more than "+cost+" HP");
    expect(previewArea(s,body.id,second,body)).toBeNull();
    Object.assign(owner,at(2),{hp:cost+1});
    const result = previewArea(s,body.id,second,body)!.result;
    expect(get(result,"mage").hp).toBe(1);
    expect(get(result,body.id)).toMatchObject({hasAttacked:true,cooldowns:{}});
    expect(undoMove(result)).toBe(result);
    const initial = setup();
    get(initial,"mage").hp = 40;
    const form = selectUnit(round(previewForm(initial,element)!.result),"mage");
    const mage = get(form,"mage");
    expect(mage.hp).toBe(46);
    expect(mage.skills.map(k=>k.id)).toEqual([first,second]);
    const cast = previewArea(form,"mage",second,mage)!;
    expect("payment" in cast && cast.payment).toMatchObject({cost:26,hpAfter:20});
    expect(get(cast.result,"mage").hp).toBe(element==="fire" ? 0 : 20);
    mage.hp = 26;
    expect(previewArea(form,"mage",second,mage)).toBeNull();
  });

test("Detonate reaches all 12 neighbors, uses current Magic, Melts, and pays before hurting allies", () => {
  const {s,owner,body} = summon("fire");
  owner.stats = {...owner.stats,magic:33,resistance:10};
  const squares = [at(5,3),at(4,4),at(5,4),at(6,4),at(3),at(4),at(6),at(7),
    at(4,6),at(5,6),at(6,6),at(5,7)];
  owner.hp = 100;
  const foe = get(s,"enemy_fighter");
  for (const [i,tile] of squares.entries()) {
    if (tile.column === 4 && tile.row === 5) continue;
    const u = i === 0 ? get(s,"guard") : {...foe,id:"target"+i};
    if (i) s.units.push(u);
    Object.assign(u,tile,{stats:{...u.stats,resistance:10},chill:i===1 ? 1 : undefined});
  }
  const cast = previewArea(s,body.id,"detonate",body)!;
  expect(cast.friendly).toBe(true);
  expect(cast.hits).toHaveLength(12);
  for (const hit of cast.hits) expect(hit.damage).toBe(hit.hit.id==="target1" ? 35 : 23);
  expect(get(cast.result,"target1").chill).toBeUndefined();
  expect(get(cast.result,"mage").hp).toBe(100-26-23);
  expect(get(cast.result,"guard").hp).toBe(get(s,"guard").hp-23);
  expect(render(<AreaHits preview={cast}/>)).toContain("(yours)");
  expect(creatures(cast.result,"mage")).toHaveLength(0);
  expect(isInBattle(get(cast.result,body.id))).toBe(false);
  const later = round(cast.result);
  const mage = get(later,"mage");
  expect(summonOptions(later,mage,mage.skills.find(k=>k.id==="summon")!)!.elements).toContain("fire");
});

test("Detonate preserves the other body's turn, group lock and leash", () => {
  const {s,id,ice} = pair(false);
  get(s,"mage").hp = 120;
  const result = previewArea(s,id,"detonate",get(s,id))!.result;
  expect(creatures(result,"mage").map(u=>u.id)).toEqual([ice]);
  expect(committedGroup(result)).toBe("mage");
  expect(selectUnit(result,"guard").selectedUnitId).toBeNull();
  expect(selectUnit(result,ice).selectedUnitId).toBe(ice);
  expect(outOfReach(result,"mage",at(1)).map(u=>u.id)).toEqual([ice]);
  const done = waitUnitById(waitUnitById(result,ice),"mage");
  expect(committedGroup(done)).toBeUndefined();
  expect(committedGroup(round(done))).toBeUndefined();
});

test.each([true, false])("Detonate counts once with the group, casting last %s", last => {
  const {s,id,ice} = pair(false);
  get(s,"mage").hp = 120;
  const enemy = get(s,"enemy_mage");
  const pending = beginChannel({...s,phase:"enemy",selectedUnitId:null},enemy.id,"archmage_firestorm",{kind:"area",centre:at(6,8)});
  const count = (state: BattleState) => get(state,enemy.id).channel!.remaining;
  const waitOthers = (state: BattleState) => waitUnitById(waitUnitById(state,ice),"mage");
  pending.phase = "ally";
  const before = last ? waitOthers(pending) : pending;
  const result = previewArea(selectUnit(before,id),id,"detonate",get(before,id))!.result;
  expect(count(result)).toBe(count(pending)-Number(last));
  expect(count(last ? result : waitOthers(result))).toBe(count(pending)-1);
});

test("Detonating in form warns, lands the blast, downs the Summoner and dismisses its other creature", () => {
  const {s,id} = pair(true);
  const mage = get(s,id);
  const foe = get(s,"enemy_fighter");
  Object.assign(foe,at(4,4));
  const cast = previewArea(s,id,"detonate",mage)!;
  expect(render(<AreaPanel skill={cast.skill} preview={cast}/>)).toContain("The Summoner will be downed");
  expect(get(cast.result,foe.id).hp).toBeLessThan(foe.hp);
  expect(get(cast.result,id)).toMatchObject({hp:0,downed:true});
  expect(get(cast.result,id).form).toBeUndefined();
  expect(creatures(cast.result,id)).toHaveLength(0);
});

test("Frost Nova chills all eight neighbors without hitting them and stops their next move", () => {
  const {s,owner,body} = summon("ice");
  Object.assign(owner,at(2));
  const foe = get(s,"enemy_fighter");
  const ring = [at(4,4),at(5,4),at(6,4),at(4),at(6),at(4,6),at(5,6),at(6,6)];
  for (const [i,tile] of ring.entries()) s.units.push({...foe,...tile,id:"target"+i,chill:Math.min(i,3)});
  const cast = previewArea(s,body.id,"frost_nova",body)!;
  expect(cast.hits).toHaveLength(8);
  expect(cast.friendly).toBe(false);
  expect(get(cast.result,owner.id).hp).toBe(owner.hp-26);
  const html = render(<AreaHits preview={cast}/>);
  expect(html).toContain("+2 Chill · Frostbound");
  expect(html).toContain("+2 Chill · Frozen");
  for (const [i] of ring.entries()) {
    expect(get(cast.result,"target"+i)).toMatchObject({hp:foe.hp,chill:i ? 3 : 2});
  }
  expect(reachableTiles(endPhase(cast.result),"target0")).toEqual([]);
});

test("Frost Nova skips the Summoner, another creature and party allies", () => {
  const {s,ice,id} = pair(false);
  Object.assign(get(s,id),at(5,4));
  Object.assign(get(s,"guard"),at(6));
  const cast = previewArea(selectUnit(s,ice),ice,"frost_nova",get(s,ice))!;
  expect(cast.hits).toEqual([]);
  for (const u of cast.result.units) expect(u.chill).toBeFalsy();
});
