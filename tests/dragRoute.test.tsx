import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { isDoubleTap, DOUBLE_TAP_MS } from "../components/gridTap";
import { BattleActions } from "../components/BattleActions";
import { endPhase, selectUnit, type BattleState, type Tile } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { dragMove, extendRoute, moveUnit, moveUnitById, undoMove } from "../src/engine/core/movement";
import { useItem, useSkill } from "../src/engine/core/skills";
import { releasePress, trackPress, type GridPress } from "../src/engine/scene/gridPointer";
import { prepareBattle } from "../src/translate/prepareBattle";

const tile = (column: number, row: number) => ({ column, row });
const centre = tile(4,4);
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function setup(id = "scout") {
  const state = selectUnit(prepareBattle("the-proving-ground")!.initialState!, id);
  Object.assign(unit(state,id), centre, { facing: "right" });
  return state;
}

test.each([
  ["up", [tile(4,1), tile(3,2), tile(5,4)]],
  ["down", [tile(5,4), tile(4,8), tile(5,7)]],
  ["left", [tile(4,3), tile(0,4), tile(2,3)]],
  ["right", [tile(8,5), tile(4,3), tile(7,4)]],
  ["right", [tile(4,1), tile(6,4)]], // equal count, nearer
  ["up", [tile(2,4), tile(6,4), tile(4,6), tile(4,2)]],
  ["down", [tile(6,4), tile(2,4), tile(4,6)]],
  ["left", [tile(6,4), tile(2,4)]],
  ["down", [tile(7,7)]], // exact diagonal
] as const)("tap faces %s from the destination for opponents at %j", (expected, positions) => {
  const s = setup();
  const scout = Object.assign(unit(s,"scout"), tile(3,5));
  const enemies = s.units.filter(u => u.faction === "enemy");
  s.units = [scout, ...positions.map((pos,i) => ({ ...enemies[i], ...pos }))];
  const copy = structuredClone(s);
  const moved = moveUnit(s,4,4);
  expect(unit(moved,"scout")).toMatchObject({ ...centre, facing:expected });
  expect(undoMove(moved)).toEqual(copy);
  expect(s).toEqual(copy);
});

test("enemy movement counts only standing opponents, even if hidden", () => {
  const s = endPhase(setup());
  const enemy = Object.assign(unit(s,"enemy_guard"), tile(4,6));
  const scout = { ...unit(s,"scout"), ...tile(1,4), stealth:{ hidden:true, bonus:.5 } };
  const fighter = { ...unit(s,"fighter"), ...tile(4,3), downed:true };
  const guard = { ...unit(s,"guard"), ...tile(4,2), defeated:true };
  const mage = { ...unit(s,"mage"), ...tile(4,1), fled:true };
  s.units = [enemy, scout, fighter, guard, mage];
  expect(unit(moveUnitById(s,enemy.id,centre),enemy.id).facing).toBe("left");
  Object.assign(fighter, { downed:false });
  Object.assign(guard, { defeated:false });
  expect(unit(moveUnitById(s,enemy.id,centre),enemy.id).facing).toBe("up");
});

test.each([
  [0,-1,"up"], [0,1,"down"], [-1,0,"left"], [1,0,"right"],
] as const)("one step and full Move drags can finish facing %s,%s (%s)", (dx,dy,facing) => {
  const s = setup();
  const scout = unit(s,"scout");
  const end = tile(4+dx,4+dy);
  // The long route takes a bend and approaches a tile along the same axis.
  const full = [centre, tile(4+dy,4+dx), tile(4+dy+dx,4+dx+dy),
    tile(4+dy+2*dx,4+dx+2*dy), tile(4+2*dx,4+2*dy), tile(4+3*dx,4+3*dy)];
  expect(full.length-1).toBe(scout.stats.move);
  for (const path of [[centre,end],full]) {
    const dest = path.at(-1)!;
    const moved = dragMove(s,path,dest);
    expect(unit(moved,scout.id)).toMatchObject({ ...dest, facing, hasMoved:true, hasActed:false });
    expect(moved.selectedUnitId).toBe("scout");
    expect(undoMove(moved)).toEqual(s);
  }
});

test("illegal steps are ignored and an over-budget detour cannot use a shorter route on release", () => {
  const s = setup();
  const scout = unit(s,"scout");
  Object.assign(unit(s,"enemy_guard"), tile(4,3));
  const start = [centre];
  for (const dest of [tile(4,3),tile(5,5),tile(6,4)]) {
    expect(extendRoute(s,scout,start,dest)).toBe(start);
    expect(dragMove(s,[centre,dest],dest)).toBe(s);
  }
  const full = [centre,tile(5,4),tile(6,4),tile(6,5),tile(6,6),tile(5,6)];
  expect(extendRoute(s,scout,full,tile(4,6))).toBe(full);
  expect(dragMove(s,[...full,tile(4,6)],tile(4,6))).toBe(s);
  expect(extendRoute(s,scout,full,tile(5,4))).toEqual(full.slice(0,2));
  expect(extendRoute(s,scout,full,centre)).toEqual(start);
});

test("only a stationary press reports a tap, even if a drag is cancelled or backtracks to the start", () => {
  const s = setup();
  const origin: GridPress = { origin:centre, time:100, mover:unit(s,"scout"), route:null };
  const end = tile(4,3);
  const dragged = trackPress(s,origin,end);
  const back = trackPress(s,dragged,centre);
  const cancelled = { state:s, tap:null };
  expect(releasePress(s,trackPress(s,origin,centre),centre).tap).toEqual(centre);
  const release = releasePress(s,dragged,end);
  expect(release).toEqual({ tap:null, state:moveUnit(s,4,3) });
  const previous = release.tap && { ...release.tap, time:origin.time };
  expect(isDoubleTap(previous, { ...end, time:150 }, DOUBLE_TAP_MS)).toBe(false);
  expect(releasePress(s,back,centre)).toEqual(cancelled);
  expect(releasePress(s,dragged,tile(5,3))).toEqual(cancelled);
  expect(releasePress(s,dragged,null)).toEqual(cancelled);
  expect(releasePress(s,dragged,tile(-1,3))).toEqual(cancelled);
  expect(releasePress(s,trackPress(s,{...origin,mover:undefined},end),end)).toEqual(cancelled);
  Object.assign(unit(s,"guard"),end);
  expect(releasePress(s,trackPress(s,origin,end),end)).toEqual(cancelled);
});

test("Wait advertises its dialog for a Guard before and after using an item", () => {
  const s = setup("guard");
  function hint(state: BattleState) {
    const selected = state.units.find(u => u.id === state.selectedUnitId);
    const html = renderToStaticMarkup(<BattleActions state={state} selected={selected} sheet={false}
      canAttack={false} setFocus={() => {}} apply={() => {}} />);
    const wait = html.split("</button>").find(button => button.endsWith("Wait"));
    expect(wait).toBeDefined();
    return wait?.includes('aria-haspopup="dialog"');
  }
  expect(hint(s)).toBe(true);
  expect(hint(moveUnit(s,4,5))).toBe(true);
  expect(hint(setup("fighter"))).toBe(false);
  expect(hint({...s,selectedUnitId:null})).toBe(false);
  Object.assign(unit(s,"enemy_fighter"),tile(4,3));
  s.bag = [{ id:"bandage", count:1 }];
  unit(s,"guard").hp -= 5;
  const healed = useItem(s,"bandage","guard");
  expect(healed.selectedUnitId).toBe("guard");
  expect(hint(healed)).toBe(true);
  for (const after of [attackUnit(s,"enemy_fighter"),useSkill(s,"guard_bash","enemy_fighter")]) {
    expect(after.selectedUnitId).toBe("guard");
    expect(hint(after)).toBe(false);
  }
});

test.each(["recovery","stealth"] as const)("lowering a shield still runs %s at the same phase start", effect => {
  const s = setup("guard");
  const guard = unit(s,"guard");
  guard.shield = { fraction:.5, priorFacing:"up" };
  if (effect === "recovery") Object.assign(guard,{ hp:20,recovery:.2 });
  else guard.stealth = { hidden:true,bonus:.5 };
  const next = endPhase(endPhase(s));
  const after = unit(next,"guard");
  expect(after.shield).toBeUndefined();
  expect(guard.shield).toBeDefined();
  if (effect === "recovery") {
    expect(after).toMatchObject({ hp:32,recovery:.1 });
    expect(next.log.at(-1)).toMatchObject({ type:"recovered",healed:12 });
  } else expect(after.stealth).toEqual({ hidden:false,bonus:.5 });
});
