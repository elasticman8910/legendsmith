import { priorityAction } from "./priorityAction";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { SkillList } from "../components/BattleSkills";
import { ShieldChoice } from "../components/Shield";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { attackDestination, inspectionArea } from "../src/engine/core/boardReach";
import { attackUnitById, effectiveDefense, hitResult, pushPlan, rearBonus } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { enemyReach } from "../src/engine/core/enemyReach";
import { heldTiles } from "../src/engine/core/facing";
import { dragMove, moveUnitById, reachableTiles, undoMove } from "../src/engine/core/movement";
import { canRaiseShield, raiseShield } from "../src/engine/core/shield";
import { skillOptions, useSkill } from "../src/engine/core/skills";
import { rearTargets } from "../src/engine/scene/feedback";
import { classLabel } from "../src/engine/scene/token";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions } from "../src/translate/promotions";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage"];
const focus = focusForParty();
const tile = (column: number, row: number) => ({ column, row });
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function lab() {
  const s = fieldLineup(base, 4, team, 10, focus, team);
  s.phase = "ally";
  s.selectedUnitId = "guard";
  return s;
}

test("shown Speed and Defense gate both pairs at level ten and variants retain suffixes", () => {
  const promotions = ["unit_scout", "unit_guard", "unit_scout_attack", "unit_guard_hp"];
  const trained = { ...focus, unit_scout_attack: ["speed" as const], unit_guard_hp: ["defense" as const] };
  expect(eligiblePromotions({ promotions }, 5, trained, base)).toEqual([]);
  expect(eligiblePromotions({ promotions }, 10, focus, base)).toEqual(promotions.slice(0, 2));
  expect(eligiblePromotions({ promotions }, 10, trained, base)).toEqual(promotions);
  const party = fieldLineup(base, 4, promotions, 10, trained, promotions).units.slice(0,4);
  expect(party.map(u => [u.name, classLabel(u.rosterRef, u.name, u.promotedLetters)])).toEqual([
    ["Guardian","GD"], ["HP Guardian","GDh"], ["Assassin","AS"], ["Attack Assassin","ASa"],
  ]);
});

test("Backstab has no active button, target or cooldown", () => {
  const state = lab();
  const user = unit(state,"scout");
  state.selectedUnitId = user.id;
  expect(user.skills.find(s => s.id === "backstab")).not.toHaveProperty("cooldown");
  expect(skillOptions(state,user.id,"backstab")).toEqual([]);
  const html = renderToStaticMarkup(<SkillList state={state} user={user} choose={vi.fn()} cancel={vi.fn()} />);
  expect(html).toContain('<div class="passive"><b>Backstab');
});

test("rear marker and both hits use the same three squares and final shot step", () => {
  const s = lab();
  const user = unit(s,"scout");
  const hit = unit(s,"enemy_fighter");
  Object.assign(hit, tile(4,4), { facing: "up", exactSpeed: 10 });
  Object.assign(user, { exactSpeed: 20 });
  hit.stats = { ...hit.stats, defense: 10 };
  for (const [x,y] of [[3,3],[4,3],[5,3],[3,4],[5,4],[3,5],[4,5],[5,5],[4,8],[8,5]]) {
    const rear = y > 4 && x < 6;
    const attacker = { ...user, ...tile(x,y) };
    expect(rearBonus(attacker,hit)).toBe(rear ? .5 : 0);
    expect(rearTargets(attacker,[{aimed: hit,hit}])).toEqual(rear ? [hit] : []);
    const damage = rear ? 24 : 16;
    expect(hitResult(attacker,hit,true)).toMatchObject({ damage, secondDamage: damage });
    const hidden = { ...attacker, stealth: { hidden: false, bonus: .5 } };
    expect(hitResult(hidden,hit,true)).toMatchObject({ damage: damage+8, secondDamage: damage+8 });
  }
});

test("enemy Assassin prefers a reachable rear hit to striking directly", () => {
  const s = lab();
  s.phase = "enemy";
  s.selectedUnitId = null;
  const assassin = unit(s,"enemy_scout");
  const victim = unit(s,"fighter");
  Object.assign(assassin,tile(4,3));
  Object.assign(victim,tile(4,4),{ facing:"up" });
  s.units = [assassin,victim];
  expect(unit(nextEnemyAction(s),assassin.id)).toMatchObject(tile(4,5));
});

function line() {
  const s = lab();
  const guard = unit(s,"guard");
  const monk = unit(s,"enemy_monk");
  Object.assign(guard,tile(4,4));
  Object.assign(monk,tile(5,2));
  s.units = [guard,monk];
  return raiseShield(s,"up","guard",true);
}

test("holding stops the next step, including Stealth, but allows an attack and departure", () => {
  const held = line();
  const guard = unit(held,"guard");
  expect(heldTiles(guard)).toEqual(expect.arrayContaining([tile(3,4),tile(4,3),tile(5,4)]));
  expect(heldTiles(guard)).toHaveLength(3);
  expect(unit(undoMove(held),"guard").shield).toBeUndefined();
  const id = "enemy_monk";
  const s = endPhase(held);
  for (const stealth of [undefined, { hidden: false, bonus: .5 }]) {
    unit(s,id).stealth = stealth;
    expect(reachableTiles(s,id)).toContainEqual(tile(5,4));
    expect(reachableTiles(s,id)).not.toContainEqual(tile(5,5));
    expect(inspectionArea(s,id)!.move).toEqual(reachableTiles(s,id));
    expect(enemyReach(s)).not.toContainEqual(tile(5,6));
    expect(moveUnitById(s,id,tile(5,5))).toBe(s);
    const moved = moveUnitById(s,id,tile(5,4));
    expect(attackUnitById(moved,id,"guard").log.at(-1)).toMatchObject({ type: "attack" });
  }
  Object.assign(unit(s,id),tile(5,4));
  expect(reachableTiles(s,id)).toContainEqual(tile(5,5));
  expect(unit(endPhase(s),"guard").shield).toBeUndefined();
});

test("the holder shields and resists pushes, allies cross freely, opponents cannot drag or approach through", () => {
  const s = line();
  const guard = unit(s,"guard");
  const ally = unit(lab(),"fighter");
  Object.assign(ally,tile(5,2));
  ally.stats = { ...ally.stats, move: 3 };
  const foe = unit(s,"enemy_monk");
  Object.assign(foe,tile(5,6));
  expect(hitResult({...foe,...tile(4,3)},guard).damage).toBe(5);
  expect(pushPlan(s,tile(4,5),guard).blocked).toBe(true);
  s.units.push(ally);
  s.selectedUnitId = ally.id;
  expect(attackDestination(s,foe.id)).toEqual(tile(5,5));
  guard.faction = "enemy";
  expect(attackDestination(s,foe.id)).toBeNull();
  const path = [2,3,4,5].map(row => tile(5,row));
  expect(dragMove(s,path,tile(5,5))).toBe(s);
  expect(dragMove(s,path.slice(0,3),tile(5,4))).not.toBe(s);
});

test("Fortify snapshots touching allies, follows movers and expires with both shield choices", () => {
  const s = lab();
  const guard = unit(s,"guard");
  Object.assign(guard,tile(4,4));
  Object.assign(unit(s,"fighter"),tile(3,4));
  Object.assign(unit(s,"scout"),tile(5,5));
  Object.assign(unit(s,"mage"),tile(4,3));
  Object.assign(unit(s,"enemy_fighter"),tile(5,4));
  const fortify = useSkill(s,"fortify","guard");
  expect(fortify.units.filter(u => u.fortifyBonus).map(u => u.id)).toEqual(["fighter","guard","mage"]);
  expect(unit(fortify,"guard")).toMatchObject({ fortifyBonus: 9, hasAttacked: true, cooldowns: {fortify:1} });
  expect(canRaiseShield(unit(fortify,"guard"))).toBe(true);
  const caster = unit(s,"enemy_mage");
  expect(hitResult(caster,guard).damage).toBe(hitResult(caster,unit(fortify,"guard")).damage);
  expect(effectiveDefense({...unit(fortify,"guard"),sunderedUntil:"enemy"})).toBe(13);
  const moved = moveUnitById(fortify,"guard",tile(4,6));
  expect(unit(moved,"guard")).toMatchObject({ row:6, fortifyBonus:9, hasActed:false });
  expect(unit(moved,"scout").fortifyBonus).toBeUndefined();
  for (const hold of [false,true]) {
    const raised = raiseShield(moved,"up","guard",hold);
    expect(unit(raised,"guard").shield?.fraction).toBe(.5);
    expect(unit(endPhase(raised),"fighter").fortifyBonus).toBe(9);
    expect(endPhase(endPhase(raised)).units.some(u => u.fortifyBonus)).toBe(false);
  }
});

test("two Fortify casts keep only the stronger bonus, regardless of order", () => {
  for (const defense of [12,26]) {
    const s = lab();
    const other = {...unit(s,"guard"), id:"other", ...tile(2,9)};
    other.stats = { ...other.stats, defense };
    s.units.push(other);
    const first = useSkill(s,"fortify","guard");
    const result = useSkill({...first,selectedUnitId:"other"},"fortify","other");
    expect(unit(result,"fighter").fortifyBonus).toBe(Math.max(9,defense/2));
  }
});

test("enemy Guardian uses Fortify with company and always holds on a quiet turn", () => {
  const s = lab();
  const guard = unit(s,"enemy_guard");
  const ally = unit(s,"enemy_fighter");
  Object.assign(guard,tile(4,1),{hasMoved:true});
  Object.assign(ally,tile(4,2));
  s.phase = "enemy";
  s.selectedUnitId = null;
  s.units = [guard,ally,unit(s,"fighter")];
  const result = priorityAction(s);
  expect(unit(result,guard.id)).toMatchObject({ castFortify:true, shield:{holding:true} });
  expect(unit(result,ally.id).fortifyBonus).toBe(9);
  s.units.splice(1,1);
  const solo = unit(priorityAction(s),guard.id);
  expect(solo.shield?.holding).toBe(true);
  expect(solo.castFortify).toBeFalsy();
});

test("only a Guardian gets a third choice between Raise Shield and Wait", () => {
  for (const s of [base,lab()]) {
    const guard = unit(s,"guard");
    const html = renderToStaticMarkup(<ShieldChoice unit={guard} aim={vi.fn()} cancel={vi.fn()} wait={vi.fn()} />);
    expect(html.match(/Raise Shield<|Hold the Line<|Wait</g)).toEqual(
      s === base ? ["Raise Shield<","Wait<"] : ["Raise Shield<","Hold the Line<","Wait<"]);
  }
});
