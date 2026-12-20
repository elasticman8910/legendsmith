import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitDetails } from "../components/UnitDetails";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState, type Tile } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnit, attackUnitById } from "../src/engine/core/combat";
import { faceOpponents, frontTiles, rearTiles } from "../src/engine/core/facing";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { dragMove, extendRoute, moveUnit, moveUnitById, undoMove } from "../src/engine/core/movement";
import { shortestRoute } from "../src/engine/core/reachability";
import { useItem, useSkill } from "../src/engine/core/skills";
import { silence } from "../src/engine/core/status";
import { prepareBattle } from "../src/translate/prepareBattle";

const tile = (column: number, row: number) => ({ column, row });
const setup = (id = "the-proving-ground") => prepareBattle(id)!.initialState!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

test("both sides face the nearest standing opponent, with vertical diagonal starts and side defaults", () => {
  const s = setup();
  expect(s.units.map(u => u.facing)).toEqual(["up","up","up","up","down","down","down","down","down"]);
  const ally = { ...s.units[0], ...tile(4,4), facing: "right" as const };
  const enemy = { ...unit(s, "enemy_guard"), ...tile(2,6) };
  const closer = { ...unit(s, "enemy_scout"), ...tile(5,4) };
  expect(faceOpponents([ally, enemy, closer]).map(u => u.facing)).toEqual(["right","up","left"]);
  expect(faceOpponents([ally, enemy, { ...closer, downed: true }])[0].facing).toBe("down");
  expect(faceOpponents([ally])[0].facing).toBe("up");
  expect(faceOpponents([{ ...enemy, facing: "left" }])[0].facing).toBe("down");
});

test.each([true, false])("formation uses only visible positions until start (ambush %s)", ambush => {
  const s = setup();
  const deployment = { columns: [1, 4] as [number, number], rows: [3, 3] as [number, number], ambush };
  const ally = { ...s.units[0], ...tile(1,3) };
  const enemy = { ...unit(s, "enemy_guard"), ...tile(6,1) };
  const initial = { ...s, units: [ally, enemy] };
  const f = openFormation(initial, deployment);
  expect(f.board.units[0].facing).toBe(ambush ? "up" : "right");
  const placed = formationTap(formationTap(f, ally), tile(2,3));
  expect(placed.board.units[0].facing).toBe(ambush ? "up" : "right");
  expect(startBattle(initial, placed, deployment)!.units.map(u => u.facing)).toEqual(["right", "left"]);
});

function scoutAtCentre() {
  const s = selectUnit(setup(), "scout");
  Object.assign(unit(s, "scout"), tile(4,4), { facing: "left" });
  return s;
}

test.each([
  [4,3,"up"], [4,5,"down"], [3,4,"left"], [5,4,"right"],
  [7,5,"right"], [5,7,"down"], [6,2,"up"], [2,6,"down"],
] as const)("without opponents, move to %i,%i ends facing %s on a shortest path", (column,row,facing) => {
  const s = scoutAtCentre();
  s.units = [unit(s,"scout")];
  const moved = moveUnit(s, column, row);
  const scout = unit(moved, "scout");
  const route = shortestRoute(s, unit(s,"scout"), tile(column,row));
  expect(scout.facing).toBe(facing);
  expect(route[0]).toEqual(tile(4,4));
  expect(route.at(-1)).toEqual(tile(column,row));
  expect(route).toHaveLength(Math.abs(column-4) + Math.abs(row-4) + 1);
  expect(undoMove(moved)).toEqual(s);
});

test("a dragged route can be shortened and redrawn before release", () => {
  const s = scoutAtCentre();
  const copy = structuredClone(s);
  const scout = unit(s, "scout");
  const start = tile(4,4);
  const path = [tile(4,5),tile(5,5),tile(5,4),tile(4,5),tile(4,6),tile(5,6),tile(5,5)]
    .reduce((route, next) => extendRoute(s, scout, route, next), [start]);
  expect(path).toEqual([start,tile(4,5),tile(4,6),tile(5,6),tile(5,5)]);
  const moved = dragMove(s, path, tile(5,5));
  expect(unit(moved,"scout")).toMatchObject({ column: 5, row: 5, facing: "up" });
  expect(undoMove(moved)).toEqual(s);
  expect(s).toEqual(copy);
  expect(dragMove(waitUnit(s), path, tile(5,5))).toEqual(waitUnit(s));
  expect(dragMove(endPhase(s), path, tile(5,5))).toEqual(endPhase(s));
});

test("a drag rejects occupied stops, excessive distances and off-board steps", () => {
  const s = scoutAtCentre();
  Object.assign(unit(s, "guard"), tile(5,4));
  Object.assign(unit(s, "enemy_guard"), tile(4,5), { downed: true });
  const start = tile(4,4);
  for (const middle of [tile(5,4),tile(4,5)]) {
    expect(dragMove(s,[start,middle],middle)).toBe(s);
    expect(unit(dragMove(s,[start,middle,tile(5,5)],tile(5,5)), "scout")).toMatchObject(tile(5,5));
  }
  const full = [start,tile(3,4),tile(2,4),tile(1,4),tile(0,4),tile(0,3)];
  expect(extendRoute(s,unit(s,"scout"),full,tile(0,2))).toBe(full);
  expect(dragMove(s,[...full,tile(0,2)],tile(0,2))).toBe(s);
  const edge = full.slice(0,-1);
  expect(extendRoute(s,unit(s,"scout"),edge,tile(-1,4))).toBe(edge);
});

test("a wall blocks a route, and revealed Stealth permits passing through opponents", () => {
  const s = scoutAtCentre();
  const scout = unit(s,"scout");
  Object.assign(unit(s,"enemy_fighter"), tile(5,4));
  const end = tile(6,5);
  expect(shortestRoute(s,scout,end)).toEqual([tile(4,4),tile(4,5),tile(5,5),end]);
  scout.stats.move = 3;
  const route = [tile(4,4),tile(5,4),tile(6,4),end];
  expect(dragMove(s,route,end)).toBe(s);
  scout.stealth = { hidden:false, bonus:.5 };
  expect(unit(dragMove(s,route,end),"scout")).toMatchObject({ ...end, facing:"down" });
  expect(dragMove(s,route.slice(0,2),tile(5,4))).toBe(s);
  Object.assign(unit(s, "enemy_guard"), tile(5,5));
  expect(unit(moveUnit(s,6,5),"scout")).toMatchObject({ ...end, facing:"up" });
  delete scout.stealth;
  expect(moveUnit(s,6,5)).toBe(s);
});

test("dragged moves still auto-wait and undo without spending anything", () => {
  const s = selectUnit(setup(), "fighter");
  unit(s, "fighter").cooldowns.sweep = 0;
  const moved = dragMove(s,[tile(3,9),tile(3,8),tile(2,8)],tile(2,8));
  expect(unit(moved, "fighter")).toMatchObject({ facing: "left", hasMoved: true, hasActed: true });
  expect(moved).toMatchObject({ selectedUnitId: null, undoableUnitId: "fighter", log: [] });
  expect(undoMove(moved)).toEqual(s);
});

test.each([
  [6,4,"up","right"], [4,2,"left","up"], [2,5,"up","left"], [3,6,"left","down"],
  [5,5,"up","down"], [5,5,"left","right"],
] as const)("attack toward %i,%i from %s faces %s", (column,row,from,expected) => {
  const s = selectUnit(setup("hold-the-pass"),"archer");
  Object.assign(unit(s,"archer"), tile(4,4), { facing: from });
  Object.assign(unit(s,"grunt_1"), tile(column,row), { facing: "left" });
  const hit = attackUnit(s,"grunt_1");
  expect(unit(hit,"archer").facing).toBe(expected);
  expect(unit(hit,"grunt_1").facing).toBe("left");
  expect(unit(waitUnit(hit),"archer").facing).toBe(expected);
});

test("an enemy moves and turns to its aim even when the shot is intercepted", () => {
  const s = endPhase(setup("hold-the-pass"));
  Object.assign(unit(s,"shooter_1"), tile(3,3));
  Object.assign(unit(s,"hero"), tile(6,6));
  Object.assign(unit(s,"knight"), tile(5,6));
  const moved = moveUnitById(s, "shooter_1", tile(4,5));
  expect(unit(moved,"shooter_1").facing).toBe("down");
  const hit = attackUnitById(moved, "shooter_1","hero");
  expect(hit.log.at(-1)).toMatchObject({ targetId: "knight", aimedId: "hero" });
  expect(unit(hit,"shooter_1").facing).toBe("right");
});

test("Bash faces the target without turning the pushed unit", () => {
  const s = selectUnit(setup(), "guard");
  Object.assign(unit(s,"enemy_fighter"), tile(4,8), { facing: "left" });
  unit(s,"guard").facing = "right";
  const bash = useSkill(s,"guard_bash","enemy_fighter");
  expect(unit(bash,"guard").facing).toBe("up");
  expect(unit(bash,"enemy_fighter")).toMatchObject({ row: 7, facing: "left" });
});

test("self, support, revival and silence leave the recipient facing the same way", () => {
  const s = selectUnit(setup("the-ember-circle"),"hero");
  Object.assign(unit(s,"hero"), { hp: 12, facing: "left" });
  Object.assign(unit(s,"knight"), { hp: 12, facing: "down" });
  const self = useSkill(s,"second_wind","hero");
  expect(unit(self,"hero")).toMatchObject({ facing: "left", hp: 20 });
  const healed = useItem(s,"healing_draught","knight");
  expect(unit(healed,"hero").facing).toBe("right");
  expect(unit(healed,"knight")).toMatchObject({ facing: "down", hp: 22 });
  Object.assign(unit(s,"knight"), { hp: 0, downed: true });
  const revived = useSkill(s,"field_dressing","knight");
  expect(unit(revived,"hero").facing).toBe("right");
  expect(unit(revived,"knight")).toMatchObject({ facing: "down", downed: false });
  expect(unit(silence(revived,"shooter","knight"),"knight").facing).toBe("down");
});

test("tile spells and channels turn on aim, with separate undo for channel and move", () => {
  const s = selectUnit(setup("the-ember-circle"), "mage");
  unit(s,"mage").facing = "left";
  expect(unit(castArea(s,"mage","flame_cross",tile(6,9)), "mage").facing).toBe("left");
  expect(unit(castArea(s,"mage","flame_cross",tile(7,7)), "mage").facing).toBe("up");
  const moved = moveUnit(s,6,8);
  const begun = beginChannel(moved,"mage","firestorm",{ kind:"area", centre: tile(8,8) });
  expect(unit(begun,"mage").facing).toBe("right");
  expect(undoMove(begun)).toEqual(moved);
  expect(undoMove(undoMove(begun))).toEqual(s);
});

test.each([["scout","stealth"],["enemy_monk","recovery"]])("%s keeps facing using %s", (id, skill) => {
  const s = setup();
  Object.assign(unit(s,id), { faction: "ally", facing: "left" });
  const used = useSkill(selectUnit(s,id),skill,id);
  expect(unit(used,id)).toMatchObject({ facing: "left", hasAttacked: true });
});

test.each([
  ["up",0,-1], ["down",0,1], ["left",-1,0], ["right",1,0],
] as const)("front and rear strips facing %s clip at both edges", (facing,dx,dy) => {
  const at = (t: Tile) => ({ ...t, facing });
  const strip = (sign: number) => [-1,0,1].map(i => tile(4+dx*sign+i*Math.abs(dy),4+dy*sign+i*Math.abs(dx)));
  expect(frontTiles(at(tile(4,4)))).toEqual(strip(1));
  expect(rearTiles(at(tile(4,4)))).toEqual(strip(-1));
  const corner = at(tile(dx < 0 ? 0 : 9,dy < 0 ? 0 : 9));
  expect(frontTiles(corner)).toEqual([]);
  expect(rearTiles(corner)).toHaveLength(2);
});

test("the unit panel shows facing without arrival instructions", () => {
  const scout = unit(scoutAtCentre(),"scout");
  const panel = (inspecting: boolean) => renderToStaticMarkup(
    <UnitDetails unit={scout} inspecting={inspecting} />);
  expect(panel(true)).toContain("Facing left");
  expect(panel(true)).not.toContain("gold-edged");
  expect(panel(false)).toContain("Facing left");
  expect(panel(false)).not.toContain("gold-edged");
});

test("a forced detour still takes a shortest route but faces the opponents", () => {
  const s = scoutAtCentre();
  Object.assign(unit(s,"enemy_fighter"), tile(5,4));
  const moved = moveUnit(s,6,4);
  const route = shortestRoute(s, unit(s,"scout"), tile(6,4));
  expect(route).toHaveLength(5);
  expect(route).not.toContainEqual(tile(5,4));
  expect(route.at(-2)).toEqual(tile(6,3));
  expect(unit(moved,"scout").facing).toBe("up");
});

test("a caster turns to a followed unit, and its later release leaves facing alone", () => {
  const s = selectUnit(setup("the-ember-circle"), "mage");
  const begun = beginChannel(s,"mage","firestorm",{ kind:"unit", unitId:"hero" });
  expect(unit(begun,"mage").facing).toBe("left");
  const moved = moveUnit(begun,7,9);
  expect(unit(moved,"mage").facing).toBe("up");
  expect(undoMove(moved)).toEqual(begun);
  const released = endPhase(endPhase(moved));
  expect(released.log.at(-1)).toMatchObject({ type: "cast", released: true });
  expect(unit(released,"mage").facing).toBe("up");
});
