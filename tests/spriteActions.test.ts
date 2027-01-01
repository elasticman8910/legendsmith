import { readFileSync } from "node:fs";
import type Phaser from "phaser";
import { expect, test, vi } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { castArea } from "../src/engine/core/area";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { hitResult, shieldCovers, skillImpact } from "../src/engine/core/impact";
import { Playback } from "../src/engine/scene/playback";
import { drawPerson } from "../src/engine/scene/spriteFigure";
import type { Pack, Person } from "../src/engine/scene/spriteLibrary";
import { behindShield } from "../src/engine/scene/spriteShield";
import { SpriteView } from "../src/engine/scene/spriteView";

vi.mock("../src/engine/scene/spriteFigure", () => ({ drawPerson: vi.fn() }));
vi.mock("../src/engine/scene/spriteMarks", () => ({ spriteMarks: vi.fn() }));

const read = (name: string) => JSON.parse(readFileSync("public/art/units/" + name + ".json", "utf8"));
const pack: Pack = read("index");
const state = prepareBattle("the-proving-ground")!.initialState!;
const get = (id: string) => state.units.find(u => u.id === id)!;
const guard: BattleUnit = { ...get("guard"), column: 4, row: 4, facing: "up" };
const mage: BattleUnit = { ...get("mage"), column: 4, row: 6, facing: "up" };
const shield = { fraction: .5, priorFacing: guard.facing };
const ctx = { save() {}, translate() {}, restore() {} } as unknown as CanvasRenderingContext2D;

class View extends SpriteView {
  pose(unit: BattleUnit, preview = false) {
    this.drawFigure(ctx, this.copy(unit), !!unit.hasActed, false, preview, 1, "left");
    return vi.mocked(drawPerson).mock.lastCall!;
  }
  numbers = vi.fn();
  async at(ms: number) {
    this.tick(ms + 1);
    await new Promise<void>(resolve => setImmediate(resolve));
  }
}

function viewOf(before: BattleState, after = before, token = false, turn = 0) {
  const people = new Map(before.units.map(unit => {
    const kind = unit.rosterRef as Person["kind"];
    const look = pack.classes[kind].looks[0];
    return [unit.id, { kind, look, moves: read(kind+"/moves_"+look.body) }];
  }));
  const sprites = {
    idle: 4, person: (u: BattleUnit) => people.get(u.id),
    blocked: (since: number, u: BattleUnit, hp: number) => behindShield(after.log.slice(since), after.units, u, hp),
    doubleHit: () => after.log.some(e => e.type === "attack" && e.secondDamage),
  };
  const scene = { diamond: { turn }, sprites: token ? undefined : sprites } as unknown as Phaser.Scene;
  const view = new View(scene, before, 1);
  view.tick(1);
  return view;
}

test.each([
  ["ahead",4,3,true], ["diagonal",3,3,true], ["side",3,4,false], ["behind",4,5,false],
  ["long",1,2,true], ["intercepted",1,2,false], ["magic",4,3,false], ["Shieldbreaker",4,3,false],
  ["lethal",4,3,true],
] as const)("shield reaction follows actual damage from %s", async (which, column, row, covered) => {
  const breaker = which === "Shieldbreaker" ? skillsById.get("shieldbreaker") : undefined;
  const user = { ...get(which === "magic" ? "enemy_mage" : "enemy_fighter"), column, row,
    skills: breaker ? [breaker] : [] };
  const target = { ...guard, shield, hp: which === "lethal" ? 1 : guard.hp };
  const aimed = which === "intercepted" ? { ...mage, column: 5, row: 5 } : target;
  function damage(unit: BattleUnit) {
    return breaker?.effect.type === "damage"
      ? skillImpact(user, unit, breaker.effect, aimed, breaker.contact, undefined, breaker.break_guard).damage
      : hitResult(user, unit, false, aimed).damage;
  }
  const amount = damage(target);
  expect(amount < damage(guard)).toBe(covered);
  if (!breaker && user.attackType === "physical") expect(shieldCovers(user,target,aimed)).toBe(covered);
  expect(shieldCovers(user,guard)).toBe(false);
  const hp = Math.max(0, target.hp - amount);
  const before = { ...state, units: [target, user, aimed === target ? mage : aimed] };
  const log: BattleState["log"] = [{ type: "attack", turn: 1, attackerId: user.id, targetId: target.id,
    aimedId: aimed.id, skill: breaker?.name, damage: amount, targetHpAfter: hp, defeated: !hp }];
  expect(behindShield(log, before.units, target, hp)).toBe(covered);
  const view = viewOf(before, { ...before, log });
  const hurt = view.hurt(target, hp);
  const block = covered && hp > 0;
  await view.at(100);
  expect(view.pose(target)[3].whole).toBe(block ? "block" : "hurt");
  expect(view.state.units[0].row).toBe(block ? 4.16 : 4);
  if (block) {
    expect(view.pose(target)[4].flash).toBeGreaterThan(0);
    await view.at(500);
    expect(view.pose(target)[3].whole).toBe("block");
    expect(view.state.units[0].row).toBe(4.16);
  }
  await view.at(800);
  await hurt;
  expect(view.state.units[0].row).toBe(4);
  if (hp) expect(view.pose(target)[3].whole).toBe("block");
});

test("shield preview turns, block and Recovery hold through the effect and acting", async () => {
  const monk = { ...mage, rosterRef: "unit_monk" };
  for (const unit of [guard,monk]) {
    const view = viewOf({ ...state, units: [unit] });
    if (unit === guard) {
      const preview = view.pose(unit,true);
      expect(preview[2]).toBe("back_l");
      expect(preview[3].whole).toBe("block");
    }
    const held = { ...unit, hasActed: true, ...(unit === guard ? { shield } : { recovery: .2 }) };
    const done = view.guard(held);
    for (const t of [0, 160, 320, 650]) {
      await view.at(t);
      const pose = view.pose(held);
      if (unit === guard) expect(pose[3].whole).toBe("block");
      else expect(pose[3]).toEqual({ progress: 0, clip: pose[1].moves.recover });
    }
    await done;
    await view.settle({ ...state, units: [unit] });
    expect(view.pose(unit)[3].whole).toBeUndefined();
    expect(view.pose(unit)[3].clip).toBeUndefined();
  }
});

function flame(token = false, turn = 0) {
  const target = { ...guard, faction: "enemy" };
  const before = { ...state, units: [mage, target], selectedUnitId: mage.id };
  const after = castArea(before,mage.id,"flame_cross",target);
  expect(after.log.at(-1)?.type).toBe("cast");
  const view = viewOf(before,after,token,turn);
  const shot = vi.spyOn(view.kit,"projectile");
  const burst = vi.spyOn(view.kit,"burst");
  const hurt = vi.spyOn(view,"hurt");
  const fall = vi.spyOn(view,"fall");
  const playback = new Playback(view,after,before,null,() => view.cancel());
  return { view, playback, shot, burst, hurt, fall };
}

test.each([150,370,470])("skip Flame Cross at %i ms clears the pose and prevents further effects", async ms => {
  const { view, playback, shot, burst, hurt, fall } = flame();
  for (const t of [340,400]) if (t < ms) await view.at(t);
  await view.at(ms);
  expect(view.pose(mage)[3].whole).toBe(ms < 340 ? "up" : "hit");
  playback.skip();
  await playback.done;
  await view.at(2000);
  expect(shot).toHaveBeenCalledTimes(ms > 400 ? 1 : 0);
  for (const fn of [burst,hurt,fall,view.numbers]) expect(fn).not.toHaveBeenCalled();
  expect(view.pose(mage)[3].whole).toBeUndefined();
  expect(view.pose(mage)[4].glow).toBeUndefined();
});

test.each([[0,.47,-.69],[1,.47,-.53],[2,-.54,-.53],[3,-.37,-.69]])("Flame Cross launches from the staff at 400 ms, turn %i", async (turn,x,y) => {
  const { view, playback, shot, burst } = flame(false, turn);
  await view.at(200);
  expect(view.pose(mage)[4].glow).toBe("#ff8936");
  await view.at(340);
  await view.at(399);
  expect(shot).not.toHaveBeenCalled();
  await view.at(400);
  expect(shot.mock.calls[0][5]).toEqual({x,y});
  await view.at(550);
  expect(burst).toHaveBeenCalledOnce();
  await view.at(720);
  expect(view.pose(mage)[3].whole).toBe("hit");
  await view.at(900);
  await playback.done;
  expect(view.numbers).toHaveBeenCalledOnce();
});

test("token launches Flame Cross at 100 ms with the original arguments", async () => {
  const { view, playback, shot } = flame(true);
  await view.at(0);
  await view.at(99);
  expect(shot).not.toHaveBeenCalled();
  await view.at(100);
  expect(shot.mock.calls[0]).toHaveLength(4);
  playback.skip();
  await playback.done;
});

test("enemy tiles flash before the spell", async () => {
  const user = { ...mage, faction: "enemy" };
  const before = { ...state, units: [user, guard], phase: "enemy" as const, selectedUnitId: user.id };
  const after = castArea(before,user.id,"flame_cross",guard);
  const view = viewOf(before,after);
  const flash = vi.spyOn(view,"flash"), spell = vi.spyOn(view,"spell");
  const playback = new Playback(view,after,before,null,() => view.cancel());
  expect(flash).toHaveBeenCalledOnce();
  expect(spell).not.toHaveBeenCalled();
  await view.at(320);
  expect(spell).toHaveBeenCalledOnce();
  playback.skip();
  await playback.done;
});

test.each(["heal","item","self"])("%s chooses the corresponding helping pose", async type => {
  const user = { ...mage, rosterRef: "unit_acolyte", skills: [skillsById.get("mend")!] };
  const before = { ...state, units: [user, guard] };
  const common = { turn: 1, unitId: user.id, targetId: type === "self" ? user.id : guard.id, hpAfter: 42 };
  const log: BattleState["log"] = [type === "heal" ? { ...common, type, skill: "Mend" }
    : { ...common, type: "item", itemId: "healing_tonic" }];
  const view = viewOf(before,{ ...before,log });
  const spell = vi.spyOn(view,"spell");
  const playback = new Playback(view,{ ...before,log },before,null,() => view.cancel());
  if (type === "self") expect(spell).not.toHaveBeenCalled();
  else {
    expect(spell.mock.calls[0][1]).toBe(type === "heal" ? "mend" : "help");
    expect(view.pose(user)[3].whole).toBe(type === "heal" ? "mend" : "aid");
  }
  playback.skip();
  await playback.done;
});

test("a staff leans by squares at range and the second bolt winds up faster", async () => {
  const log: BattleState["log"] = [{ type: "attack", turn: 1, attackerId: mage.id, targetId: guard.id,
    damage: 2, secondDamage: 2, targetHpAfter: guard.hp - 4, defeated: false }];
  const before = { ...state, units: [mage,guard] };
  const after = { ...before, log };
  const view = viewOf(before, after);
  const shot = vi.spyOn(view.kit, "projectile");
  const playback = new Playback(view,after,before,null,() => view.cancel());
  let time = 0;
  for (const wind of [260,170]) {
    await view.at(time += wind);
    expect(view.pose(mage)[3].whole).toBe("wind");
    expect(view.state.units[0].row).toBeCloseTo(mage.row + .04);
    await view.at(time += 60);
    expect(view.pose(mage)[3].whole).toBe("hit");
    expect(view.state.units[0].row).toBeCloseTo(mage.row - .05);
    expect(shot.mock.lastCall?.slice(2)).toEqual(["bolt","arcane",130,{ x:.47, y:-.69 }]);
    await view.at(time += 130);
    expect(view.numbers).toHaveBeenCalledTimes(shot.mock.calls.length);
    await view.at(time += 390);
  }
  await playback.done;
  expect(shot).toHaveBeenCalledTimes(2);
  expect(view.state.units[0].row).toBe(mage.row);
});
