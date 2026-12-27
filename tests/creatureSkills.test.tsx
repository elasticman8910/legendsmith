import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AreaHits } from "../components/AreaHits";
import AreaPanel from "../components/AreaPanel";
import { UnitDetails } from "../components/UnitDetails";
import { areaCentres, areaTiles, previewArea } from "../src/engine/core/area";
import { endPhase, isInBattle, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnitById, previewAttack } from "../src/engine/core/combat";
import { creatures, outOfReach } from "../src/engine/core/creatures";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { skillStatus, useItem, useSkill } from "../src/engine/core/skills";
import { leaveForm, previewForm, previewSummon, summonOptions } from "../src/engine/core/summon";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const at = (column: number, row = 5) => ({ column, row });
const round = (s: BattleState) => endPhase(endPhase(s));
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const enemy = "enemy_fighter";

function setup(id = "unit_class_mage") {
  const s = fieldLineup(base, 4, [id, "unit_guard", "unit_acolyte"], 10,
    { [id]: ["magic","hp"] }, [id + ":summoner"]);
  const owner = s.units.find(u => u.rosterRef === id && u.faction === "ally")!;
  s.phase = "ally";
  s.selectedUnitId = owner.id;
  Object.assign(owner, at(4));
  Object.assign(get(s, enemy), at(6));
  return s;
}

function ready(element: "fire" | "ice", setupState = setup()) {
  const { result, creature } = previewSummon(setupState, element, at(5))!;
  const s = selectUnit(result, creature.id);
  return { s, body: get(s, creature.id), owner: get(s, creature.creature!.ownerId) };
}

test.each([{ aegis: 14 }, { fortifyBonus: 8 }, { sanctuary: 8 }, { sunderedUntil: "enemy" }])(
  "temporary defense changes stay on the Summoner %o", effect => {
    const initial = setup();
    Object.assign(get(initial, "mage"), effect);
    const { body } = ready("ice", initial);
    expect(body.stats).toMatchObject({ defense: 10, resistance: 10 });
  });

test.each([["unit_class_mage", 88, 9], ["unit_monk", 158, 16]] as const)(
  "%s at %i max HP pays %i only at confirmation", (id, maxHp, cost) => {
    const { s, owner, body } = ready("fire", setup(id));
    Object.assign(owner, at(4,6));
    expect(owner.maxHp).toBe(maxHp);
    const cast = previewArea(s, body.id, "flare", body)!;
    expect(owner.hp).toBe(maxHp / 2);
    expect(get(cast.result, owner.id).hp).toBe(owner.hp - cost);
    expect(get(cast.result, body.id)).toMatchObject({ hp: body.maxHp, hasAttacked: true, cooldowns: {} });
    expect(undoMove(cast.result)).toBe(cast.result);
    expect(previewArea(cast.result, body.id, "flare", body)).toBeNull();
    owner.hp = cost;
    expect(skillStatus(s, body, body.skills[0])).toBe("Summoner needs more than " + cost + " HP");
    expect(previewArea(s, body.id, "flare", body)).toBeNull();
  });

test("Flare centres on the creature, hits four neighbors, Melts and pays before friendly fire", () => {
  const { s, body, owner } = ready("fire");
  Object.assign(get(s, "enemy_guard"), at(5,4), { chill: 2 });
  Object.assign(get(s, "guard"), at(5,6));
  expect(areaCentres(body, body.skills[0])).toEqual([at(5)]);
  expect(previewArea(s, body.id, "flare", at(6))).toBeNull();
  const cast = previewArea(s, body.id, "flare", body)!;
  expect(cast.friendly).toBe(true);
  expect(cast.hits.map(h => [h.hit.id, h.damage])).toEqual([
    ["enemy_guard", 46], [owner.id, 23], [enemy, 23], ["guard", 23],
  ]);
  expect(get(cast.result, owner.id).hp).toBe(44 - 9 - 23);
  const html = renderToStaticMarkup(<AreaPanel skill={body.skills[0]} preview={cast} />);
  expect(html).toContain("Summoner HP 44 → 35 · Cost 9 HP");
  expect(html).toContain("Your units will be hit");
  expect(renderToStaticMarkup(<AreaHits preview={cast} />)).toContain("35 → 12");
  expect(get(cast.result, "enemy_guard").chill).toBeUndefined();
  expect(get(cast.result, body.id).hp).toBe(44);
});

test.each([
  ["up", at(5,4), at(4,3), at(6,3)], ["down", at(5,6), at(4,7), at(6,7)],
  ["left", at(4), at(3,4), at(3,6)], ["right", at(6), at(7,4), at(7,6)],
] as const)("Ice Spike turns %s, hits the tip and both wings and chills each", (facing, tip, a, b) => {
  const { s, body, owner } = ready("ice");
  const targets = [enemy, "enemy_guard", "guard"];
  Object.assign(owner, at(4,4));
  targets.forEach((id, i) => Object.assign(get(s,id), [tip, a, b][i]));
  expect(areaCentres(body, body.skills[0])).toHaveLength(4);
  expect(areaTiles(tip, body.skills[0].area!, body)).toEqual(expect.arrayContaining([tip, a, b]));
  expect(previewArea(s, body.id, "ice_spike", a)).toBeNull();
  const cast = previewArea(s, body.id, "ice_spike", tip)!;
  expect(cast.hits).toHaveLength(3);
  expect(cast.friendly).toBe(true);
  for (const id of targets) expect(get(cast.result, id)).toMatchObject({ hp: get(s,id).hp - 17, chill: 1 });
  expect(get(cast.result, body.id)).toMatchObject({ facing, hasAttacked: true });
  expect(get(cast.result, owner.id).hp).toBe(35);
});

test.each(["fire", "ice"] as const)("%s against Flame Shield and uses live Magic", element => {
  const { s, body, owner } = ready(element);
  const aim = element === "fire" ? body : at(6);
  owner.stats.magic = 50;
  Object.assign(owner, at(4,4), { silencePhases: 1, chill: 3 });
  const preview = () => previewArea(s, body.id, body.skills[0].id, aim);
  expect(preview()!.hits[0].damage).toBe(element === "fire" ? 40 : 30);
  const target = get(s, enemy);
  target.elementalShield = "fire";
  const after = get(preview()!.result, enemy);
  expect(after.hp).toBe(target.hp - (element === "fire" ? 20 : 30));
  expect(after.chill).toBe(element === "fire" ? undefined : 1);
  expect(after.elementalShield).toBeUndefined();
  body.chill = 3;
  expect(preview()).toBeNull();
});

function transform() {
  const s = selectUnit(round(ready("ice").s), "mage");
  return previewForm(s, "fire")!.result;
}

test("form replaces the unaffordable summon, reserves an element and keeps the bond", () => {
  const s = selectUnit(round(ready("ice").s), "mage");
  const user = get(s, "mage");
  user.hp = 45;
  expect(previewForm(s, "fire")).toBeNull();
  user.hp = 44;
  expect(previewForm(s, "ice")).toBeNull();
  const { result } = previewForm(s, "fire")!;
  expect(result.units).toHaveLength(s.units.length);
  expect(leaveForm(result)).toBe(result);
  expect(get(result, "mage")).toMatchObject({ hp: 44, maxHp: 88, hasAttacked: true, form: { element: "fire" } });
  expect(outOfReach(result, "mage", at(1))).toHaveLength(1);
  expect(selectUnit(result, "guard")).toBe(result);
  expect(selectUnit(result, creatures(result, "mage")[0].id)).not.toBe(result);
  expect(undoMove(result)).toBe(result);
  user.hp = 88;
  const both = selectUnit(round(previewSummon(s, "fire", at(3))!.result), "mage");
  const owner = get(both, "mage");
  expect(summonOptions(both, owner, skillsById.get("summon")!)?.status).toBe("Both creatures summoned");
  expect(previewForm(both, "fire")).toBeNull();
});

test("Monk form preserves the body and spends its own HP for its only spell", () => {
  const s = setup("unit_monk"), owner = get(s, s.selectedUnitId!);
  Object.assign(owner, { hp: 70, downCount: 2, chill: 1, aegis: 12 });
  const form = previewForm(s, "ice")!.result;
  expect(get(form, owner.id)).toMatchObject({ hp: 70, maxHp: 158, downCount: 2, chill: 1, aegis: 12,
    ...at(4), stats: { ...owner.stats, range: 2 }, attackType: "magic", skills: [{ id: "ice_spike" }] });
  const next = selectUnit(round(form), owner.id), user = get(next, owner.id);
  expect(previewAttack(next, owner.id, enemy)?.damage).toBe(18);
  expect(useItem(next, "healing_tonic", owner.id)).toBe(next);
  expect(useSkill(next, "recovery", owner.id)).toBe(next);
  expect(previewSummon(next,"fire",at(5))).toBeNull();
  expect(get(previewArea(next, owner.id, "ice_spike", at(5))!.result, owner.id).hp).toBe(54);
  user.hp = 16;
  expect(previewArea(next, owner.id, "ice_spike", at(5))).toBeNull();
  expect(skillStatus(next, user, user.skills[0])).toBe("Summoner needs more than 16 HP");
});

test("Fire form Melts, still counts as a party member and can be healed and dispelled", () => {
  const s = round(transform());
  const mage = get(s, "mage");
  Object.assign(get(s, enemy), at(4,4), { chill: 2 });
  expect(previewAttack(s, mage.id, enemy)?.damage).toBe(46);
  expect(mage.skills.map(skill => skill.id)).toEqual(["flare"]);
  expect(renderToStaticMarkup(<UnitDetails state={s} unit={mage} inspecting={false} />)).toContain("Fire form");
  const guard = get(s, "guard");
  Object.assign(guard, at(3), { slots: ["healing_tonic",null] });
  expect(get(useItem(selectUnit(s, guard.id),"healing_tonic",mage.id),mage.id).hp).toBe(70);
  guard.skills = [skillsById.get("dispel")!];
  mage.silencePhases = 1;
  const clean = get(useSkill(selectUnit(s,guard.id),"dispel",mage.id),mage.id);
  expect(clean.silencePhases).toBeUndefined();
  expect(clean.form?.element).toBe("fire");
  for (const u of s.units) if (u.faction === "ally" && u !== mage && !u.creature) u.defeated = true;
  mage.silencePhases = undefined;
  expect(leaveForm(selectUnit(s, "mage")).outcome).toBe("defeat");
  const move = moveUnit(selectUnit(s, "mage"), 4, 6);
  expect(move.outcome).toBeFalsy();
  expect(get(move, "mage").row).toBe(6);
});

test.each(["leave", "hit"])("%s downs the owner, dismisses its creature and permits a normal revive", method => {
  const s = selectUnit(round(transform()), "mage");
  const mage = get(s,"mage");
  mage.hp = 1;
  Object.assign(get(s, "guard"), at(3));
  Object.assign(get(s, enemy), at(4,4));
  const down = method === "leave" ? leaveForm(s) : endPhase(attackUnitById(endPhase(s), enemy, mage.id));
  expect(creatures(down, "mage")).toHaveLength(0);
  expect(get(down,"mage").downed).toBe(true);
  expect(undoMove(down)).toBe(down);
  const revived = useItem(selectUnit(down,"guard"),"smelling_salts","mage");
  const normal = get(revived, "mage");
  expect(isInBattle(normal)).toBe(true);
  expect(normal.form).toBeUndefined();
  expect(normal.weapon?.id).toBe("staff");
  expect(normal.skills.map(skill => skill.id)).toEqual(["flame_cross","summon"]);
});

test("friendly fire can down the owner after payment, dismissing the caster after all hits", () => {
  const { s, owner, body } = ready("fire");
  owner.hp = 10;
  const result = previewArea(s, body.id, "flare", body)!.result;
  expect(get(result,owner.id).downed).toBe(true);
  expect(get(result,enemy).hp).toBe(get(s,enemy).hp - 23);
  expect(creatures(result,owner.id)).toHaveLength(0);
  expect(result.selectedUnitId).toBeNull();
});

test("a creature spell after moving commits both the move and payment", () => {
  const { s, body } = ready("ice");
  const moved = moveUnit(s, 5, 4);
  const result = previewArea(moved, body.id, "ice_spike", at(6,4))!.result;
  expect(get(result, body.id)).toMatchObject({ ...at(5,4), hasActed: true });
  expect(get(result, "mage").hp).toBe(35);
  expect(undoMove(result)).toBe(result);
});

test("below the spell price, moving in form still allows voluntary exit", () => {
  const setupState = setup();
  get(setupState, "mage").hp = 9;
  const form = previewForm(setupState, "ice")!.result;
  const moved = moveUnit(selectUnit(round(form), "mage"), 2, 5);
  expect(get(moved, "mage")).toMatchObject({ ...at(2), hasActed: false });
  expect(get(leaveForm(moved), "mage").downed).toBe(true);
});
