import { priorityAction } from "./priorityAction";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import AreaPanel from "../components/AreaPanel";
import { AttackPanel } from "../components/AttackPanel";
import { SkillList, SkillPanel } from "../components/BattleSkills";
import { ApproachBox } from "../components/ChannelPanels";
import { latestEvent } from "../components/latestEvent";
import { areaCentres, areaTiles, castArea, previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnitById, type BattleState } from "../src/engine/core/battleState";
import { attackUnit, hitResult, previewAttack, skillImpact } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { canRaiseShield, raiseShield } from "../src/engine/core/shield";
import { previewSkillById, useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById, skillsSchema } from "../src/translate/skillRegistry";

const tile = (column: number, row: number) => ({ column, row });
const sweep = skillsById.get("sweep")!;
const shield = skillsById.get("raise_shield")!;
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const text = (html: React.ReactNode) => renderToStaticMarkup(html).replace(/<[^>]*>/g, "");
function setup(id = "fighter") {
  const s = prepareBattle("the-proving-ground")!.initialState!;
  s.selectedUnitId = id;
  Object.assign(unit(s, id), tile(4,4));
  return s;
}
function guarded() {
  return endPhase(raiseShield(setup("guard"), "up"));
}

test("only a zero-range shield is a turn-end choice, and front requires range one", () => {
  const valid = (skill: unknown) => skillsSchema.safeParse({ schema_version: "1.8", skills: [skill] }).success;
  for (const skill of [sweep, shield]) expect(valid(skill)).toBe(true);
  for (const skill of [{ ...sweep, range: 2 }, { ...sweep, end_turn: true }, { ...shield, range: 1 },
    { ...shield, end_turn: undefined }, { ...shield, effect: { type: "shield", fraction: 0 } }]) {
    expect(valid(skill)).toBe(false);
  }
});

test.each([
  ["up", 4,3, [tile(3,3),tile(4,3),tile(5,3)]],
  ["left", 3,4, [tile(3,3),tile(3,4),tile(3,5)]],
  ["down", 4,5, [tile(3,5),tile(4,5),tile(5,5)]],
  ["right", 5,4, [tile(5,3),tile(5,4),tile(5,5)]],
] as const)("an empty Sweep faces %s and spends the action on exactly the front tiles", (facing, x, y, tiles) => {
  const state = setup();
  const after = castArea(state, "fighter", "sweep", tile(x,y));
  expect(after.log).toEqual([expect.objectContaining({ type: "cast", tiles, hits: [] })]);
  expect(unit(after, "fighter")).toMatchObject({ facing, hasAttacked: true, cooldowns: { sweep: 0 } });
  expect(latestEvent(after)).toBe("Fighter uses Sweep: Hits no one");
});

test("Sweep clips to the board, rejecting the user, diagonals and off-board aims", () => {
  const s = setup();
  const user = Object.assign(unit(s, "fighter"), tile(0,0));
  expect(areaCentres(user, sweep)).toEqual([tile(1,0), tile(0,1)]);
  expect(areaTiles(tile(1,0), sweep.area!, user)).toEqual([tile(1,0),tile(1,1)]);
  for (const aim of [tile(0,0),tile(1,1),tile(-1,0)]) expect(castArea(s, user.id, "sweep", aim)).toBe(s);
});

test("Sweep lands together on an ally, a hidden Scout and a Guard, with no second hits", () => {
  const s = setup();
  Object.assign(unit(s,"scout"), tile(3,3));
  Object.assign(unit(s,"enemy_scout"), tile(4,3), { stealth: { hidden: true, bonus: .5 } });
  Object.assign(unit(s,"enemy_guard"), tile(5,3));
  unit(s,"fighter").stats.speed = 24;
  Object.assign(unit(s,"fighter"), { exactSpeed: 24 });
  const original = structuredClone(s);
  const preview = previewArea(s, "fighter", "sweep", tile(4,3))!;
  expect(preview.friendly).toBe(true);
  expect(preview.hits.map(h => [h.hit.id, h.damage])).toEqual([["scout",10],["enemy_scout",10],["enemy_guard",8]]);
  expect(unit(preview.result,"enemy_scout").hp).toBe(40);
  expect(text(<AreaPanel skill={sweep} preview={preview} />)).toContain("Fighter uses Sweep, facing up");
  expect(latestEvent(preview.result)).toBe("Fighter uses Sweep: 3 hit");
  expect(s).toEqual(original);
  unit(s,"fighter").stats.attack = 16;
  expect(previewArea(s, "fighter","sweep",tile(4,3))!.hits.map(h => h.damage)).toEqual([8,8,5]);
});

test.each([
  [3,3,5], [4,3,5], [5,3,5], [3,4,10], [5,4,10], [3,5,10], [4,5,10], [5,5,10],
  [3,1,5], [1,3,10],
])("a shield facing up takes a hit from (%i,%i) for %i", (x,y,expected) => {
  const s = guarded();
  const attacker = Object.assign(unit(s,"enemy_fighter"), tile(x,y));
  attacker.stats.range = 6;
  const preview = previewAttack(s, attacker.id, "guard")!;
  expect(preview.damage).toBe(expected);
  expect(preview.unshieldedDamage).toBe(expected === 5 ? 10 : undefined);
  const hit = attackUnit({ ...s, selectedUnitId: attacker.id }, "guard");
  expect(unit(hit,"guard").hp).toBe(60-expected);
  expect(hit.log.at(-1)).toMatchObject({ damage: expected });
});

test("each hit rounds halves up before vulnerability, with the minimum of one", () => {
  const s = guarded();
  const scout = Object.assign(unit(s,"enemy_scout"), tile(4,3));
  const guard = unit(s,"guard");
  scout.stats.attack = 14;
  scout.stats.speed = 12;
  Object.assign(scout, { exactSpeed: 12 });
  expect(hitResult(scout,guard,true)).toMatchObject({ damage: 3, secondDamage: 3, unshieldedDamage: 10 });
  expect(skillImpact(scout, guard, { type: "damage", bonus: -16 }).damage).toBe(1);
  guard.channel = { skillId: "firestorm", remaining: 1, started: 1, order: 0, priorMove: null,
    priorFacing: "up", target: { kind: "area", centre: tile(4,4) } };
  expect(hitResult(scout,guard,true)).toMatchObject({ damage: 5, secondDamage: 5 });
});

test("magic basics, Flame Cross and a released channel bypass the shield", () => {
  const s = guarded();
  const mage = Object.assign(unit(s,"enemy_mage"), tile(4,3));
  expect(previewAttack(s,mage.id,"guard")!.damage).toBe(13);
  expect(unit(castArea(s,mage.id,"flame_cross",tile(4,4)), "guard").hp).toBe(47);
  mage.skills.push(skillsById.get("firestorm")!);
  const started = castArea(s,mage.id,"firestorm",tile(4,4));
  // An allied shield raised during the intervening phase is active when Firestorm releases.
  const ally = selectUnit(endPhase(started), "guard");
  const result = endPhase(raiseShield(ally,"up"));
  expect(unit(result,"guard").hp).toBe(45);
  expect(unit(result,"guard").shield).toBeDefined();
});

test("Sweep and Guard bash scale before halving, and the shield blocks pushes from any side", () => {
  const s = guarded();
  Object.assign(unit(s,"enemy_fighter"), tile(4,3));
  expect(unit(castArea(s,"enemy_fighter","sweep",tile(4,4)),"guard").hp).toBe(56);
  const user = unit(s,"enemy_guard");
  s.units = [user, unit(s,"guard")];
  for (const [x,y,damage] of [[4,3,2],[5,4,4],[4,5,4]]) {
    Object.assign(user, tile(x,y));
    const preview = previewSkillById(s,user.id,"guard_bash","guard")!;
    expect(unit(preview.result,"guard")).toMatchObject({ column:4, row:4, hp:60-damage });
    expect(latestEvent(preview.result)).toContain(damage+" damage, cannot be pushed");
    expect(text(<SkillPanel state={s} user={user} actionId="guard_bash" item={false} preview={preview} />))
      .toContain("cannot be pushed");
  }
});

test("a shield expires at its own phase start or on a fall", () => {
  const s = guarded();
  expect(unit(s,"guard").shield).toBeDefined();
  expect(unit(endPhase(s),"guard").shield).toBeUndefined();
  unit(s,"guard").hp = 1;
  Object.assign(unit(s,"enemy_fighter"), tile(4,3));
  for (const defeat_rule of ["fainted","downed"] as const) {
    const after = attackUnit({ ...s, selectedUnitId:"enemy_fighter", rules:{ ...s.rules,defeat_rule } }, "guard");
    expect(unit(after,"guard")).toMatchObject({ hp:0, shield:undefined });
  }
});

test("raising follows Wait undo with or without a move and never forces auto-wait", () => {
  const s = setup("guard");
  for (const ready of [s,moveUnit(s,6,4)]) {
    expect(ready.selectedUnitId).toBe("guard");
    expect(canRaiseShield(unit(ready,"guard"))).toBe(true);
    const after = raiseShield(ready,"left");
    expect(after).toMatchObject({ selectedUnitId:null,undoableUnitId:"guard",log:[] });
    expect(unit(after,"guard")).toMatchObject({ hasActed:true, facing:"left", cooldowns:{raise_shield:0} });
    expect(undoMove(after)).toEqual(s);
    expect(unit(waitUnitById(ready,"guard"), "guard").shield).toBeUndefined();
  }
});

test("the card is unavailable after attacking and shield is absent from Skills", () => {
  const s = setup("guard");
  Object.assign(unit(s,"enemy_guard"),tile(4,3));
  const user = unit(s,"guard");
  const list = text(<SkillList state={s} user={user} choose={() => {}} cancel={() => {}} />);
  expect(list).toContain("Shield Bash");
  expect(list).not.toContain("Raise Shield");
  expect(useSkill(s,"raise_shield","guard")).toBe(s);
  s.bag = [{ id: "bandage", count: 1 }];
  user.hp -= 4;
  const healed = useItem(s,"bandage","guard");
  expect(healed).not.toBe(s);
  expect(canRaiseShield(unit(healed,"guard"))).toBe(true);
  expect(unit(raiseShield(healed,"down"),"guard").shield).toBeDefined();
  for (const spent of [attackUnit(s,"enemy_guard"), useSkill(s,"guard_bash","enemy_guard")]) {
    expect(spent).not.toBe(s);
    expect(canRaiseShield(unit(spent,"guard"))).toBe(false);
    expect(raiseShield(spent,"down")).toBe(spent);
  }
});

test("the enemy Guard moves then raises toward the nearest standing ally, unless it attacks", () => {
  const s = endPhase(setup());
  s.units = [unit(s,"enemy_guard"),unit(s,"fighter")];
  Object.assign(unit(s,"fighter"),tile(8,7));
  const moved = priorityAction(s);
  expect(moved.units[0]).toMatchObject({ hasMoved:true, hasActed:true, facing:"down", shield:{fraction:.5} });
  Object.assign(unit(s,"fighter"),tile(4,1));
  const hit = priorityAction(s);
  expect(hit.log[0]).toMatchObject({ type:"attack" });
  expect(hit.units[0].shield).toBeUndefined();
});

test("enemy Fighter uses Sweep only when it beats the best ordinary attack", () => {
  const s = endPhase(setup());
  s.units = [unit(s,"enemy_fighter"),unit(s,"fighter"),unit(s,"mage")];
  Object.assign(s.units[0],tile(4,3));
  Object.assign(s.units[2],tile(5,4));
  const cast = nextEnemyAction(s);
  expect(cast.log[0]).toMatchObject({ type:"cast",skill:"Sweep",centre:tile(4,4) });
  expect(cast).toEqual(nextEnemyAction(s));
  expect(nextEnemyAction({ ...s, units:s.units.slice(0,2) }).log[0].type).toBe("attack");
});

test("the enemy steps around a shield to land the stronger hit from the side", () => {
  const s = guarded();
  s.units = [unit(s,"enemy_fighter"),unit(s,"guard")];
  Object.assign(s.units[0],tile(4,3));
  const result = nextEnemyAction(s);
  expect(result.units[0]).toMatchObject({column:3,row:4});
  expect(result.log[0]).toMatchObject({type:"attack", damage:10});
});

test("attack and approach show actual damage and the side or rear comparison", () => {
  const s = guarded();
  const selected = Object.assign(unit(s,"enemy_fighter"),tile(4,3));
  const focused = unit(s,"guard");
  const preview = previewAttack(s,selected.id,focused.id)!;
  for (const panel of [
    <AttackPanel selected={selected} focused={focused} preview={preview} downed={false} />,
    <ApproachBox user={selected} target={focused} preview={preview} attack={()=>{}} back={()=>{}} />,
  ]) {
    expect(text(panel)).toContain("5 damage");
    expect(text(panel)).toContain("· halved by its shield");
    expect(text(panel)).toContain("From its side or rear the same hit would deal 10.");
  }
});
