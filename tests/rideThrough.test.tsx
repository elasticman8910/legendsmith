import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitDetails } from "../components/UnitDetails";
import { areaCentres, previewArea, skillDescription } from "../src/engine/core/area";
import type { BattleState, Tile } from "../src/engine/core/battleState";
import { attackUnit, hitResult } from "../src/engine/core/combat";
import { moveLeft } from "../src/engine/core/ice";
import { moveUnit, undoableUnit } from "../src/engine/core/movement";
import { canMount, dismount, mount, syncHorses } from "../src/engine/core/riding";
import { skillStatus, useSkill } from "../src/engine/core/skills";
import { at, get, skill } from "./lightningSetup";
import { riding } from "./outriderSetup";

const ride = skill("ride_through");
function preview(state: BattleState, stop: Tile) {
  const p = previewArea(state, state.selectedUnitId!, ride.id, stop);
  return p && "ride" in p ? p : null;
}

test.each([15,16,18,19])("Outrider steps at level %i", level => {
  const { state, user, foe } = riding("daggers", "scout", false, level);
  const up = mount(dismount(state));
  const rider = get(up, user.id);
  expect(rider.mounted).toBe(true);
  expect(rider.hasAttacked).toBe(level < 16);
  expect(get(attackUnit(up, foe.id), foe.id).hp < foe.hp).toBe(level >= 16);
  expect(!!preview(up, at(6))).toBe(level >= 19);
  const text = renderToStaticMarkup(<UnitDetails unit={rider} inspecting={false}/>);
  expect(text.includes("Mounted · +1 Move · free to mount")).toBe(level >= 16);
});

test("Borrow a horse for free, keep the spent steps and Charge", () => {
  const { state, horse } = riding("daggers","scout",true);
  const foot = dismount(state);
  Object.assign(get(foot,"guard"), at(2));
  const ready = dismount(syncHorses({ ...moveUnit(foot,4,4), selectedUnitId:"guard" }));
  const arrived = moveUnit(ready,4,5);
  const up = mount(arrived);
  expect(get(up,horse.id).companion?.coveredBy).toBe("guard");
  expect(get(up,"guard").hasAttacked).toBe(false);
  expect(moveLeft(get(up,"guard"))).toBe(2);
  const again = mount(dismount(up));
  expect(moveLeft(get(again,"guard"))).toBe(2);
  expect(previewArea(again,"guard","charge",at(5))?.hits).toHaveLength(1);
});

test("Stealth dismounts, then Horsemanship lets the rider mount without a second action", () => {
  const {state,user} = riding();
  const hidden = useSkill(state,"stealth",user.id);
  expect(canMount(hidden,get(hidden,user.id))).toBe(true);
  expect(get(mount(hidden),user.id)).toMatchObject({ mounted:true, hasAttacked:true });
  expect(mount(moveUnit(hidden,3,5)).units.find(u => u.id === user.id)?.mounted).toBeFalsy();
});

test.each([[1,0],[-1,0],[0,1],[0,-1]])("Ride Through in direction %i,%i", (dx,dy) => {
  const {state,user,foe,horse} = riding();
  Object.assign(foe,at(4+dx,5+dy));
  const stop = at(4+dx*2,5+dy*2);
  expect(areaCentres(user,ride,state)).toContainEqual(stop);
  const p = preview(state,stop)!;
  expect(p.hits).toHaveLength(1);
  expect(p.ride.stop).toEqual(stop);
  expect(get(p.result,user.id)).toMatchObject({ ...stop, mounted:true, hasMoved:true, hasAttacked:true,
    hasActed:true, cooldowns:{ ride_through:2 } });
  expect(get(p.result,horse.id)).toMatchObject(stop);
  expect(undoableUnit(p.result)).toBeNull();
});

test.each(["sword","daggers","lance"])("%s hits each enemy once in order and spares allies and bystanders", weapon => {
  const {state,user,foe} = riding(weapon);
  Object.assign(user, { exactSpeed: 100 });
  const ally = get(state,"mage");
  Object.assign(ally,at(6));
  const second = Object.assign(get(state,"enemy_mage"),at(7));
  const third = Object.assign(get(state,"enemy_guard"),at(8));
  Object.assign(get(state,"enemy_scout"),at(5,6));
  expect(preview(state,at(6))).toBeNull();
  const p = preview(state,at(9))!;
  expect(p.hits.map(h => h.hit.id)).toEqual([foe.id,second.id,third.id]);
  expect(get(p.result,ally.id).hp).toBe(ally.hp);
  for (const h of p.hits) {
    expect(h.damage).toBe(Math.round(hitResult(user,h.hit).damage * .75));
    expect(h.secondDamage).toBeUndefined();
    expect(get(p.result,h.hit.id).column).toBe(h.hit.column);
  }
});

test("Remaining mounted Move, foot limit and chill determine which free stops are offered", () => {
  const {state,user} = riding("sword","guard");
  expect(preview(state,at(8))).toBeTruthy();
  expect(preview(state,at(9))).toBeNull();
  const back = moveUnit(state,3,5);
  expect(preview(back,at(6))).toBeTruthy();
  expect(preview(back,at(7))).toBeNull();
  const foot = dismount(state);
  expect(preview(foot,at(6))).toBeTruthy();
  expect(preview(foot,at(7))).toBeNull();
  expect(skillDescription(ride,user.weapon,undefined,true)).toMatch(/2 squares on foot$/);
  user.chill = 1;
  expect(preview(state,at(6))).toBeTruthy();
  expect(preview(state,at(7))).toBeNull();
  user.chill = 2;
  expect(preview(state,at(6))).toBeNull();
});

test("No empty runs, diagonals, occupied stops or rides across downed units, rubble or boundaries", () => {
  const {state,user,foe} = riding();
  for (const tile of [at(2),at(5),at(6,6),at(10)]) expect(preview(state,tile)).toBeNull();
  state.rubble = [{ ...at(6), stacks:1, ownerId:foe.id }];
  expect(preview(state,at(7))).toBeNull();
  expect(skillStatus(state,user,ride)).toBe("No target in range");
  state.rubble = [];
  Object.assign(get(state,"mage"),at(6),{downed:true,hp:0});
  expect(preview(state,at(7))).toBeNull();
  foe.downed = true;
  expect(areaCentres(user,ride,state)).toEqual([]);
});

test("May stop on the first held square but cannot continue past either stance", () => {
  const {state,foe} = riding();
  foe.facing = "right";
  foe.shield = { holding:true, priorFacing:"up", fraction:.5 };
  expect(preview(state,at(6))).toBeTruthy();
  expect(preview(state,at(7))).toBeNull();
  delete foe.shield;
  foe.confronting = { priorFacing:"up" };
  expect(preview(state,at(7))).toBeNull();
});

test("Entering an enemy illusion reduces the budget from six to three", () => {
  const {state,foe} = riding();
  foe.illusion = at(6);
  const p = preview(state,at(7))!;
  expect(get(p.result,foe.id).illusion).toEqual(at(6));
  expect(preview(state,at(8))).toBeNull();
});

test("The stopping square is a ground aim, but Dazzled cannot reach past a unit", () => {
  const {state,user} = riding();
  user.blinded = true;
  expect(preview(state,at(6))).toBeTruthy();
  user.dazzled = 1;
  expect(preview(state,at(6))).toBeNull();
});

test.each(["fire","ice","lightning"] as const)("Each %s shield sees a physical hit from one square away", shield => {
  const {state,user,foe} = riding();
  Object.assign(foe,at(7),{ elementalShield:shield });
  const p = preview(state,at(8))!;
  expect(!!p.hits[0].burn).toBe(shield !== "lightning");
  expect(get(p.result,foe.id).elementalShield).toBe(shield === "lightning" ? shield : undefined);
  expect(get(p.result,user.id).chill ?? 0).toBe(shield === "ice" ? 1 : 0);
});

test("A lethal answer leaves rider and horse on the last free square and ends the hit list", () => {
  const {state,user,foe,horse} = riding();
  Object.assign(foe,at(6));
  Object.assign(get(state,"enemy_guard"),at(7),{ elementalShield:"fire" });
  const last = Object.assign(get(state,"enemy_mage"),at(8));
  user.hp = 1;
  const p = preview(state,at(9))!;
  expect(p.hits).toHaveLength(2);
  expect(get(p.result,last.id).hp).toBe(last.hp);
  expect(p.ride.stop).toEqual(at(5));
  expect(get(p.result,user.id)).toMatchObject({ ...at(5), downed:true });
  expect(get(p.result,horse.id)).toMatchObject({ ...at(5), companion:{ coveredBy:user.id } });
});

test("Free remount cannot restart movement after entering a held square", () => {
  const {state,foe} = riding();
  Object.assign(foe,at(6),{confronting:{priorFacing:"up"}});
  const arrived = moveUnit(state,5,5);
  const up = mount(dismount(arrived,at(5)));
  expect(get(up,"scout")).toMatchObject({ mounted:true, hasMoved:true, hasAttacked:false });
  expect(preview(up,at(7))).toBeNull();
  expect(moveUnit(up,5,4)).toBe(up);
  expect(attackUnit(up,foe.id)).not.toBe(up);
});

test("On foot the horse stays behind and is uncovered when the rider leaves", () => {
  const {state,user,horse} = riding();
  const { result } = preview(dismount(state),at(6))!;
  expect(get(result,user.id)).toMatchObject(at(6));
  expect(get(result,user.id).mounted).toBeFalsy();
  expect(get(result,horse.id)).toMatchObject(at(4));
  expect(get(result,horse.id).companion?.coveredBy).toBeUndefined();
});
