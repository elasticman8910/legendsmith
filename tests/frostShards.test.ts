import { expect, test } from "vitest";
import { areaCentres, previewArea } from "../src/engine/core/area";
import { endPhase, waitUnitById } from "../src/engine/core/battleState";
import { beginChannel, channelMarks, finishUnitTurn, releasePreview } from "../src/engine/core/channel";
import { safePositions } from "../src/engine/core/enemyChannel";
import { silence } from "../src/engine/core/status";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup, defaultTicks } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const at = (column: number, row: number) => ({column,row});
const shards = "frost_shards";
function lab(level = 20, weapon = "staff", speed = 10) {
  const s = fieldLineup(base,4,defaultTicks(base),level,{unit_class_mage:["magic","speed"]},
    ["unit_class_mage:trickster"],{unit_class_mage:weapon});
  s.phase = "ally";
  s.selectedUnitId = "mage";
  s.units.forEach((u,i) => Object.assign(u, at(i,9), {exactSpeed:10}));
  Object.assign(s.units[3],at(4,5),{exactSpeed:speed,facing:"left"});
  Object.assign(s.units[4],at(4,3));
  return s;
}

test.each([
  [4,3,"up",3,2,5,2],[4,8,"down",3,9,5,9],
  [2,5,"left",1,4,1,6],[7,5,"right",8,4,8,6],
  [6,3,"up",5,2,7,2],[3,6,"down",2,7,4,7],
  [6,4,"right",7,3,7,5],[3,3,"up",2,2,4,2],
] as const)("ground target (%i,%i) faces %s", (x,y,direction,x1,y1,x2,y2) => {
  const centre = at(x,y);
  const s = previewArea(lab(),"mage",shards,centre)!.result;
  const [mark] = channelMarks(s);
  expect(mark.caster.channel?.direction).toBe(direction);
  expect(mark.tiles).toHaveLength(3);
  expect(mark.tiles).toEqual(expect.arrayContaining([centre,at(x1,y1),at(x2,y2)]));
  Object.assign(mark.caster,at(1,1));
  expect(releasePreview(s,mark.caster)!.event.tiles).toEqual(mark.tiles);
});

test("ground target stays fixed, clips both wings at the edge and enemies avoid the mark", () => {
  const s = lab();
  Object.assign(s.units[3],at(4,4));
  const cast = beginChannel(s,"mage",shards,{kind:"area",centre:at(4,0)});
  expect(channelMarks(cast)[0].tiles).toEqual([at(4,0)]);
  const safe = {...at(4,1),steps:1};
  expect(safePositions(cast,cast.units[4],[{...at(4,0),steps:0},safe])).toEqual([safe]);
});

test("follow moves the centre without turning the wings, even after both units move", () => {
  const s = previewArea(lab(),"mage",shards,at(4,3),"enemy_fighter")!.result;
  Object.assign(s.units[4],at(6,6));
  Object.assign(s.units[3],at(2,4));
  const [mark] = channelMarks(s);
  expect(mark.tiles).toEqual(expect.arrayContaining([at(6,6),at(5,5),at(7,5)]));
  expect(releasePreview(s,mark.caster)!.event.tiles).toEqual(mark.tiles);
});

test("preview matches release at 75%, chills allies too, and shatters an illusion", () => {
  const s = lab();
  Object.assign(s.units[0],at(3,2));
  Object.assign(s.units[5],at(5,2));
  s.units[2].illusion = at(5,2);
  s.units[3].stats.magic = 33;
  for (const i of [0,4,5]) s.units[i].stats.resistance = 10;
  const preview = previewArea(s,"mage",shards,at(4,3))!;
  expect(preview.friendly).toBe(true);
  expect(preview.hits.map(h => h.damage)).toEqual([17,17,17]);
  const pending = preview.result;
  expect(pending.units[3].cooldowns[shards]).toBe(2);
  const landed = releasePreview(pending,pending.units[3])!.result;
  for (const i of [0,4,5]) {
    expect(landed.units[i]).toMatchObject({chill:1,hp:s.units[i].hp - 17});
  }
  expect(landed.units[2].illusion).toBeUndefined();
});

test.each([[10,4],[15,3],[20,2]])("Speed %i releases on opposing completion %i", (speed,count) => {
  const s = lab(20,"staff",speed);
  let pending = endPhase(previewArea(s,"mage",shards,at(4,3))!.result);
  for (let i=0; i<count; i++) {
    expect(channelMarks(pending)[0].turns).toBe(count-i);
    pending = finishUnitTurn(pending,pending.units[4+i].id);
  }
  expect(channelMarks(pending)).toHaveLength(0);
  expect(pending.log.at(-1)).toMatchObject({type:"cast",released:true,skill:"Frost Shards"});
});

test("the caster finishes an incomplete countdown on its next turn or loses it to Silence", () => {
  const s = lab();
  s.units = s.units.slice(0,5);
  const pending = previewArea(s,"mage",shards,at(4,3))!.result;
  const next = endPhase(endPhase(pending));
  expect(channelMarks(next)[0].turns).toBe(3);
  expect(waitUnitById(next,"mage").units[4].chill).toBe(1);
  const lost = silence(next,"enemy_fighter","mage");
  expect(channelMarks(lost)).toHaveLength(0);
  expect(waitUnitById(lost,"mage").units[4].chill).toBeUndefined();
});

test("level 19, staff range four, dagger centres exactly adjacent, enforced at cast too", () => {
  expect(previewArea(lab(18),"mage",shards,at(4,4))).toBeNull();
  const staff = lab(19);
  expect(previewArea(staff,"mage",shards,at(4,1))).toBeTruthy();
  expect(previewArea(staff,"mage",shards,at(4,0))).toBeNull();
  const s = lab(19,"daggers");
  const user = s.units[3];
  const centres = areaCentres(user,user.skills.find(k => k.id === shards)!);
  expect(centres).toHaveLength(4);
  for (const centre of centres) expect(previewArea(s,"mage",shards,centre)).toBeTruthy();
  for (const centre of [at(4,5),at(3,4),at(4,3)]) {
    expect(previewArea(s,"mage",shards,centre)).toBeNull();
    expect(beginChannel(s,"mage",shards,{kind:"area",centre})).toBe(s);
  }
});
