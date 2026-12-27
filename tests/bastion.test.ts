import { expect, test } from "vitest";
import { areaCentres, areaTiles, previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit } from "../src/engine/core/battleState";
import { previewAttack } from "../src/engine/core/combat";
import { reachableTiles } from "../src/engine/core/movement";
import { rubbleAt } from "../src/engine/core/rubble";
import { skillStatus } from "../src/engine/core/skills";
import { previewForm, previewSummon } from "../src/engine/core/summon";
import { skillsSchema } from "../src/translate/skillRegistry";
import { at, get, setup, skill } from "./lightningSetup";

const bastion = skill("bastion");

function lab(level = 20) {
  const { s, user, foe } = setup("summoner", level);
  Object.assign(foe, at(8, 1));
  const { creature, result } = previewSummon(s, "earth", at(5))!;
  const state = selectUnit(result, creature.id);
  const body = get(state, creature.id);
  const owner = get(state, user.id);
  const cast = (aim = at(5, 4)) => previewArea(state, body.id, bastion.id, aim);
  return { state, body, owner, cast };
}

test.each([
  { direction: "up", aim: at(5, 4), rows: ["#####", "#...#", "#...#", "..@..", "....."] },
  { direction: "down", aim: at(5, 6), rows: [".....", "..@..", "#...#", "#...#", "#####"] },
  { direction: "left", aim: at(4), rows: ["###..", "#....", "#..@.", "#....", "###.."] },
  { direction: "right", aim: at(6), rows: ["..###", "....#", ".@..#", "....#", "..###"] },
])("Bastion facing $direction covers only the nine wall squares", ({ aim, rows }) => {
  const { body, cast } = lab();
  const centre = rows.join("").indexOf("@");
  const expected = rows.flatMap((line, y) => [...line].flatMap((cell, x) => cell === "#"
    ? [at(body.column + x - centre % 5, body.row + y - Math.floor(centre / 5))] : []));
  const preview = cast(aim)!;
  expect(expected).toHaveLength(9);
  expect(preview.hits).toHaveLength(0);
  expect(preview.result.rubble).toHaveLength(9);
  for (const tile of expected) expect(rubbleAt(preview.result, tile)).toMatchObject({ stacks: 1, ownerId: "mage" });
});

test.each([
  [5, 1, 5, 0, 2], [5, 8, 5, 9, 2], [1, 5, 0, 5, 2], [8, 5, 9, 5, 2],
  [0, 1, 0, 0, 1], [9, 9, 9, 8, 5],
])("clipping from (%i,%i) toward (%i,%i) keeps %i squares", (x, y, column, row, count) => {
  const { body, cast } = lab();
  Object.assign(body, at(x, y));
  const aim = at(column, row);
  expect(areaCentres(body, bastion)).toContainEqual(aim);
  const tiles = areaTiles(aim, bastion.area!, body);
  expect(tiles).toHaveLength(count);
  expect(tiles.every(t => t.column >= 0 && t.column < 10 && t.row >= 0 && t.row < 10)).toBe(true);
  expect(cast(aim)).toBeTruthy();
});

test("an outward direction with no wall on the board cannot be chosen or cast", () => {
  const { body, cast } = lab();
  Object.assign(body, at(4, 0));
  const aim = at(4, -1);
  expect(areaTiles(aim, bastion.area!, body)).toEqual([]);
  expect(areaCentres(body, bastion)).not.toContainEqual(aim);
  expect(cast(aim)).toBeNull();
});

test("current owner Magic, friendly fire, occupied tiles, illusions, new ownership and the stack cap", () => {
  const { state, owner, cast } = lab();
  owner.stats = { ...owner.stats, magic: 41 };
  for (const [id, x] of [["guard", 3], ["enemy_fighter", 4]] as const) {
    const target = get(state, id);
    Object.assign(target, at(x, 2), { stats: { ...target.stats, resistance: 14 } });
  }
  const fallen = Object.assign(get(state, "scout"), at(5, 2), { hp: 0, downed: true, downCount: 2 });
  get(state, "enemy_scout").illusion = at(6, 2);
  state.rubble = [1, 2, 3].map(stacks => ({ ...at(7, stacks + 1), stacks, ownerId: "guard" }));
  const { hits, result, friendly } = cast()!;
  expect(friendly).toBe(true);
  expect(hits.map(h => [h.hit.id, h.damage])).toEqual([["guard", 14], ["enemy_fighter", 14]]);
  for (const h of hits) expect(get(result, h.hit.id).hp).toBe(h.hit.hp - 14);
  for (const x of [3, 4, 5]) expect(rubbleAt(result, at(x, 2))).toBeUndefined();
  expect(get(result, fallen.id)).toEqual(fallen);
  expect(get(result, "enemy_scout").illusion).toBeUndefined();
  expect(rubbleAt(result, at(6, 2))).toMatchObject({ ownerId: owner.id, stacks: 1 });
  for (const [i, stacks] of [2, 3, 3].entries()) {
    expect(rubbleAt(result, at(7, i + 2))).toMatchObject({ ownerId: owner.id, stacks });
  }
});

test("the fourth second spell belongs only to Earth from level 19", () => {
  expect(lab(18).body.skills.map(s => s.id)).toEqual(["rockfall"]);
  const { s, user } = setup("summoner", 19);
  expect(user.creatureSkills?.map(s => s.id)).toEqual(["detonate", "frost_nova", "chain_lightning", "bastion"]);
  expect(user.skills.map(s => s.id)).not.toContain(bastion.id);
  for (const element of ["fire", "ice", "lightning", "earth"] as const) {
    const { creature } = previewSummon(s, element, at(4, 4))!;
    expect(creature.skills.some(s => s.id === bastion.id)).toBe(element === "earth");
  }
});

test("the registry rejects invalid enclosure dimensions, cost and strike combinations", () => {
  const valid = { schema_version: "1.32", skills: [bastion] };
  expect(skillsSchema.safeParse(valid).success).toBe(true);
  for (const patch of [
    { area: { ...bastion.area, enclosure: { width: 4, depth: 3 } } },
    { area: { ...skill("stone_wall").area, enclosure: { width: 5, depth: 3 } } },
    { summoner_cost: 0.1 },
  ]) {
    expect(skillsSchema.safeParse({ ...valid, skills: [{ ...bastion, ...patch }] }).success).toBe(false);
  }
});

test.each([[127, 25], [128, 26]])("20%% of %i costs %i and must leave at least 1 HP", (maxHp, cost) => {
  const { state, owner, body, cast } = lab(19);
  owner.maxHp = maxHp;
  for (const hp of [cost - 1, cost]) {
    owner.hp = hp;
    expect(skillStatus(state, body, bastion)).toBe("Summoner needs more than " + cost + " HP");
    expect(cast()).toBeNull();
  }
  owner.hp = cost + 1;
  const preview = cast()!;
  expect(preview).toMatchObject({ payment: { cost, hpAfter: 1 } });
  expect(get(preview.result, owner.id).hp).toBe(1);
  expect(get(preview.result, body.id)).toMatchObject({ cooldowns: {}, hasAttacked: true });
  expect(previewArea(preview.result, body.id, bastion.id, at(5, 4))).toBeNull();
});

test("Earth form casts, pays and owns the wall, other Earth bodies are immune", () => {
  const { s, user } = setup("summoner", 19);
  user.hp = Math.round(user.maxHp / 2);
  const form = previewForm(s, "earth")!.result;
  const active = selectUnit(endPhase(endPhase(form)), user.id);
  const caster = get(active, user.id);
  const { body } = lab();
  active.units.push({ ...body, ...at(3, 2), creature: { ...body.creature!, ownerId: "guard" } });
  Object.assign(get(active, "guard"), at(5, 2), { form: caster.form });
  const p = previewArea(active, caster.id, bastion.id, at(4, 4))!;
  expect(get(p.result, caster.id).hp).toBe(caster.hp - Math.round(caster.maxHp / 5));
  expect(p.hits).toHaveLength(2);
  for (const hit of p.hits) {
    expect(hit).toMatchObject({ damage: 0, immune: true });
    expect(rubbleAt(p.result, hit.hit)).toBeUndefined();
  }
  expect(p.result.rubble).toHaveLength(7);
  expect(p.result.rubble!.every(t => t.ownerId === caster.id)).toBe(true);
});

test("the only exit is toward the caster and a staff cannot shoot across the side", () => {
  const { state, cast } = lab();
  const mage = Object.assign(get(state, "enemy_mage"), at(6, 3));
  const target = Object.assign(get(state, "guard"), at(8, 3));
  const turn = { ...cast()!.result, phase: "enemy" as const, selectedUnitId: null };
  const clear = { ...turn, rubble: [] };
  expect(previewAttack(clear, mage.id, target.id)).toBeTruthy();
  expect(previewAttack(turn, mage.id, target.id)).toBeNull();
  const moves = reachableTiles(turn, mage.id);
  expect(moves).toContainEqual(at(6, 5));
  expect(moves.every(t => t.row >= 5 || (t.row >= 3 && t.column >= 4 && t.column <= 6))).toBe(true);
});
