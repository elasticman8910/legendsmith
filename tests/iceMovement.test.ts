import { priorityAction } from "./priorityAction";
import { expect, test, vi } from "vitest";
import { castArea } from "../src/engine/core/area";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { inspectionArea } from "../src/engine/core/boardReach";
import { attackUnitById, previewAttack, strikeIllusion } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { enemyReach } from "../src/engine/core/enemyReach";
import { moveLeft } from "../src/engine/core/ice";
import { moveUnitById, reachableTiles, undoMove } from "../src/engine/core/movement";
import { iceMarks } from "../src/engine/scene/iceArt";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const foe = "enemy_fighter";
const at = (column: number, row = 5) => ({ column, row });
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

function position(marker: number) {
  const s = allied();
  s.phase = "enemy";
  s.units = [unit(s,"scout"),unit(s,foe)];
  Object.assign(unit(s,"scout"), at(9), { illusion:at(marker) });
  Object.assign(unit(s,foe), at(0));
  return s;
}

test.each([[3,1],[4,2],[5,2]])("Chilled Move %i becomes %i", (move, left) => {
  const u = unit(position(1),foe);
  expect(moveLeft({...u, stats:{...u.stats,move},chill:1})).toBe(left);
});

test.each([[1,2],[3,3]])("entering ice on step %i limits movement and Reach", (entry, last) => {
  const s = position(entry);
  const options = reachableTiles(s,foe);
  expect(options).toContainEqual(at(last));
  expect(options).not.toContainEqual(at(last+1));
  expect(inspectionArea(s,foe)?.move).toEqual(options);
  expect(enemyReach(s)).toContainEqual(at(last+1));
  expect(enemyReach(s)).not.toContainEqual(at(last+2));
  const moved = moveUnitById(s,foe,at(last));
  expect(unit(moved,foe)).toMatchObject({ ...at(last), chill:1 });
  expect(unit(moved,"scout").illusion).toEqual(at(entry));
  expect(moveUnitById(s,foe,at(last+1))).toBe(s);
});

test("a warmer path can still reach around the ice", () => {
  const s = position(1);
  const moved = unit(moveUnitById(s,foe,at(3,4)),foe);
  expect(moved).toMatchObject(at(3,4));
  expect(moved.chill).toBeUndefined();
});

test.each([1,2,3])("enemy obeys %i stacks, including when already adjacent", stacks => {
  const s = position(7);
  unit(s,foe).chill = stacks;
  const next = nextEnemyAction(s);
  expect(unit(next,foe).column).toBe(stacks === 1 ? 2 : 0);
  if (stacks === 3) {
    expect(next).toBe(s);
    expect(enemyReach(s)).toEqual([]);
  }
  expect(unit(endPhase(next),foe).chill).toBeUndefined();
  const target = unit(s,"scout");
  target.column = 1;
  const hp = unit(nextEnemyAction(s),"scout").hp;
  expect(hp < target.hp).toBe(stacks !== 3);
});

test("enemy attacks the empty mark only if it cannot damage a real unit", () => {
  const s = position(2);
  const next = priorityAction(s);
  expect(unit(next,foe)).toMatchObject({ ...at(1), hasAttacked:true });
  expect(unit(next,"scout").illusion).toBeUndefined();
  expect(unit(next,"scout").hp).toBe(unit(s,"scout").hp);
  unit(s,"scout").column = 3;
  const attack = priorityAction(s);
  expect(unit(attack,"scout").hp).toBeLessThan(unit(s,"scout").hp);
  expect(unit(attack,"scout").illusion).toEqual(at(2));
});

test("an attack on an occupant breaks the illusion, attacking the floor is then illegal", () => {
  const s = position(1);
  unit(s,"scout").column = 1;
  expect(strikeIllusion(s,foe,at(1))).toBe(s);
  expect(unit(attackUnitById(s,foe,"scout"),"scout").illusion).toBeUndefined();
});

test("a downed caster loses the illusion, chill and its unused ice", () => {
  const s = position(7);
  s.units.push(unit(allied(),"guard"));
  Object.assign(unit(s,"scout"),at(1),{hp:1, chill:2, iced:true});
  const fallen = unit(attackUnitById(s,foe,"scout"),"scout");
  expect(fallen.downed).toBe(true);
  expect(fallen.illusion).toBeUndefined();
  expect(fallen.iced).toBeUndefined();
  expect(fallen.chill).toBeUndefined();
});

function allied() {
  const s = fieldLineup(base, 4, defaultTicks(base), 10, {
    unit_scout:["speed","magic"], unit_class_mage:["speed","magic"],
  }, ["unit_scout:trickster","unit_class_mage:trickster"]);
  s.phase = "ally";
  Object.assign(unit(s,"scout"), at(9), { illusion:at(1) });
  Object.assign(unit(s,foe),at(2));
  Object.assign(unit(s,"mage"),at(0));
  return s;
}

test("the floor does not intercept a shot or break when a shot crosses it", () => {
  const s = allied();
  expect(previewAttack(s,"mage",foe)?.hit.id).toBe(foe);
  expect(unit(attackUnitById(s,"mage",foe),"scout").illusion).toEqual(at(1));
});

test("another allied Trickster gains ice on entry, an ordinary ally gets no ice or chill", () => {
  const s = allied();
  s.selectedUnitId = "mage";
  const moved = moveUnitById(s,"mage",at(1));
  expect(unit(moved,"mage").iced).toBe(true);
  expect(unit(moved,"mage").chill).toBeUndefined();
  expect(unit(undoMove(moved),"mage").iced).toBeUndefined();
  Object.assign(unit(s,"guard"),at(1,4));
  const guard = unit(moveUnitById(s,"guard",at(1)),"guard");
  expect(guard).toMatchObject(at(1));
  expect(guard.iced).toBeUndefined();
  expect(guard.chill).toBeUndefined();
});

test.each([["fighter","sweep"],["mage","flame_cross"]])("%s clears an empty illusion with %s", (id,skill) => {
  const s = allied();
  Object.assign(unit(s,"fighter"),at(1,6));
  s.selectedUnitId = id;
  const result = castArea(s,id,skill,at(1));
  expect(unit(result,"scout").illusion).toBeUndefined();
});

test.each([1,2,3])("draws %i ice pips", chill => {
  const fill = vi.fn();
  const ctx = { fill, beginPath(){}, moveTo(){}, lineTo(){}, closePath(){}, stroke(){} };
  iceMarks(ctx as unknown as CanvasRenderingContext2D,{...unit(position(1),foe),chill});
  expect(fill).toHaveBeenCalledTimes(chill);
});
