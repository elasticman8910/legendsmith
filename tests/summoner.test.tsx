import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { actionTap, type ActionFocus } from "../components/actionTap";
import { latestEvent } from "../components/latestEvent";
import { leashWarnings, SummonPreview } from "../components/Summon";
import { UnitDetails } from "../components/UnitDetails";
import { endPhase, isInBattle, openingSide, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnit, attackUnitById, previewAttack } from "../src/engine/core/combat";
import { creatures } from "../src/engine/core/creatures";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { shortestRoute } from "../src/engine/core/reachability";
import { previewSkillById, skillStatus, useItem, useSkill } from "../src/engine/core/skills";
import { previewForm, previewSummon, summonOptions } from "../src/engine/core/summon";
import { summarizeBattle } from "../src/translate/battleSummary";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions } from "../src/translate/promotions";
import { skillsById } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const skill = skillsById.get("summon")!;
const focus = ["magic", "hp"] as const;
const at = (column: number, row = 5) => ({ column, row });
const round = (s: BattleState) => endPhase(endPhase(s));
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const enemy = "enemy_fighter";

function setup(id = "unit_class_mage") {
  const s = fieldLineup(base, 4, [id, "unit_guard", "unit_acolyte"], 10, { [id]: focus }, [id + ":summoner"]);
  s.phase = "ally";
  const user = s.units.find(u => u.rosterRef === id && u.faction === "ally")!;
  s.selectedUnitId = user.id;
  Object.assign(user, at(4));
  Object.assign(get(s, enemy), at(6));
  return s;
}

function cast(element: "fire" | "ice" = "fire", s = setup()) {
  return previewSummon(s, element, at(5))!.result;
}

test.each([
  ["unit_class_mage", "flame_cross"], ["unit_mage_speed", "flame_cross"],
  ["unit_monk", "recovery"], ["unit_monk_defense", "recovery"],
])("%s qualifies at level 10 and keeps its own kit", (id, starter) => {
  const saved = { promotions: [id + ":summoner"] };
  expect(eligiblePromotions(saved, 9, { [id]: focus }, base)).toEqual([]);
  expect(eligiblePromotions(saved, 10, { [id]: focus }, base)).toEqual(saved.promotions);
  const s = setup(id);
  const user = get(s, s.selectedUnitId!);
  const before = fieldLineup(base, 4, [id], 10, { [id]: focus }).units[0];
  expect(user).toMatchObject({ promotedLetters: "SU", stats: { ...before.stats, move: starter === "recovery" ? 4 : 3 }, weapon: before.weapon });
  expect(user.skills.map(s => s.id)).toEqual([starter, "summon"]);
  expect(s.units.filter(u => u.faction === "enemy").some(u => u.skills.includes(skill))).toBe(false);
});

test.each([["unit_class_mage", 44, 23], ["unit_monk", 79, 18]] as const)(
  "%s pays %i HP and its creature hits for %i immediately", (id, hp, damage) => {
    const s = cast("fire", setup(id));
    const owner = get(s, s.selectedUnitId!);
    const [body] = creatures(s, owner.id);
    expect(owner).toMatchObject({ hp, maxHp: 2 * hp, hasAttacked: true, cooldowns: {} });
    expect(body).toMatchObject({ hp, maxHp: hp, facing: owner.facing, skills: [{ id: "flare" }], attackType: "magic",
      stats: { range: 2, move: owner.stats.move, speed: owner.stats.speed, defense: owner.stats.defense,
        resistance: owner.stats.resistance }, exactSpeed: owner.exactSpeed });
    for (const field of ["level", "weapon", "slots", "downCount"]) expect(body).not.toHaveProperty(field);
    expect(undoMove(s)).toBe(s);
    const moved = moveUnit(selectUnit(s, body.id), 5, 4);
    expect(get(moved, body.id)).toMatchObject(at(5,4));
    const hit = attackUnit(moved, enemy);
    expect(get(hit, enemy).hp).toBe(get(s, enemy).hp - damage);
    expect(get(hit, body.id).hasActed).toBe(true);
  });

test("round half up, require more HP than the cost, reject blocked and diagonal squares", () => {
  const s = setup(), user = get(s, "mage");
  user.maxHp = 89;
  for (const hp of [44, 45]) {
    user.hp = hp;
    expect(skillStatus(s, user, skill)).toBe("Ready");
    expect(previewForm(s, "fire")).toMatchObject({ cost: 45, user: { hp } });
    expect(previewSummon(s, "fire", at(5))).toBeNull();
  }
  user.hp = 46;
  expect(previewSummon(s, "ice", at(5))).toMatchObject({ cost: 45, hpAfter: 1 });
  expect(previewSummon(s, "ice", at(5, 6))).toBeNull();
  [at(3), at(5), at(4,4), at(4,6)].forEach((tile,i) => Object.assign(s.units.filter(u => u !== user)[i], tile));
  expect(skillStatus(s, user, skill)).toBe("No free square");
  expect(previewSummon(s, "fire", at(5))).toBeNull();
});

test("two double taps preview then commit with the selected element", () => {
  const s = setup();
  const aim: ActionFocus = { kind: "skill", id: null, actionId: skill.id, element: "fire" };
  const tap = (time: number) => ({ ...at(5), time });
  let next = actionTap(s, aim, tap(50));
  for (const t of [100, 150, 200]) {
    expect(next.state).toBe(s);
    expect(next.focus).toMatchObject({ square: at(5) });
    next = actionTap(s, next.focus!, tap(t), next.previousTap);
  }
  expect(latestEvent(next.state)).toBe("Summoner summoned a Fire creature (44 HP)");
  expect(next.focus).toBeNull();
  const preview = renderToStaticMarkup(<SummonPreview element="fire" preview={previewSummon(s,"fire",at(5))} />);
  expect(preview).toContain("Cost 44 HP · Summoner 88 → 44 HP");
  expect(preview).toContain("Fire creature · 44 HP");
});

test("no repeated element or third body even after healing", () => {
  let s = selectUnit(round(cast()), "mage");
  get(s,"mage").hp = 88;
  expect(summonOptions(s,get(s,"mage"),skill)?.elements).toEqual(["ice", "lightning", "earth"]);
  expect(previewSummon(s,"fire",at(3))).toBeNull();
  s = selectUnit(round(previewSummon(s,"ice",at(3))!.result), "mage");
  get(s,"mage").hp = 88;
  expect(creatures(s,"mage")).toHaveLength(2);
  expect(previewSummon(s,"fire",at(4,4))).toBeNull();
  expect(previewSummon(s,"ice",at(4,4))).toBeNull();
});

test("a creature copies only permanent defenses but reads live Magic and Melts once", () => {
  const initial = setup();
  Object.assign(get(initial,"mage"), { aegis: 8, fortifyBonus: 16, sanctuary: 12, sunderedUntil: "enemy" });
  const s = cast("fire", initial);
  const [body] = creatures(s,"mage");
  expect(body.stats).toMatchObject({ defense: 10, resistance: 10 });
  get(s,"mage").stats.magic = 40;
  Object.assign(get(s,enemy), { chill: 2, exactSpeed: 4, facing: "left", shield: { fraction: .5 } });
  expect(previewAttack(s, body.id, enemy)).toMatchObject({ damage: 60, secondDamage: 30, melt: 100 });
  expect(get(attackUnitById(s, body.id, enemy),enemy).chill).toBeUndefined();
  const sheet = renderToStaticMarkup(<UnitDetails state={s} unit={body} inspecting={false} />);
  expect(sheet).toContain("Bound to Summoner");
  expect(sheet).toContain("Attacks with Fire · range 2 · Leash 3");
  expect(sheet).toContain("Mag <b>40</b>");
});

test("Ice adds no stacks, Flame Shield halves Fire after Melt, friendly fire follows battle rules", () => {
  const ice = cast("ice"), id = creatures(ice,"mage")[0].id;
  expect(get(attackUnitById(ice,id,enemy),enemy).chill).toBeUndefined();
  expect(previewAttack(ice,id,"mage")).toMatchObject({ friendly: true, damage: 23 });
  const safe = { ...ice, rules: { ...ice.rules, friendly_fire: false } };
  expect(previewAttack(safe,id,"mage")).toBeNull();
  const fire = cast();
  Object.assign(get(fire,enemy), { elementalShield: "fire", chill: 2 });
  const result = attackUnitById(fire,creatures(fire,"mage")[0].id,enemy);
  expect(get(result,enemy).hp).toBe(get(fire,enemy).hp - (get(fire,"mage").stats.magic - get(fire,enemy).stats.resistance));
  expect(get(result,enemy).chill).toBeUndefined();
  expect(get(result,enemy).elementalShield).toBeUndefined();
});

test("allies can Mend and use a Tonic on the creature, which cannot use items itself", () => {
  const s = round(cast()), [body] = creatures(s,"mage");
  body.hp = 10;
  const acolyte = s.units.find(u => u.rosterRef === "unit_acolyte")!;
  Object.assign(acolyte, at(5,4));
  const mend = useSkill(selectUnit(s,acolyte.id),"mend",body.id);
  expect(get(mend,body.id).hp).toBe(10 + acolyte.stats.magic);
  expect(get(useItem(selectUnit(s,"mage"),"healing_tonic",body.id),body.id).hp).toBe(23);
  const selected = selectUnit(s,body.id);
  expect(useItem(selected,"healing_tonic",body.id)).toBe(selected);
});

test("leash restricts destinations, warns before leaving and allows a return until the last Wait", () => {
  const s = round(cast()), [body] = creatures(s,"mage");
  expect(reachableTiles(s,body.id)).toContainEqual(at(5,7));
  expect(reachableTiles(s,body.id)).not.toContainEqual(at(5,8));
  expect(moveUnit(selectUnit(s,body.id),5,8)).toMatchObject({ units: s.units });
  expect(leashWarnings(s,get(s,"mage"),at(1))).toEqual(["Fire creature will be out of reach and vanish at the end of this turn."]);
  const away = waitUnit(moveUnit(selectUnit(s,"mage"),1,5));
  expect(creatures(away,"mage")).toHaveLength(1);
  const lost = waitUnit(selectUnit(away,body.id));
  expect(creatures(lost,"mage")).toEqual([]);
  expect(latestEvent(lost)).toBe("Fire creature vanished (out of reach)");
  expect(creatures(undoMove(lost),"mage")).toHaveLength(1);
  const back = waitUnit(moveUnit(selectUnit(away,body.id),2,5));
  expect(creatures(back,"mage")[0]).toMatchObject(at(2));
  expect(creatures(endPhase(away),"mage")).toHaveLength(0);
});

test("shared lock allows free switching, including after Wait, then releases", () => {
  const s = cast(), [body] = creatures(s,"mage");
  const switched = selectUnit(s,body.id);
  expect(switched.selectedUnitId).toBe(body.id);
  expect(selectUnit(switched,"guard")).toBe(switched);
  const waiting = waitUnit(selectUnit(switched,"mage"));
  expect(selectUnit(waiting,"guard")).toBe(waiting);
  const done = waitUnit(selectUnit(waiting,body.id));
  expect(selectUnit(done,"guard").selectedUnitId).toBe("guard");
});

test("each body loses its own chill on completion, but only one turn counts, including End turn", () => {
  const enemyPhase = endPhase(cast());
  const caster = get(enemyPhase,"enemy_mage");
  const s = endPhase(beginChannel(enemyPhase,caster.id,"archmage_firestorm",{kind:"area",centre:at(caster.column,caster.row)}));
  const [body] = creatures(s,"mage");
  body.chill = 1;
  get(s,"mage").chill = 2;
  const count = (state: BattleState) => get(state,caster.id).channel?.remaining;
  expect(count(s)).toBe(4);
  const first = waitUnit(selectUnit(s,body.id));
  expect(get(first,body.id).chill).toBeUndefined();
  expect(get(first,"mage").chill).toBe(2);
  expect(count(first)).toBe(4);
  const last = waitUnit(selectUnit(first,"mage"));
  expect(count(last)).toBe(3);
  expect(get(last,"mage").chill).toBeUndefined();
  expect(count(endPhase(s))).toBe(1);
});

test.each([2,3])("a Summoner with %i chill stacks or Silence leaves its creature playable", chill => {
  const s = round(cast()), [body] = creatures(s,"mage");
  Object.assign(get(s,"mage"), { silencePhases: 1, chill });
  expect(previewSummon(selectUnit(s,"mage"),"ice",at(3))).toBeNull();
  expect(attackUnit(selectUnit(s,body.id),enemy).log.at(-1)).toMatchObject({ type: "attack", attackerId: body.id });
});

test("an enemy takes a route around a creature and attacks it as an ordinary target", () => {
  const s = endPhase(cast()), [body] = creatures(s,"mage");
  const foe = get(s, enemy);
  Object.assign(get(s,"mage"), at(4,7));
  const path = shortestRoute(s, foe, at(4));
  expect(path).toHaveLength(5);
  expect(path).not.toContainEqual(at(5));
  body.hp = 1;
  const result = nextEnemyAction(s);
  expect(result.log).toContainEqual(expect.objectContaining({ type: "attack", targetId: body.id }));
  expect(latestEvent(result)).toBe("Fire creature vanished (defeated)");
  expect(get(result,body.id)).toMatchObject({ defeated: true, downed: false, hp: 0 });
  expect(get(result,body.id).downCount).toBeUndefined();
  expect(get(result,"mage").hp).toBe(44);
  expect(result.log.some(e => e.type === "died")).toBe(false);
  const ready = selectUnit(endPhase(result),"mage");
  get(ready,"mage").slots = ["smelling_salts",null];
  Object.assign(get(ready,"mage"), at(4));
  expect(useItem(ready,"smelling_salts",body.id)).toBe(ready);
  get(ready,"mage").hp = 88;
  expect(previewSummon(ready,"fire",at(5))!.creature.id).not.toBe(body.id);
});

test("an enemy push outside the leash gives the group its next turn to reconnect", () => {
  const s = endPhase(cast()), [body] = creatures(s,"mage");
  Object.assign(get(s,"mage"), at(2));
  Object.assign(get(s,enemy), at(7));
  Object.assign(get(s,"enemy_guard"), at(4));
  const pushed = previewSkillById(s,"enemy_guard","guard_bash",body.id)!.result;
  expect(get(pushed,body.id)).toMatchObject(at(6));
  const player = endPhase(pushed);
  expect(creatures(player,"mage")).toHaveLength(1);
  const restored = moveUnit(selectUnit(player,body.id),5,5);
  expect(creatures(endPhase(restored),"mage")[0]).toMatchObject(at(5));
});

test("falling removes both bonds, and revival does not bring them back", () => {
  const first = selectUnit(round(cast()),"mage");
  get(first,"mage").hp = 88;
  const s = endPhase(previewSummon(first,"ice",at(3))!.result);
  Object.assign(get(s,enemy), at(4,4));
  Object.assign(get(s,"guard"), at(4,6));
  get(s,"mage").hp = 1;
  const down = attackUnitById(s,enemy,"mage");
  expect(get(down,"mage").downed).toBe(true);
  expect(creatures(down,"mage")).toEqual([]);
  expect(down.log.filter(e => e.type === "vanish" && e.reason === "Summoner down")).toHaveLength(2);
  const revived = useItem(selectUnit(endPhase(down),"guard"),"smelling_salts","mage");
  expect(isInBattle(get(revived,"mage"))).toBe(true);
  expect(creatures(revived,"mage")).toEqual([]);
});

test("creatures cannot save an eliminated party, change opening Speed or appear in party fates", () => {
  const s = endPhase(cast()), [body] = creatures(s,"mage");
  for (const u of s.units) {
    u.stats.speed = u.creature ? 99 : u.faction === "enemy" ? 10 : 5;
    if (u.faction === "ally" && u.id !== "mage" && !u.creature) u.defeated = true;
  }
  expect(openingSide(s.units)).toBe("enemy");
  Object.assign(get(s,enemy), at(4,4));
  get(s,"mage").hp = 1;
  const loss = attackUnitById(s,enemy,"mage");
  expect(loss.outcome).toBe("defeat");
  const result = summarizeBattle(loss);
  expect(result.ok).toBe(true);
  if (result.ok) {
    expect(Object.keys(result.summary.unit_fates)).toHaveLength(s.units.length - 1);
    expect(result.summary.unit_fates).not.toHaveProperty(body.id);
  }
});

test("moving before the cast finishes the owner but neither waits the creature nor allows Undo", () => {
  const moved = moveUnit(setup(),4,4);
  const result = previewSummon(moved,"ice",at(4,3))!.result;
  const [body] = creatures(result,"mage");
  expect(get(result,"mage").hasActed).toBe(true);
  expect(undoMove(result)).toBe(result);
  expect(selectUnit(result,"guard")).toBe(result);
  expect(selectUnit(result,body.id).selectedUnitId).toBe(body.id);
  expect(body.facing).toBe(get(result,"mage").facing);
  expect(selectUnit(waitUnit(selectUnit(result,body.id)),"guard").selectedUnitId).toBe("guard");
});
