import { expect, test } from "vitest";
import { previewArea } from "../src/engine/core/area";
import { moveUnit, undoableUnit } from "../src/engine/core/movement";
import { hitResult } from "../src/engine/core/combat";
import { dismount } from "../src/engine/core/riding";
import { skillStatus } from "../src/engine/core/skills";
import type { BattleState, Tile } from "../src/engine/core/battleState";
import { at, get, skill } from "./lightningSetup";
import { riding } from "./outriderSetup";

function charge(s: BattleState, tile: Tile = at(5)) {
  const p = previewArea(s, s.selectedUnitId!, "charge", tile);
  return p && "ride" in p ? p : null;
}

test.each([[1,0],[-1,0],[0,1],[0,-1]])("Charge %i,%i stops before its first enemy and spends both actions", (dx,dy) => {
  const { state, user, foe, horse } = riding();
  Object.assign(foe, at(4+dx*3, 5+dy*3));
  Object.assign(user, { exactSpeed: 100 });
  const p = charge(state, at(4+dx, 5+dy))!;
  const stop = at(4+dx*2, 5+dy*2);
  expect(p.hits).toHaveLength(1);
  expect(p.hits[0].damage).toBe(Math.round(hitResult(user, foe).damage * 1.5));
  expect(p.hits[0].secondDamage).toBeUndefined();
  expect(get(p.result, user.id)).toMatchObject({ ...stop, mounted: true, hasMoved: true,
    hasAttacked: true, hasActed: true, cooldowns: { charge: 1 } });
  expect(get(p.result, horse.id)).toMatchObject(stop);
  expect(undoableUnit(p.result)).toBeNull();
});

test("Charge uses the remaining route budget and only reaches two on foot", () => {
  const { state, foe } = riding("sword", "guard");
  Object.assign(foe, at(9));
  expect(charge(state)?.ride.stop).toEqual(at(8));
  const partial = moveUnit(state, 5, 4);
  Object.assign(get(partial, foe.id), at(9,4));
  expect(charge(partial, at(6,4))).toBeNull();
  Object.assign(get(partial, foe.id), at(8,4));
  expect(charge(partial, at(6,4))?.ride.stop).toEqual(at(7,4));
  const foot = dismount(state);
  expect(charge(foot)).toBeNull();
  Object.assign(get(foot, foe.id), at(6));
  expect(charge(foot)?.ride.stop).toEqual(at(5));
});

test("No target through a unit, a held tile, rubble or in an empty direction", () => {
  const { state, user, foe } = riding();
  Object.assign(foe, at(7));
  expect(charge(state, at(3))).toBeNull();
  expect(charge(state, at(5,4))).toBeNull();
  const ally = get(state, "mage");
  Object.assign(ally, at(5));
  expect(charge(state)).toBeNull();
  expect(skillStatus(state,user,skill("charge"))).toBe("No target in range");
  Object.assign(ally, at(2));
  state.rubble = [{ ...at(6), ownerId: foe.id, stacks: 1 }];
  expect(charge(state)).toBeNull();
  state.rubble = [];
  foe.shield = { holding: true, priorFacing: "up", fraction: .5 };
  foe.facing = "left";
  expect(charge(state)).toBeNull();
  delete foe.shield;
  foe.confronting = { priorFacing: "up" };
  expect(charge(state)).toBeNull();
});

test.each(["mage","enemy_mage"])("Lance also strikes %s behind the target", id => {
  const { state, user } = riding("lance");
  const extra = get(state,id);
  Object.assign(extra,at(6));
  const p = charge(state)!;
  expect(p.hits.map(h => h.hit.id)).toEqual(["enemy_fighter",id]);
  expect(p.friendly).toBe(id==="mage");
  expect(p.hits[1].damage).toBe(Math.round(hitResult(user, extra).damage * 1.5));
});

test.each([false,true])("Sword pushes unless blocked (%s)", blocked => {
  const { state, foe } = riding("sword");
  if (blocked) Object.assign(get(state,"mage"),at(6));
  const p = charge(state)!;
  expect(p.ride.push?.blocked).toBe(blocked);
  expect(get(p.result,foe.id).column).toBe(blocked ? 5 : 6);
});

test.each([0,1,2])("Daggers thrown at %i side enemies from start through stop, sparing allies", n => {
  const { state, foe, user } = riding();
  Object.assign(foe, at(7));
  Object.assign(get(state,"mage"),at(5,6));
  if (n) Object.assign(get(state,"enemy_guard"),at(4,4));
  if (n===2) Object.assign(get(state,"enemy_mage"),at(6,6));
  const p = charge(state)!;
  expect(p.hits).toHaveLength(n+1);
  expect(p.friendly).toBe(false);
  for (const h of p.hits.slice(1)) {
    expect(h.damage).toBe(Math.round(hitResult(user,h.hit).damage / 2));
    expect(h.secondDamage).toBeUndefined();
  }
});

test.each(["fire","ice","lightning"] as const)("Physical charge at the stop against %s", shield => {
  const { state, foe } = riding("lance");
  Object.assign(foe,at(7));
  foe.elementalShield = shield;
  const behind = get(state,"enemy_guard");
  Object.assign(behind,at(8));
  behind.elementalShield = shield;
  const p = charge(state)!;
  expect(!!p.hits[0].burn).toBe(shield !== "lightning");
  expect(!!p.hits[1].burn).toBe(shield !== "fire");
  expect(get(p.result,foe.id).elementalShield).toBe(shield === "lightning" ? shield : undefined);
});

test("Blind direction still works, Dazzled only strikes next to the rider", () => {
  const { state, foe, user } = riding("lance");
  user.dazzled = 1;
  user.blinded = true;
  Object.assign(get(state,"enemy_guard"),at(6));
  expect(charge(state)?.hits).toHaveLength(1);
  Object.assign(foe,at(7));
  expect(charge(state)).toBeNull();
});

test("Sword Charge throws a mounted target and leaves the horse at the point of impact", () => {
  const { state, foe } = riding("sword","guard",true);
  Object.assign(foe,at(8));
  const other = get(state,"scout"), horse = get(state,"scout_horse");
  Object.assign(other,at(6),{ faction:"enemy" });
  Object.assign(horse,at(6),{ faction:"enemy" });
  const p = charge(state)!;
  expect(get(p.result,other.id).column).toBe(7);
  expect(get(p.result,other.id).mounted).toBeFalsy();
  expect(get(p.result,horse.id)).toMatchObject(at(6));
  expect(get(p.result,horse.id).companion?.coveredBy).toBeUndefined();
});

test("The horse arrives even if damage back downs the rider", () => {
  const { state, user, foe, horse } = riding();
  Object.assign(foe,at(7),{ elementalShield:"fire" });
  user.hp = 1;
  const p = charge(state)!;
  expect(get(p.result,user.id)).toMatchObject({ ...at(6), downed:true });
  expect(get(p.result,horse.id)).toMatchObject({ ...at(6), companion:{ coveredBy:user.id } });
});
