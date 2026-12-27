import { expect, test } from "vitest";
import { endPhase, isInBattle, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { moveUnit, reachableTiles, undoableUnit } from "../src/engine/core/movement";
import { canMount, dismount, mount, syncHorses } from "../src/engine/core/riding";
import { attackUnitById, hitResult, previewAttack } from "../src/engine/core/combat";
import { previewSkill, useItem, useSkill } from "../src/engine/core/skills";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveLeft } from "../src/engine/core/ice";
import { groupId } from "../src/engine/core/creatures";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { base, riding } from "./outriderSetup";
import { at, get } from "./lightningSetup";

const rider = "scout", horse = "scout_horse", enemy = "enemy_fighter";

function mounted(level = 20) {
  const s = fieldLineup(base, 4, defaultTicks(base), level,
    { unit_scout: ["hp", "speed"], unit_guard: ["defense", "speed"] },
    ["unit_scout:beastmaster", "unit_guard:outrider"], {}, undefined, undefined, undefined,
    { unit_scout: "horse" });
  s.phase = "ally";
  s.units.forEach((u, i) => Object.assign(u, at(i % 10, 9)));
  Object.assign(get(s, rider), at(4));
  Object.assign(get(s, "guard"), at(2));
  Object.assign(get(s, enemy), at(5));
  return selectUnit(syncHorses(s), rider);
}

function free() {
  // Keep the two bodies close, separated by one free tile.
  const s = dismount(mounted());
  Object.assign(get(s, rider), at(4, 3));
  return syncHorses({ ...s, selectedUnitId: null });
}

test.each([10, 20])("Horses share roster growth across owners at level %i", level => {
  const s = mounted(level);
  const pet = get(s, horse);
  for (const mount of [get(s, "guard_horse"), riding("daggers", "scout", false, level).horse]) {
    expect(mount).toMatchObject({ stats: pet.stats, exactSpeed: pet.exactSpeed, level, skills: [] });
    expect(moveLeft(mount)).toBe(0);
  }
  expect(pet.exactSpeed).toBeCloseTo(8 * (level + 14) / 15);
  expect(pet.stats.move).toBe(5);
  expect(moveLeft(pet)).toBe(6);
  expect(pet.skills.map(k => k.id)).toEqual(["fleet", "kick"]);
  expect(selectUnit(s, horse)).toBe(s);
  expect(previewSkill({ ...s, selectedUnitId: horse }, "kick", enemy)).toBeNull();
  expect(moveLeft(get(s, rider))).toBe(6);
  expect(moveLeft(get(dismount(s), rider))).toBe(6);
});

test("A free Horse defends and attacks with its own Speed and Attack", () => {
  const s = free();
  const pet = get(s, horse);
  const foe = get(s, enemy);
  Object.assign(foe, { exactSpeed: 22 });
  expect(foe.exactSpeed).toBeLessThan(get(s, rider).exactSpeed);
  expect(previewAttack({ ...s, phase: "enemy" }, foe.id, horse)?.secondDamage).toBeGreaterThan(0);
  expect(previewAttack(s, horse, foe.id)?.secondDamage).toBeUndefined();
  Object.assign(foe, { exactSpeed: 10 });
  const hit = previewAttack(s, horse, foe.id)!;
  expect(hit.damage).toBe(pet.stats.attack - foe.stats.defense);
  expect(hit.secondDamage).toBeGreaterThan(0);
  expect(previewAttack(s, horse, "guard_horse")).toBeNull();
});

test("A free fighting Horse is a normal target and takes the Tamer bonus", () => {
  const s = free();
  const pet = get(s, horse);
  const master = get(s, rider);
  Object.assign(master, at(5, 4));
  get(s, enemy).pinned = true;
  const other = { ...master, faction: "enemy" };
  const baseHit = hitResult({ ...other, skills: [] }, pet);
  expect(hitResult(other, pet).damage).toBe(Math.round(baseHit.damage * 1.5));
  pet.hp = 1;
  const hit = nextEnemyAction({ ...s, phase: "enemy" });
  expect(get(hit, horse).downed).toBe(true);
  expect(get(hit, rider).hp).toBe(master.hp);
});

test.each(["mounted", "on foot", "horse"])("Kick %s strikes once and pushes an enemy, never an ally", kind => {
  const s = kind === "mounted" ? mounted() : free();
  const id = kind === "horse" ? horse : rider;
  const user = get(s, id);
  const victim = get(s, enemy);
  Object.assign(victim, at(user.column + 1, user.row), { exactSpeed: 1 });
  Object.assign(get(s, "mage"), at(user.column - 1, user.row));
  const ready = { ...s, selectedUnitId: id };
  expect(previewSkill(ready, "kick", "mage")).toBeNull();
  const p = previewSkill(ready, "kick", enemy)!;
  expect(get(p.result, enemy)).toMatchObject({ ...at(victim.column + 1, victim.row), hp: victim.hp - hitResult(user, victim).damage });
  expect(get(p.result, id)).toMatchObject({ hasAttacked: true, cooldowns: { kick: 1 } });
  expect(get(p.result, id === horse ? rider : horse).cooldowns).toEqual({});
  expect(!!get(p.result, rider).mounted).toBe(kind === "mounted");
  expect(undoableUnit(p.result)).toBeNull();
  s.rubble = [{ ...at(victim.column + 1, victim.row), stacks: 1, ownerId: rider }];
  expect(get(useSkill({ ...s, selectedUnitId: id }, "kick", enemy), enemy).column).toBe(victim.column);
});

test("Kick throws a mounted rider off using the same push as Shield Bash", () => {
  const s = mounted();
  const guard = get(s, "guard");
  Object.assign(guard, at(3), { faction: "enemy" });
  Object.assign(get(s, "guard_horse"), at(3), { faction: "enemy" });
  const kicked = useSkill(s, "kick", guard.id);
  expect(get(kicked, guard.id).mounted).toBeFalsy();
  expect(get(kicked, guard.id)).toMatchObject(at(2));
  expect(get(kicked, "guard_horse")).toMatchObject(at(3));
  expect(isInBattle(get(kicked, "guard_horse"))).toBe(true);
});

test("After riding, dismount and move the Horse, sharing one countdown tick", () => {
  const s = mounted();
  get(s, enemy).channel = { skillId: "archmage_firestorm", remaining: 4, opponentTurns: true, started: 1,
    order: 1, priorFacing: "down", priorMove: null, target: { kind: "area", centre: at(0) } };
  const dropped = dismount(moveUnit(s, 4, 2), at(4, 4));
  expect(selectUnit(dropped, "guard")).toBe(dropped);
  const moved = moveUnit(selectUnit(dropped, horse), 4, 5);
  expect(get(moved, horse)).toMatchObject({ ...at(4), hasMoved: true, hasAttacked: false });
  const kicked = useSkill(moved, "kick", enemy);
  expect(get(kicked, enemy)).toMatchObject({ ...at(6), channel: { remaining: 4 } });
  const done = waitUnit(selectUnit(kicked, rider));
  expect(get(done, enemy).channel?.remaining).toBe(3);
});

test("Mount after the Horse moves and acts. Only the rider's steps count against mounted Move", () => {
  const s = free();
  Object.assign(get(s, enemy), at(6));
  const moved = moveUnit(selectUnit(s, horse), 5, 5);
  const acted = useSkill(moved, "kick", enemy);
  expect(get(acted, horse).hasActed).toBe(true);
  const meet = moveUnit(selectUnit(acted, rider), 5, 5);
  const up = mount(meet);
  expect(get(up, rider)).toMatchObject({ mounted: true, mountedSpent: 3, hasAttacked: true });
  expect(moveLeft(get(up, rider))).toBe(3);
  expect(reachableTiles(up, rider)).toContainEqual(at(5, 2));
  expect(reachableTiles(up, rider)).not.toContainEqual(at(5, 1));
  expect(selectUnit(up, horse)).toBe(up);
  expect(get(up, horse).cooldowns).toEqual({ kick: 1 });
});

test.each(["item", "lifeshare"])("Losing and reviving the Horse with %s removes and restores both skills", via => {
  const s = free();
  get(s, horse).hp = 1;
  Object.assign(get(s, "fighter"), at(3));
  const struck = attackUnitById({ ...s, phase: "enemy" }, enemy, horse);
  expect(get(struck, horse).downed).toBe(true);
  expect(moveLeft(get(struck, rider))).toBe(5);
  expect(get(struck, rider).skills.some(k => k.id === "kick")).toBe(false);
  const next = endPhase(struck);
  const revived = via === "item" ? useItem(selectUnit(next, "fighter"), "smelling_salts", horse)
    : useSkill(selectUnit(next, rider), "lifeshare", horse);
  expect(isInBattle(get(revived, horse))).toBe(true);
  expect(get(revived, horse).hasActed).toBe(false);
  expect(moveLeft(get(revived, rider))).toBe(6);
  expect(get(revived, rider).skills.some(k => k.id === "kick")).toBe(true);
});

test("Changing riders leaves each horse's turn, skills and owner intact", () => {
  const s = free();
  const foot = dismount(selectUnit(s, "guard"));
  Object.assign(get(foot, "guard"), at(4));
  Object.assign(get(foot, rider), at(2));
  const swapped = syncHorses(foot);
  for (const id of ["guard", rider]) {
    expect(canMount({ ...swapped, selectedUnitId: id }, get(swapped, id))).toBe(true);
    const up = mount({ ...swapped, selectedUnitId: id });
    expect(get(up, id).mounted).toBe(true);
    expect(groupId(get(up, horse))).toBe(rider);
    expect(get(up, horse).companion?.coveredBy).toBe("guard");
    expect(get(up, "guard_horse").companion?.coveredBy).toBe(rider);
    expect(get(up, "guard_horse").companion?.mountOnly).toBe(true);
    expect(get(up, "guard_horse").skills).toEqual([]);
    expect(get(up, horse).skills.map(k => k.id)).toEqual(["fleet", "kick"]);
  }
});
