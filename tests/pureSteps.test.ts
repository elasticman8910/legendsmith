import { previewArea, areaCentres } from "../src/engine/core/area";
import { previewDispel, useSkill } from "../src/engine/core/skills";
import { blinkPlan } from "../src/engine/core/pureStrikes";
import { neighbors } from "../src/engine/core/reachability";
import { moveUnit } from "../src/engine/core/movement";
import { expect, test } from "vitest";
import { enemyFor, fieldLineup } from "../src/translate/standaloneParty";
import { base } from "./outriderSetup";
import { get, at, skill } from "./lightningSetup";
import { attackUnitById, hitResult, previewAttack, struckUnit, skillImpact } from "../src/engine/core/combat";
import { startStatuses } from "../src/engine/core/status";

const team = ["unit_fighter", "unit_scout", "unit_monk"];
function battle(level = 20) {
  return fieldLineup(base, 4, team, level, {}, team);
}

test.each([15, 16, 18, 19, 20, 30])("Both sides receive pure abilities at %i", level => {
  const s = battle(level);
  const other = ["unit_class_mage", "unit_guard", "unit_acolyte"];
  const support = fieldLineup(base, 4, other, level, {}, other, {}, { ...enemyFor(base, level), chosen: other });
  expect(get(support,"unit_acolyte").skills.some(k => k.id === "prayer")).toBe(level >= 19);
  expect(get(support,"unit_acolyte").skills.some(k => k.id === "blessing")).toBe(level >= 16);
  for (const [letters, passive, active] of [["PR", "blessing", "prayer"], ["AR", "focus", "hex"], ["GD", "stalwart", "challenge"],
    ["SL", "executioner", "whirlwind"], ["AS", "vanish", "blink_strike"], ["JU", "composure", "bull_rush"]]) {
    const ally = [...s.units, ...support.units].find(u => u.faction === "ally" && u.promotedLetters === letters)!;
    const foe = [...s.units, ...support.units].find(u => u.faction === "enemy" && u.promotedLetters === letters)!;
    expect(ally.skills.some(k => k.id === passive)).toBe(level >= 16);
    expect(foe.skills.some(k => k.id === passive)).toBe(level >= 16);
    expect(ally.skills.some(k => k.id === active)).toBe(level >= 19);
    expect(foe.skills.some(k => k.id === active)).toBe(level >= 19);
    expect(ally.stats).toEqual(foe.stats);
  }
});

test("Executioner compares HP again before the follow-up and spares allies", () => {
  const s = battle();
  const slayer = get(s, "fighter"), target = get(s, "enemy_monk");
  Object.assign(slayer, { exactSpeed: 50, stats: { ...slayer.stats, attack: target.stats.defense + 20 } });
  Object.assign(target, { hp: 50, maxHp: 100 });
  expect(hitResult(slayer, target, true)).toMatchObject({ damage: 20, secondDamage: 25 });
  target.hp--;
  expect(hitResult(slayer, target).damage).toBe(25);
  expect(hitResult(slayer, { ...target, faction: "ally" }).damage).toBe(20);
});

test("Vanish grants Stealth on a kill without spending its cooldown", () => {
  const s = battle();
  const assassin = get(s, "scout"), target = get(s, "enemy_guard");
  Object.assign(assassin, at(4));
  Object.assign(target, at(5), { hp: 1 });
  const result = attackUnitById({ ...s, phase: "ally" }, assassin.id, target.id);
  expect(get(result, assassin.id)).toMatchObject({ stealth: { hidden: true, bonus: 0.5 }, cooldowns: {} });
  expect(result.log.at(-1)?.type).toBe("assassin_vanish");
});

test("Composure heals an undamaged Juggernaut and clears Bleed", () => {
  const s = battle();
  const juggernaut = s.units.find(u => u.promotedLetters === "JU" && u.faction === "ally")!;
  Object.assign(juggernaut, { hp: 50, bleed: 1 });
  const next = startStatuses({ ...s, phase: "ally" });
  const healed = get(next, juggernaut.id);
  expect(healed.hp).toBe(50 - Math.ceil(healed.maxHp / 20) + Math.round(healed.maxHp / 10));
  expect(healed.bleed).toBeUndefined();
});

function arrange(id = "fighter", weapon = "axe") {
  const s = fieldLineup(base, 4, team, 20, {}, team, { unit_fighter: weapon });
  s.phase = "ally";
  s.selectedUnitId = id;
  s.units.forEach((u, i) => Object.assign(u, at(i, 9)));
  const user = get(s, id), foe = get(s, "enemy_scout"), ally = get(s, id === "fighter" ? "scout" : "fighter");
  Object.assign(user, at(4));
  Object.assign(foe, at(5), { hp: 200, maxHp: 200, facing: "left" });
  user.stats = { ...user.stats, attack: foe.stats.defense + 40 };
  Object.assign(user, { exactSpeed: foe.exactSpeed * 2 });
  return { s, user, foe, ally };
}

test.each(["sword", "axe", "lance"])("Executioner applies to %s attacks and weapon skills", weapon => {
  const { s, user, foe } = arrange("fighter", weapon);
  foe.hp = 99;
  expect(previewAttack(s, user.id, foe.id)!.damage).toBe(50);
  if (weapon === "axe") expect(get(useSkill(s, "sunder", foe.id), foe.id).hp).toBe(49);
  if (weapon === "sword") expect(previewArea(s, user.id, "sweep", foe)!.hits[0].damage).toBe(38);
  if (weapon === "lance") {
    foe.column++;
    expect(previewAttack(s, user.id, foe.id)!.damage).toBe(50);
  }
});

test.each([["axe", 4, 40], ["sword", 8, 30], ["lance", 12, 20]] as const)(
  "Whirlwind with %s uses exactly its footprint, one hit, with no weapon riders", (weapon, count, damage) => {
    const { s, user, foe, ally } = arrange("fighter", weapon);
    foe.mounted = true;
    Object.assign(ally, at(4, 4));
    s.rubble = [{ ...at(3), stacks: 2, ownerId: ally.id }];
    const cast = () => previewArea(s, user.id, "whirlwind", user)!;
    const p = cast();
    if (!("event" in p)) throw Error("Expected a spin");
    const tiles = [...neighbors(user)];
    if (count >= 8) tiles.push(at(3, 4), at(5, 4), at(3, 6), at(5, 6));
    if (count === 12) tiles.push(at(2), at(6), at(4, 3), at(4, 7));
    expect(p.event.tiles).toHaveLength(count);
    expect(p.event.tiles).toEqual(expect.arrayContaining(tiles));
    expect(p.friendly).toBe(true);
    expect(get(p.result, ally.id).hp).toBeLessThan(ally.hp);
    expect(get(p.result, foe.id).hp).toBe(200 - damage);
    expect(get(p.result, foe.id).sunderedUntil).toBeUndefined();
    expect(p.result.rubble![0].stacks).toBe(1);
    expect(get(p.result, user.id)).toMatchObject({ cooldowns: { whirlwind: 2 }, hasMoved: false });
    expect(p.result.undoableUnitId).toBeNull();
    expect(moveUnit(p.result, 4, 6)).not.toBe(p.result);
    foe.hp = 99;
    expect(get(cast().result, foe.id).hp).toBe(99 - Math.round(damage * 1.25));
  });

test("Whirlwind jumps over obstacles and held tiles but requires a legal landing", () => {
  const { s, user, foe } = arrange();
  const spin = (x: number) => previewArea(s, user.id, "whirlwind", at(x));
  foe.confronting = { priorFacing: "up" };
  s.rubble = [{ ...at(3), ownerId: foe.id, stacks: 1 }];
  for (const x of [4, 6, 2]) expect(get(spin(x)!.result, user.id).column).toBe(x);
  for (const x of [3, 5, 7]) expect(spin(x)).toBeNull();
  s.rubble = [];
  expect(spin(3)).toBeTruthy();
  user.pinned = true;
  expect(areaCentres(user, skill("whirlwind"), s)).toEqual([at(4)]);
  user.pinned = undefined;
  user.chill = 2;
  expect(spin(3)).toBeNull();
  expect(spin(4)).toBeTruthy();
  user.chill = 0;
  user.column = 0;
  expect(spin(-1)).toBeNull();
  user.dazzled = 1;
  user.blinded = true;
  expect(spin(1)).toBeTruthy();
  expect(spin(2)).toBeNull();
});

test.each(["fire", "ice", "lightning"] as const)("Check %s shields at the landing or collision", element => {
  const { s, foe, user } = arrange("fighter", "lance");
  foe.elementalShield = element;
  foe.column = 7;
  for (const x of [5, 6]) {
    const spin = previewArea(s, user.id, "whirlwind", at(x))!;
    expect(!!spin.hits[0].burn).toBe(element === "ice" || (element === "fire") === (x === 6));
  }
  for (const id of ["scout", "unit_monk"]) {
    const setup = arrange(id);
    Object.assign(setup.foe, at(6), { elementalShield: element });
    const p = previewArea(setup.s, id, id === "scout" ? "blink_strike" : "bull_rush", at(6))!;
    expect(!!p.hits[0].burn).toBe(element !== "lightning");
  }
});

test("Blink Strike offers sides and front, and the back only at range one", () => {
  const { s, user, foe, ally } = arrange("scout");
  const choices = () => blinkPlan(s, user, skill("blink_strike"), foe)?.choices;
  expect(choices()).toEqual(expect.arrayContaining([{ ...at(6), back: true }]));
  expect(choices()).toHaveLength(3);
  foe.column = 6;
  expect(choices()).toHaveLength(3);
  expect(choices()!.every(t => !t.back)).toBe(true);
  expect(previewArea(s, user.id, "blink_strike", foe, undefined, at(7))).toBeNull();
  user.dazzled = 1;
  expect(choices()).toBeUndefined();
  foe.column = 5;
  user.blinded = true;
  expect(choices()).toBeUndefined();
  user.blinded = undefined;
  user.dazzled = undefined;
  foe.column = 7;
  expect(choices()).toBeUndefined();
  foe.column = 6;
  Object.assign(ally, at(5));
  s.rubble = [{ ...at(6, 4), ownerId: foe.id, stacks: 1 }];
  const blink = () => previewArea(s, user.id, "blink_strike", foe);
  expect(get(blink()!.result, user.id)).toMatchObject(at(6, 6));
  s.rubble.push({ ...at(6, 6), ownerId: foe.id, stacks: 1 });
  expect(blink()).toBeNull();
  s.rubble = [{ ...at(5), ownerId: foe.id, stacks: 1 }];
  Object.assign(ally, at(0));
  expect(blink()).toBeTruthy();
});

test("Blink Strike combines Backstab, Stealth and the follow-up, then Vanishes only on a kill", () => {
  const { s, user, foe } = arrange("scout");
  const blink = () => previewArea(s, user.id, "blink_strike", foe, undefined, at(6))!;
  expect(blink().hits[0]).toMatchObject({ damage: 60, secondDamage: 60 });
  user.stealth = { hidden: true, bonus: 0.5 };
  const p = blink();
  expect(p.hits[0]).toMatchObject({ damage: 80, secondDamage: 80 });
  expect(get(p.result, user.id)).toMatchObject({ facing: "left", hasMoved: false, cooldowns: { blink_strike: 2 } });
  expect(get(p.result, user.id).stealth).toBeUndefined();
  expect(p.result.undoableUnitId).toBeNull();
  foe.hp = 65;
  const after = blink().result;
  const hidden = get(after, user.id);
  expect(hidden.stealth?.hidden).toBe(true);
  const next = get(startStatuses(after), user.id);
  expect(hitResult(next, { ...foe, facing: "right" }).damage).toBe(60);
  user.vanished = true;
  expect(get(blink().result, user.id).stealth).toBeUndefined();
});

test("Keen Eyes and Dispel reveal an Assassin after Vanish", () => {
  const { s, user, foe } = arrange("scout");
  foe.hp = 1;
  const watcher = get(s, "enemy_mage");
  Object.assign(watcher, at(3), { skills: [skill("dispel")] });
  const kill = () => attackUnitById(s, user.id, foe.id);
  const lost = previewDispel({ ...kill(), phase: "enemy", selectedUnitId: watcher.id }, "dispel", user)!;
  expect(get(lost.result, user.id).stealth).toBeUndefined();
  watcher.skills = [skill("keen_eyes")];
  expect(get(kill(), user.id).stealth).toBeUndefined();
});

test.each(["attack", "spell", "friendly fire"])("Composure waits a clean round after %s", kind => {
  const { s, user, foe, ally } = arrange("unit_monk");
  const from = kind === "friendly fire" ? ally : foe;
  const hit = kind === "attack" ? hitResult(from, user) : skillImpact(from, user, { type: "damage", magic: true, power: 0 });
  const damaged = struckUnit(s, hit, from.id);
  const after = startStatuses({ ...s, units: s.units.map(u => u === user ? damaged : u) });
  expect(get(after, user.id).hp).toBe(damaged.hp);
  expect(get(startStatuses(after), user.id).hp).toBe(Math.min(user.maxHp, damaged.hp + Math.round(user.maxHp / 10)));
});

test("A paid HP cost leaves Composure available, capped at maximum", () => {
  const { s, user } = arrange("unit_monk");
  user.hp--;
  expect(get(startStatuses(s), user.id).hp).toBe(user.maxHp);
});

test.each([[1,0],[-1,0],[0,1],[0,-1]])("Bull Rush along %i,%i shoves left or right then finishes", (dx, dy) => {
  const { s, user, ally, foe } = arrange("unit_monk");
  const finish = get(s, "enemy_fighter");
  Object.assign(get(s, "enemy_guard"), at(0, 0)); // Keep the landing square free.
  const tile = (n: number, side = 0) => at(4 + dx*n + dy*side, 5 + dy*n - dx*side);
  for (const [i, u] of [ally, foe, finish].entries()) {
    Object.assign(u, tile(i + 1));
    u.stats = { ...u.stats, defense: 10 };
  }
  user.hp = 200;
  user.recovery = 0.2;
  for (const side of ["left", "right"]) {
    const p = previewArea(s, user.id, "bull_rush", tile(3), side)!;
    const sign = side === "left" ? 1 : -1;
    expect(p.friendly).toBe(true);
    expect(p.hits.map(h => h.damage)).toEqual([10, 10, 40]);
    expect(p.hits.every(h => !h.secondDamage)).toBe(true);
    expect(get(p.result, user.id)).toMatchObject({ ...tile(2), hasActed: true, hasMoved: true, cooldowns: { bull_rush: 2 } });
    expect(get(p.result, user.id).recovery).toBeUndefined();
    expect(get(p.result, ally.id)).toMatchObject(tile(1, sign));
    expect(get(p.result, foe.id)).toMatchObject(tile(2, sign));
    expect(get(p.result, finish.id)).toMatchObject(tile(4));
    expect(p.result.undoableUnitId).toBeNull();
  }
});

test("Bull Rush reads HP once even across an elemental answer and unseats a rider at the finish", () => {
  const { s, user, foe } = arrange("unit_monk");
  const rider = get(s, "enemy_fighter");
  Object.assign(rider, at(6), { mounted: true });
  rider.stats = { ...rider.stats, defense: 10 };
  user.hp = 202;
  foe.elementalShield = "fire";
  const p = previewArea(s, user.id, "bull_rush", at(6))!;
  expect(get(p.result, user.id).hp).toBeLessThan(202);
  expect(p.hits[1].damage).toBe(41);
  expect(get(p.result, rider.id)).toMatchObject(at(7));
  expect(get(p.result, rider.id).mounted).toBeFalsy();
});

test.each(["unit", "rubble", "edge", "held"])("A shove blocked by %s prevents the finish", kind => {
  const { s, user, foe, ally } = arrange("unit_monk");
  const finish = get(s, "enemy_mage");
  const y = kind === "edge" ? 0 : 5;
  for (const u of [user, foe]) u.row = y;
  Object.assign(finish, at(6, y));
  if (kind === "unit") Object.assign(ally, at(5, 4));
  if (kind === "held") Object.assign(ally, at(5, 3), { confronting: { priorFacing: "up" } });
  if (kind === "rubble") s.rubble = [{ ...at(5, 4), stacks: 1, ownerId: user.id }];
  const p = previewArea(s, user.id, "bull_rush", finish)!;
  expect(p.hits.map(h => h.hit.id)).toEqual([foe.id]);
  expect(get(p.result, user.id)).toMatchObject(at(4, y));
  expect(get(p.result, foe.id)).toMatchObject(at(5, y));
});

test.each(["rubble", "downed", "held"])("Bull Rush stops before %s on the path", kind => {
  const { s, user, foe, ally } = arrange("unit_monk");
  Object.assign(foe, at(7));
  if (kind === "downed") Object.assign(ally, at(6), { downed: true, hp: 0, downCount: 2 });
  if (kind === "held") Object.assign(get(s, "enemy_mage"), at(6, 4), { confronting: { priorFacing: "right" } });
  if (kind === "rubble") s.rubble = [{ ...at(6), stacks: 1, ownerId: user.id }];
  const p = previewArea(s, user.id, "bull_rush", foe)!;
  expect(p.hits).toEqual([]);
  expect(get(p.result, user.id)).toMatchObject(at(5));
});

test("Adjacent slam with a blocked push, straight aiming and move availability", () => {
  const { s, user, foe, ally } = arrange("unit_monk");
  Object.assign(ally, at(6));
  const cast = (x: number, y = 5) => previewArea(s, user.id, "bull_rush", at(x, y));
  const p = cast(5)!;
  expect(p.hits).toHaveLength(1);
  expect(get(p.result, foe.id)).toMatchObject(at(5));
  expect(cast(5, 4)).toBeNull();
  expect(cast(8)).toBeNull();
  user.dazzled = 1;
  user.blinded = true;
  expect(cast(5)).toBeTruthy();
  expect(cast(6)).toBeNull();
  user.hasMoved = true;
  expect(cast(5)).toBeNull();
});

test("A Frozen Slayer can only spin on its square, spending its turn", () => {
  const { s, user, foe } = arrange();
  user.chill = 3;
  expect(previewAttack(s, user.id, foe.id)).toBeNull();
  expect(useSkill(s, "sunder", foe.id)).toBe(s);
  expect(previewArea(s, user.id, "whirlwind", at(3))).toBeNull();
  const p = previewArea(s, user.id, "whirlwind", user)!;
  expect(p.hits[0].hit.id).toBe(foe.id);
  expect(get(p.result, user.id).hasActed).toBe(true);
});
