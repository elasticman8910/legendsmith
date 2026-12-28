import { priorityAction } from "./priorityAction";
import { expect, test } from "vitest";
import { actionTap, cancelAction } from "../components/actionTap";
import { areaHits, areaTiles, previewArea, resolveArea } from "../src/engine/core/area";
import { waitUnitById } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { inspectionArea } from "../src/engine/core/boardReach";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { enemyReach } from "../src/engine/core/enemyReach";
import { dragMove, moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { previewRubble, rubbleTargets } from "../src/engine/core/rubbleAttack";
import { previewDispel, previewSkill, skillOptions, skillStatus } from "../src/engine/core/skills";
import { previewSummon } from "../src/engine/core/summon";
import { weaponsById } from "../src/translate/weapons";
import { at, get, setup, skill } from "./lightningSetup";

const rock = (column = 5, row = 5, stacks = 3) => ({ column, row, stacks, ownerId: "guard" });
function field() {
  const lab = setup();
  const { s, user, foe } = lab;
  Object.assign(foe, at(6));
  s.rubble = [rock()];
  Object.assign(user, { exactSpeed: 10 });
  Object.assign(get(s, "guard"), { exactSpeed: 10 });
  return lab;
}

test.each(["ordinary", "stealth", "illusion"])("%s cannot enter, pass through, or drag over rubble", kind => {
  const { s, user } = field();
  if (kind === "stealth") user.stealth = { hidden: false, bonus: .5 };
  if (kind === "illusion") user.iceMove = 0;
  expect(moveUnit(s, 5, 5)).toBe(s);
  expect(dragMove(s, [at(4), at(5), at(5, 6)], at(5, 6))).toBe(s);
  expect(reachableTiles(s, user.id)).not.toContainEqual(at(5));
  expect(inspectionArea(s, user.id)!.move).not.toContainEqual(at(5));
});

test("no summon onto rubble and a Shield Bash cannot push into it", () => {
  const { s, user, foe } = setup("summoner");
  s.rubble = [rock(3), rock(6)];
  expect(previewSummon(s, "earth", at(3))).toBeNull();
  user.skills = [skill("guard_bash")];
  expect(get(previewSkill(s, "guard_bash", foe.id)!.result, foe.id)).toMatchObject(at(5));
});

test.each(["staff", "lance", "creature"])("%s checks each straight axis, keeps adjacent attacks", kind => {
  const { s, user, foe } = field();
  if (kind === "creature") user.creature = { ownerId: "guard", element: "earth", leash: 3 };
  if (kind === "lance") user.weapon = weaponsById.get("lance");
  const preview = () => previewAttack(s, user.id, foe.id);
  expect(preview()).toBeNull();
  s.rubble = [rock(4, 4)];
  Object.assign(foe, at(4, 3));
  expect(preview()).toBeNull();
  Object.assign(foe, at(5, 4));
  expect(!!preview()).toBe(kind !== "lance");
  Object.assign(foe, at(5));
  expect(preview()).toBeTruthy();
});

test.each(["aimed_shot", "silencing_shot"])("%s needs a clear straight line", id => {
  const { s, user, foe } = field();
  user.skills = [skill(id)];
  expect(previewSkill(s, id, foe.id)).toBeNull();
  s.rubble = [];
  expect(previewSkill(s, id, foe.id)).toBeTruthy();
});

test.each(["sword", "staff"])("%s Spellstrike stops even diagonally, leaving all stacks", weapon => {
  const { s, user, foe } = field();
  user.weapon = weaponsById.get(weapon);
  Object.assign(foe, at(7, 2));
  s.rubble = [rock(6, 3)];
  const cast = previewArea(s, user.id, "spellstrike", foe)!;
  expect(cast.hits).toHaveLength(0);
  expect(cast.result.rubble).toEqual(s.rubble);
  expect(get(cast.result, user.id)).toMatchObject(weapon === "staff" ? at(4) : at(5, 4));
});

test.each(["lightning_bolt", "arc", "chain_lightning"])("%s ends before the first rock", id => {
  const { s, user, foe } = field();
  Object.assign(foe, at(7));
  s.rubble = [rock(6)];
  Object.assign(get(s, "enemy_guard"), at(5));
  Object.assign(get(s, "scout"), at(5, 4));
  const spell = skill(id);
  const tiles = areaTiles(at(5), spell.area!, user, undefined, s.units, s.rubble);
  expect(tiles).toEqual(id === "chain_lightning" ? [at(5), at(5, 4)] : [at(5)]);
  expect(areaHits(s, user, spell, at(5)).some(h => h.hit === foe)).toBe(false);
});

test.each(["flame_cross", "firestorm", "archmage_firestorm", "frost_shards", "cleansing_fire",
  "flare", "frost_nova", "detonate", "ice_spike", "rockfall", "stone_wall"])("%s keeps its area across rubble", id => {
  const { s, user } = field();
  const spell = skill(id);
  const aim = spell.range === 0 ? user : at(5);
  const clear = areaTiles(aim, spell.area!, user, undefined, s.units);
  expect(clear.length).toBeGreaterThan(0);
  expect(areaTiles(aim, spell.area!, user, undefined, s.units, s.rubble)).toEqual(clear);
});

test("Mend and Dispel can cross rubble, Dispel clears one square, Cleansing Fire clears the area", () => {
  const { s, user, ally } = field();
  Object.assign(ally, at(4, 3), { hp: 1 });
  s.rubble = [rock(), rock(4, 4), rock(3), rock(2)];
  user.skills = [skill("dispel"), { ...skill("mend"), range: 2 }];
  expect(skillOptions(s, user.id, "mend").some(o => o.hit === ally)).toBe(true);
  const dispel = previewDispel(s, "dispel", at(2))!;
  expect(dispel.removed).toEqual(["Rubble"]);
  expect(dispel.result.rubble).toEqual(s.rubble.slice(0, 3));
  expect(resolveArea(s, user, skill("cleansing_fire"), at(4), true).result.rubble).toEqual([rock(2)]);
  expect(resolveArea(s, user, skill("flame_cross"), at(5), false).result.rubble).toEqual(s.rubble);
});

test.each(["ally", "enemy"] as const)("either weapon breaks stacks on the %s phase", faction => {
  const { s, user } = field();
  s.phase = faction;
  user.faction = faction;
  for (const id of ["sword", "staff"]) {
    user.weapon = weaponsById.get(id);
    Object.assign(user, { attackType: id === "staff" ? "magic" : "physical" });
    Object.assign(user, { exactSpeed: 10 });
    const p = previewRubble(s, user, at(5))!;
    expect(p.left).toBe(2);
    expect(get(p.result, user.id).hasAttacked).toBe(true);
    expect(previewRubble(p.result, get(p.result, user.id), at(5))).toBeNull();
    Object.assign(user, { exactSpeed: 15 });
    const double = previewRubble(s, user, at(5))!;
    expect(double.left).toBe(1);
    expect(previewRubble({ ...s, rubble: [rock(5, 5, 2)] }, user, at(5))!.result.rubble).toEqual([]);
  }
});

test("a lance stops on the rock, or hits both a nearer unit and the rock", () => {
  const { s, user, foe } = field();
  user.weapon = weaponsById.get("lance");
  expect(get(previewRubble(s, user, at(5))!.result, foe.id).hp).toBe(foe.hp);
  Object.assign(foe, at(5));
  s.rubble = [rock(6)];
  const next = attackUnit(s, foe.id);
  expect(next.rubble![0].stacks).toBe(2);
  expect(get(next, foe.id).hp).toBeLessThan(foe.hp);
  expect(previewRubble(s, user, at(6))!.result.rubble).toEqual(next.rubble);
});

test("Sweep and Sunder cost one stack, Sunder accepts normal preview and confirm gestures", () => {
  const { s, user } = field();
  user.skills = [skill("sunder"), skill("sweep")];
  expect(previewArea(s, user.id, "sweep", at(5))!.result.rubble![0].stacks).toBe(2);
  expect(skillStatus(s, user, user.skills[0])).toBe("Ready");
  const start = { kind: "skill" as const, actionId: "sunder", id: null };
  const tap = (time: number) => ({ ...at(5), time });
  const a = actionTap(s, start, tap(0));
  const b = actionTap(s, a.focus!, tap(90), a.previousTap);
  expect(b.state).toBe(s);
  const c = actionTap(s, b.focus!, tap(190), b.previousTap);
  const d = actionTap(s, c.focus!, tap(280), c.previousTap);
  expect(d.state.rubble![0].stacks).toBe(2);
  expect(get(d.state, user.id).cooldowns.sunder).toBe(1);
  expect(rubbleTargets(s, user, skill("flame_cross"))).toEqual([]);
});

test("a stationary enemy staff cannot threaten through rubble and breaks the obstacle", () => {
  const { s, user, foe } = field();
  s.units = [user, foe];
  s.phase = "enemy";
  s.selectedUnitId = null;
  Object.assign(foe, { exactSpeed: 10 });
  foe.skills = [];
  foe.pinned = true;
  foe.stats = { ...foe.stats, range: 2 };
  foe.weapon = weaponsById.get("staff");
  Object.assign(foe, { attackType: "magic" });
  expect(enemyReach(s)).not.toContainEqual(at(4));
  expect(inspectionArea(s, foe.id)!.attack).not.toContainEqual(at(4));
  expect(priorityAction(s).rubble![0].stacks).toBe(2);
  s.rubble = [];
  expect(enemyReach(s)).toContainEqual(at(4));
});

test("enemy walks around a rock when it can attack the unit", () => {
  const { s, user, foe } = field();
  s.units = [user, foe];
  s.phase = "enemy";
  s.selectedUnitId = null;
  const next = nextEnemyAction(s);
  expect(next.rubble).toEqual(s.rubble);
  expect(get(next, user.id).hp).toBeLessThan(user.hp);
  expect(get(next, foe.id)).not.toMatchObject(at(5));
});

test("moving into range of rubble leaves the ordinary attack available", () => {
  const { s, user } = field();
  user.skills = [];
  user.slots = [null, null];
  Object.assign(user, at(2));
  const moved = moveUnit(s, 3, 5);
  expect(get(moved, user.id)).toMatchObject({ column: 3, hasActed: false });
  expect(rubbleTargets(moved, get(moved, user.id))).toHaveLength(1);
});

test("undoing a Wait restores rubble cleared by a countdown release", () => {
  const { s, foe, user } = field();
  foe.skills = [skill("cleansing_fire")];
  const cast = beginChannel({ ...s, phase: "enemy" }, foe.id, "cleansing_fire", { kind: "area", centre: at(5) });
  get(cast, foe.id).channel!.remaining = 1;
  const ready = { ...cast, phase: "ally" as const };
  const landed = waitUnitById(ready, user.id);
  expect(landed.rubble).toEqual([]);
  expect(undoMove(landed).rubble).toEqual(s.rubble);
});

test("a physical skill can approach a rock and cancel before breaking it", () => {
  const { s, user } = field();
  user.skills = [skill("sunder")];
  Object.assign(user, at(3));
  const tap = actionTap(s, { kind: "skill", actionId: "sunder", id: null }, at(5));
  expect(get(tap.state, user.id)).toMatchObject(at(4));
  expect(tap.focus).toMatchObject({ square: at(5) });
  expect(cancelAction(tap.state, tap.focus!).state).toBe(s);
});
