import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { HitRow } from "../components/AreaHits";
import { UnitDetails } from "../components/UnitDetails";
import { latestEvent } from "../components/latestEvent";
import { previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState, type Tile } from "../src/engine/core/battleState";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { crossingGains } from "../src/engine/core/ice";
import { dragMove, moveUnit, undoMove } from "../src/engine/core/movement";
import { useItem, useSkill } from "../src/engine/core/skills";
import { clearOnFall } from "../src/engine/core/status";
import { trackPress, type GridPress } from "../src/engine/scene/gridPointer";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { fieldLineup, defaultTicks } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const at = (column: number, row: number) => ({ column, row });
const byId = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const actor = (s: BattleState) => byId(s, s.selectedUnitId!);
const sheet = (s: BattleState) => renderToStaticMarkup(<UnitDetails unit={actor(s)} inspecting={false}/>);
const foe = "enemy_fighter";
const round = (s: BattleState, id: string) => selectUnit(endPhase(endPhase(s)), id);

function lab(id = "fighter", level = 20) {
  const key = id === "mage" ? "unit_class_mage" : "unit_" + id;
  const trickster = id === "scout";
  const focus = trickster ? ["speed","magic"] as const : ["attack","magic"] as const;
  const s = fieldLineup(base, 4, defaultTicks(base), level, { [key]:focus },
    [key + (trickster ? ":trickster" : ":battlemage")]);
  s.phase = "ally";
  s.selectedUnitId = id;
  s.units.forEach((u,i) => Object.assign(u, at(i,9), {stats:{...u.stats, defense:10, resistance:10}}));
  Object.assign(actor(s), at(4,5), {exactSpeed:20});
  Object.assign(actor(s).stats, {attack:30, magic:26});
  Object.assign(byId(s,foe), at(4,4), {hp:300,maxHp:300,exactSpeed:10,facing:"up"});
  return s;
}

test.each(["fighter","mage"])("%s uses a spell mark on every Fire target and a weapon mark on both ordinary hits", id => {
  const s = lab(id);
  const skill = id === "mage" ? "flame_cross" : "spellstrike";
  expect(sheet(s)).toContain("Arcane Edge · not primed");
  const next = round(attackUnit(s,foe),id);
  expect(actor(next).edge).toEqual({spell:.25});
  const centre = at(4,4);
  const preview = previewArea(next,id,skill,centre)!;
  for (const h of preview.hits) expect(h).toMatchObject({damage:20,edge:.25});
  if (skill === "flame_cross") expect(preview.hits.some(h => h.friendly)).toBe(true);
  else expect(preview.hits[0].secondDamage).toBe(20);
  const ready = round(preview.result,id);
  expect(actor(ready).edge?.weapon).toBe(.25);
  const hit = previewAttack(ready,id,foe)!;
  const amount = id === "mage" ? 20 : 25;
  expect(hit).toMatchObject({damage:amount,secondDamage:amount,edge:.25});
  expect(renderToStaticMarkup(<HitRow preview={hit} rule="downed"/>)).toContain("Arcane Edge +25%");
  expect(byId(attackUnit(ready,foe),id).edge).toEqual({spell:.25});
});

test.each([false,true])("charge uses only the marks present before casting, primed %s", primed => {
  const s = lab();
  const both = {weapon:.25,spell:.25};
  if (primed) actor(s).edge = both;
  const cast = previewArea(s,"fighter","spellstrike",at(4,4))!;
  expect(cast.hits[0]).toMatchObject(primed
    ? {damage:20, secondDamage:25, edge:.25, swordEdge:.25}
    : {damage:16, secondDamage:20});
  expect(byId(cast.result,"fighter").edge).toEqual(both);
  const next = round(cast.result,"fighter");
  expect(sheet(next)).toContain("Arcane Edge · next spell +25%");
  expect(sheet(next)).toContain("Arcane Edge · next weapon hit +25%");
});

test("staff Spellstrike marks only weapon, even halved, then a staff attack primes spell", () => {
  const s = lab("mage");
  Object.assign(byId(s,foe), {elementalShield:"fire",exactSpeed:20});
  const cast = previewArea(s,"mage","spellstrike",at(4,4))!;
  expect(cast.hits[0]).toMatchObject({halved:"fire",damage:Math.round((actor(s).stats.magic-byId(s,foe).stats.resistance)/2)});
  const next = round(cast.result,"mage");
  expect(actor(next).edge).toEqual({weapon:.25});
  byId(next,foe).elementalShield = "fire";
  expect(byId(attackUnit(next,foe),"mage").edge).toEqual({spell:.25});
});

test("Sweep boosts all three weapon hits and primes spell, including when the arc is empty", () => {
  const s = lab();
  actor(s).edge = {weapon:.25};
  Object.assign(byId(s,"guard"), at(3,4));
  Object.assign(byId(s,"enemy_scout"), at(5,4));
  const sweep = previewArea(s,"fighter","sweep",at(4,4))!;
  expect(sweep.hits.map(h => h.damage)).toEqual([19,19,19]);
  expect(byId(sweep.result,"fighter").edge).toEqual({spell:.25});
  expect(byId(previewArea(s,"fighter","sweep",at(4,6))!.result,"fighter").edge).toEqual({spell:.25});
});

test("Edge adds to a rear bonus and to Melt", () => {
  const s = lab();
  actor(s).edge = {weapon:.25,spell:.25};
  byId(s,foe).chill = 1;
  expect(previewArea(s,"fighter","spellstrike",at(4,4))!.hits[0].damage).toBe(28);
  actor(s).skills = [...actor(s).skills,skillsById.get("backstab")!];
  expect(previewAttack(s,"fighter",foe)!.damage).toBe(35);
});

test("Edge starts at 16, persists through move, wait and item, and clears on falling", () => {
  expect(byId(attackUnit(lab("fighter",15),foe),"fighter").edge).toBeUndefined();
  const s = lab("fighter",16);
  const ready = round(attackUnit(s,foe),"fighter");
  const moved = moveUnit(ready,3,5);
  expect(actor(moved).edge).toEqual({spell:.25});
  const next = round(waitUnit(moved),"fighter");
  actor(next).hp -= 30;
  const healed = useItem(next,"healing_tonic","fighter");
  expect(byId(healed,"fighter").hp).toBeGreaterThan(actor(next).hp);
  expect(byId(healed,"fighter").edge).toEqual({spell:.25});
  Object.assign(byId(healed,"fighter"), {hp:0,downed:true});
  expect(byId(clearOnFall(healed),"fighter").edge).toBeUndefined();
});

const ice = (s = lab("scout")) => useSkill(s,"ice_illusion","scout");
const loop = [5,4,3,4,5].map(y => at(4,y));
function draw(s: BattleState, route: Tile[]) {
  const start: GridPress = {origin:route[0], time:0, mover:actor(s), route:null};
  return route.slice(1).reduce((press,t) => trackPress(s,press,t),start).route!;
}

test("Chill Step retraces through a hidden unit twice, shows both gains, and undoes them", () => {
  const s = ice();
  byId(s,foe).stealth = {hidden:true,bonus:.5};
  expect(sheet(s)).toContain("Chill Step · chills enemies you move through");
  expect(draw(s,loop)).toEqual(loop);
  expect(crossingGains(s,actor(s),loop).get(byId(s,foe))).toBe(2);
  const moved = dragMove(s,loop,loop[0]);
  expect(byId(moved,foe)).toMatchObject({chill:2,stealth:{hidden:true}});
  expect(latestEvent(moved)).toBe("Chill Step: Enemy Slayer +2");
  expect(undoMove(moved)).toEqual(s);
});

test("cap limits preview and result, and each step uses Move", () => {
  const s = ice();
  byId(s,foe).chill = 2;
  expect([...crossingGains(s,actor(s),loop).values()]).toEqual([1]);
  const tooFar = [...loop,at(5,5),at(6,5)];
  expect(draw(s,tooFar)).toEqual(tooFar.slice(0,6));
  expect(dragMove(s,tooFar,at(6,5))).toBe(s);
  const moved = dragMove(s,loop,loop[0]);
  expect(byId(moved,foe).chill).toBe(3);
  expect(undoMove(moved)).toEqual(s);
});

test("automatic paths cross one or two enemies after Ice Illusion or Stealth", () => {
  const ordinary = lab("scout");
  expect(dragMove(ordinary,loop.slice(0,3),loop[2])).toBe(ordinary);
  const stealth = round(useSkill(ordinary,"stealth","scout"),"scout");
  for (const s of [stealth,ice()]) {
    expect(byId(moveUnit(s,4,3),foe).chill).toBe(1);
    Object.assign(byId(s,"enemy_monk"),at(4,3));
    const moved = moveUnit(s,4,2);
    for (const id of [foe,"enemy_monk"]) expect(byId(moved,id).chill).toBe(1);
  }
});

test("allies, fallen units and illusions gain nothing, held squares stop the route", () => {
  const s = ice();
  Object.assign(byId(s,"guard"),at(4,4));
  Object.assign(byId(s,foe),at(4,3),{hp:0,downed:true});
  byId(s,"enemy_mage").illusion = at(4,2);
  expect(crossingGains(s,actor(s),[...loop.slice(0,3),at(4,2)]).size).toBe(0);
  const held = ice();
  Object.assign(byId(held,"enemy_guard"),at(5,3),{shield:{holding:true,fraction:.5},facing:"up"});
  const path = [...loop.slice(0,3),at(4,2)];
  expect(draw(held,path)).toEqual(path.slice(0,3));
  expect(dragMove(held,path,path[3])).toBe(held);
});

test("ordinary or lower-level routes still shorten and reject submitted loops", () => {
  const clear = [at(4,5),at(3,5),at(2,5),at(3,5)];
  for (const s of [lab(),lab("scout"),ice(lab("scout",15))]) {
    expect(draw(s,clear)).toEqual(clear.slice(0,2));
    expect(dragMove(s,clear,clear[3])).toBe(s);
  }
  expect(byId(moveUnit(ice(lab("scout",15)),4,3),foe).chill).toBeUndefined();
});
