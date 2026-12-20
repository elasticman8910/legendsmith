import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitDetails } from "../components/UnitDetails";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState, type Tile } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnit, attackUnitById } from "../src/engine/core/combat";
import { faceOpponents, frontTiles, rearTiles } from "../src/engine/core/facing";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { arrivalRoutes, changeArrival, moveUnit, moveUnitById, undoMove } from "../src/engine/core/movement";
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
] as const)("move to %i,%i ends facing %s on a shortest path", (column,row,facing) => {
  const s = scoutAtCentre();
  const moved = moveUnit(s, column, row);
  const { route, unit: scout } = arrivalRoutes(moved)!;
  expect(scout.facing).toBe(facing);
  expect(route[0]).toEqual(tile(4,4));
  expect(route.at(-1)).toEqual(tile(column,row));
  expect(route).toHaveLength(Math.abs(column-4) + Math.abs(row-4) + 1);
  expect(undoMove(moved)).toEqual(s);
});

test("route choices include each free side, omit the current one and allow repeated changes", () => {
  const start = scoutAtCentre();
  const moved = moveUnit(start, 5, 5);
  const copy = structuredClone(moved);
  expect(arrivalRoutes(moved)!.alternatives).toEqual([tile(5,6),tile(4,5),tile(6,5)]);
  expect(changeArrival(moved, tile(5,4))).toBe(moved);
  const fromLeft = changeArrival(moved, tile(4,5));
  expect(arrivalRoutes(fromLeft)!.route).toEqual([tile(4,4),tile(4,5),tile(5,5)]);
  expect(arrivalRoutes(fromLeft)!.alternatives).toContainEqual(tile(5,4));
  const fromRight = changeArrival(fromLeft, tile(6,5));
  expect(arrivalRoutes(fromRight)!.route).toHaveLength(5);
  expect(arrivalRoutes(fromRight)!.route.at(-2)).toEqual(tile(6,5));
  expect(fromRight).toEqual({ ...moved, units: moved.units.map(u => u.id === "scout" ? { ...u, facing: "left" } : u) });
  expect(undoMove(fromRight)).toEqual(start);
  expect(moved).toEqual(copy);
  expect(arrivalRoutes(waitUnit(moved))).toBeNull();
  expect(arrivalRoutes(endPhase(moved))).toBeNull();
});

test("arrival rejects occupied, too distant and off-board sides even when passage is legal", () => {
  const s = scoutAtCentre();
  Object.assign(unit(s, "guard"), tile(5,4));
  Object.assign(unit(s, "enemy_guard"), tile(4,5), { downed: true });
  const moved = moveUnit(s, 5, 5);
  expect(arrivalRoutes(moved)!.alternatives).toEqual([tile(5,6),tile(6,5)]);
  expect(changeArrival(moved, tile(4,5))).toBe(moved);
  const edge = moveUnit(s, 0, 4);
  expect(arrivalRoutes(edge)!.alternatives).toEqual([]);
  expect(changeArrival(edge, tile(0,3))).toBe(edge);
  expect(changeArrival(edge, tile(-1,4))).toBe(edge);
});

test("a wall forces a different last step, and revealed Stealth permits passing through opponents", () => {
  const s = scoutAtCentre();
  Object.assign(unit(s,"enemy_fighter"), tile(5,4));
  const blocked = moveUnit(s, 6, 5);
  expect(arrivalRoutes(blocked)!.route).toEqual([tile(4,4),tile(4,5),tile(5,5),tile(6,5)]);
  unit(s,"scout").stats.move = 3;
  expect(arrivalRoutes(moveUnit(s,6,5))!.alternatives).toEqual([]);
  unit(s,"scout").stealth = { hidden: false, bonus: .5 };
  const through = changeArrival(moveUnit(s,6,5), tile(6,4));
  expect(arrivalRoutes(through)!.route).toEqual([tile(4,4),tile(5,4),tile(6,4),tile(6,5)]);
  Object.assign(unit(s, "enemy_guard"), tile(5,5));
  expect(unit(moveUnit(s,6,5),"scout").facing).toBe("right");
  delete unit(s,"scout").stealth;
  expect(moveUnit(s,6,5)).toBe(s);
});

test("auto-wait keeps the route editable without selecting or spending anything", () => {
  const s = selectUnit(setup(), "fighter");
  unit(s, "fighter").cooldowns.sweep = 0; // No ready area skill to prevent auto-wait.
  const moved = moveUnit(s, 2, 8);
  expect(moved.selectedUnitId).toBeNull();
  const changed = changeArrival(moved, tile(3,8));
  expect(unit(changed, "fighter")).toMatchObject({ facing: "left", hasMoved: true, hasActed: true });
  expect(changed).toMatchObject({ selectedUnitId: null, undoableUnitId: "fighter", log: [] });
  expect(undoMove(changed)).toEqual(s);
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
  expect(arrivalRoutes(moved)).toBeNull();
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

test("the unit panel shows facing and only offers route help with alternatives", () => {
  const scout = unit(scoutAtCentre(),"scout");
  const panel = (inspecting: boolean) => renderToStaticMarkup(
    <UnitDetails unit={scout} inspecting={inspecting} routeHint={!inspecting} />);
  expect(panel(true)).toContain("Facing left");
  expect(panel(true)).not.toContain("gold-edged");
  expect(panel(false)).toContain("Tap a gold-edged square to arrive from that side.");
});

test("a forced detour uses the actual final step, even on a straight displacement", () => {
  const s = scoutAtCentre();
  Object.assign(unit(s,"enemy_fighter"), tile(5,4));
  const moved = moveUnit(s,6,4);
  const { route, unit: scout } = arrivalRoutes(moved)!;
  expect(route).toHaveLength(5);
  expect(route).not.toContainEqual(tile(5,4));
  expect(route.at(-2)).toEqual(tile(6,3));
  expect(scout.facing).toBe("down");
});

test("a caster turns to a followed unit, and its later release leaves facing alone", () => {
  const s = selectUnit(setup("the-ember-circle"), "mage");
  const begun = beginChannel(s,"mage","firestorm",{ kind:"unit", unitId:"hero" });
  expect(unit(begun,"mage").facing).toBe("left");
  const moved = moveUnit(begun,7,9);
  expect(unit(moved,"mage").facing).toBe("right");
  expect(arrivalRoutes(moved)).toBeNull();
  expect(undoMove(moved)).toEqual(begun);
  const released = endPhase(endPhase(moved));
  expect(released.log.at(-1)).toMatchObject({ type: "cast", released: true });
  expect(unit(released,"mage").facing).toBe("right");
});
