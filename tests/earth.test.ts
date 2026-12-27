import { expect, test } from "vitest";
import { areaCentres, previewArea, resolveArea } from "../src/engine/core/area";
import { endPhase, selectUnit } from "../src/engine/core/battleState";
import { previewAttack, skillImpact } from "../src/engine/core/combat";
import { reachableTiles, undoMove } from "../src/engine/core/movement";
import { previewRubble } from "../src/engine/core/rubbleAttack";
import { skillStatus } from "../src/engine/core/skills";
import { startStatuses } from "../src/engine/core/status";
import { previewForm, previewSummon, summonOptions } from "../src/engine/core/summon";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { gearReason } from "../src/translate/skillRegistry";
import { at, get, setup, skill } from "./lightningSetup";

const base = prepareBattle("the-proving-ground")!.initialState!;
const wall = "stone_wall";
const axes = [[0, -1], [0, 1], [-1, 0], [1, 0]];

function lab(id = "mage", level = 20) {
  const s = fieldLineup(base, 4, defaultTicks(base), level,
    { unit_guard: ["defense", "magic"], unit_class_mage: ["magic", "defense"] },
    ["unit_guard:runeknight", "unit_class_mage:runeknight"]);
  s.phase = "ally";
  s.selectedUnitId = id;
  s.units.forEach((u, i) => Object.assign(u, at(i, 9)));
  const user = Object.assign(get(s, id), at(4));
  const foe = get(s, "enemy_fighter");
  const ally = get(s, "scout");
  return { s, user, foe, ally };
}

test("level 19, shield required, staff range four, no Undo, cooldown two", () => {
  expect(gearReason(skill(wall))).toBe("Needs the shield");
  expect(lab("guard", 18).user.skills.some(v => v.id === wall)).toBe(false);
  const { s, user } = lab("mage", 19);
  expect(previewArea(s, user.id, wall, at(9))).toBeNull();
  const p = previewArea(s, user.id, wall, at(8))!;
  expect(get(p.result, user.id)).toMatchObject({ hasAttacked: true, cooldowns: { stone_wall: 2 }});
  expect(undoMove(p.result)).toBe(p.result);
  user.blinded = true;
  user.dazzled = 1;
  expect(previewArea(s, user.id, wall, at(6))).toBeNull();
  expect(previewArea(s, user.id, wall, at(5))).toBeTruthy();
});

test.each([...axes, [1, 1]])("staff wall across (%i, %i), vertical on ties", (x, y) => {
  const { s, user } = lab();
  const c = at(4+2*x, 5+2*y);
  const p = previewArea(s, user.id, wall, c)!;
  expect(p.result.rubble).toHaveLength(3);
  for (const side of [-1, 0, 1]) {
    const t = y ? at(c.column+side, c.row) : at(c.column, c.row+side);
    expect(p.result.rubble).toContainEqual({ ...t, ownerId: user.id, stacks: 1 });
  }
});

test("walls hit standing friends and foes, leave downed squares and clip edges", () => {
  const { s, user, foe, ally } = lab();
  Object.assign(foe, at(6));
  Object.assign(ally, at(6, 4));
  Object.assign(get(s, "fighter"), at(6, 6), { downed: true, hp: 0 });
  const p = previewArea(s, user.id, wall, foe)!;
  expect(p.result.rubble).toEqual([]);
  expect(p.hits).toHaveLength(2);
  expect(p.friendly).toBe(true);
  for (const { hit, damage } of p.hits) {
    expect(damage).toBe(Math.round((user.stats.magic-hit.stats.resistance)*.5));
    expect(get(p.result, hit.id).hp).toBe(hit.hp-damage);
  }
  Object.assign(user, at(1, 1));
  expect(previewArea(s, user.id, wall, at(0, 0))!.result.rubble).toHaveLength(2);
});

test("an empty illusion square changes hands and caps at three, even when ownership changes at the cap", () => {
  const { s, user, foe } = lab();
  foe.illusion = at(5);
  let state = previewArea(s, user.id, wall, at(5))!.result;
  expect(get(state, foe.id).illusion).toBeUndefined();
  for (const stacks of [1, 2, 3]) {
    expect(state.rubble!.map(t => t.stacks)).toEqual([stacks, stacks, stacks]);
    state = resolveArea(state, user, skill(wall), at(5), true).result;
  }
  Object.assign(foe, at(6));
  state = resolveArea(state, foe, skill(wall), at(5), true).result;
  expect(state.rubble!.every(r => r.ownerId === foe.id && r.stacks === 3)).toBe(true);
  expect(startStatuses(state).rubble).toEqual(state.rubble);
  expect(startStatuses({ ...state, phase: "enemy" }).rubble![0].stacks).toBe(2);
});

test.each([1, 2, 3])("%i stacks last through opposing phases, even with owner down", stacks => {
  const { s, user } = lab();
  s.rubble = [{ ...at(5), ownerId: user.id, stacks }];
  Object.assign(user, { hp: 0, downed: true });
  let state = s;
  for (let n=stacks; n>0; n--) {
    state = endPhase(state);
    expect(state.rubble![0].stacks).toBe(n);
    state = endPhase(state);
    expect(state.rubble![0]?.stacks ?? 0).toBe(n-1);
  }
});

test.each(axes)("sword strike (%i, %i) and a separate row behind, no imbue or double", (x, y) => {
  const { s, user, foe, ally } = lab("guard");
  Object.assign(user, { exactSpeed: 100 });
  user.imbue = "fire";
  Object.assign(foe, at(4+x, 5+y));
  Object.assign(ally, at(4+2*x, 5+2*y));
  const equipped = user.skills.find(v => v.id === wall)!;
  expect(areaCentres(user, equipped, s)).toEqual([at(foe.column, foe.row)]);
  const p = previewArea(s, user.id, wall, foe)!;
  expect(p.hits.find(h => h.hit === foe)).toMatchObject({ damage: 36, earthDamage: 14 });
  expect(p.hits.find(h => h.hit === ally)?.damage).toBe(14);
  expect(p.hits.some(h => h.secondDamage)).toBe(false);
  expect(get(p.result, user.id).imbue).toBe("fire");
  for (const sign of [-1, 1]) expect(p.result.rubble).toContainEqual(
    { ...at(ally.column+sign*y, ally.row+sign*x), ownerId: user.id, stacks: 1 });
  user.blinded = true;
  expect(skillStatus(s, user, equipped)).toBe("Blinded");
  expect(previewArea(s, user.id, wall, foe)).toBeNull();
});

test.each(["fire", "ice", "lightning"] as const)("sword at the board edge is one physical hit against %s", element => {
  const { s, user, foe } = lab("guard");
  Object.assign(user, at(1));
  Object.assign(foe, at(0), { elementalShield: element });
  const p = previewArea(s, user.id, wall, foe)!;
  expect(p.hits[0].answered).toBe(element === "lightning" ? undefined : element);
  expect(p.result.rubble).toEqual([]);
});

test.each(axes)("Earth creature and Rockfall (%i, %i)", (x, y) => {
  const { s, user, foe } = setup("summoner");
  Object.assign(user, at(4-y, 5+x));
  Object.assign(foe, at(4+x, 5+y));
  const { result, creature } = previewSummon(s, "earth", at(4))!;
  expect(creature.skills.map(v=>v.id)).toEqual(["rockfall", "bastion"]);
  expect(creature.stats.range).toBe(2);
  expect(summonOptions(result, user, skill("summon"))!.elements).not.toContain("earth");
  const ready = selectUnit(result, creature.id);
  const p = previewArea(ready, creature.id, "rockfall", foe)!;
  expect(p.hits[0].damage).toBe(Math.round((user.stats.magic-foe.stats.resistance)/2));
  expect(get(p.result, user.id).hp).toBe(get(result, user.id).hp-Math.round(user.maxHp/10));
  expect(p.result.rubble).toHaveLength(2);
  for (const sign of [-1, 1]) expect(p.result.rubble).toContainEqual(
    { ...at(foe.column+y*sign, foe.row+x*sign), ownerId: user.id, stacks: 1 });
  expect(get(p.result, creature.id).cooldowns).toEqual({});
  const t = at(4-x, 5-y);
  ready.rubble = [{ ...t, ownerId: user.id, stacks: 1 }];
  expect(previewRubble(ready, creature, t)?.left).toBe(0);
  expect(previewAttack(ready, creature.id, foe.id)?.damage).toBe(user.stats.magic-foe.stats.resistance);
});

test("creature and form ignore either side's Earth magic but cannot walk through rubble", () => {
  const { s, user, foe, ally } = setup("summoner");
  const { creature, result } = previewSummon(s, "earth", at(3))!;
  const rubble = [{ ...at(3, 4), ownerId: user.id, stacks: 2 }];
  expect(reachableTiles({ ...result, rubble }, creature.id)).not.toContainEqual(at(3, 4));
  user.hp = 1;
  const form = get(previewForm(s, "earth")!.result, user.id);
  const formed = { ...s, units: s.units.map(u=>u===user?form: u), rubble };
  expect(reachableTiles(formed, user.id)).not.toContainEqual(at(3, 4));
  for (const body of [creature, form]) {
    expect(body.skills.map(v=>v.id)).toEqual(["rockfall", "bastion"]);
    for (const source of [foe, ally]) {
      const effect = skill(wall).effect;
      if (effect.type !== "damage") throw Error();
      expect(skillImpact(source, body, effect, body, "ranged", "earth")).toMatchObject({ damage: 0, immune: true });
    }
  }
});
