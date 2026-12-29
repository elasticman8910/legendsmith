import { expect, test, vi } from "vitest";
import { previewAttack, attackUnit, strikeIllusion } from "../src/engine/core/combat";
import { advanceChannels, finishUnitTurn } from "../src/engine/core/channel";
import { silence } from "../src/engine/core/status";
import { previewRubble } from "../src/engine/core/rubbleAttack";
import { equippedSkills } from "../src/translate/skillRegistry";
import { at, get, skill } from "./lightningSetup";
import { ranger } from "./rangerSetup";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { eligiblePromotions, qualifies, selectedPromotion, weaponsFor } from "../src/translate/promotions";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";
import { prepareBattle } from "../src/translate/prepareBattle";

const base = prepareBattle("the-proving-ground")!.initialState!;

test.each([
  ["unit_fighter", "ranger", "bow", 3, "volley", "charged_shot", 33, 11],
  ["unit_scout", "ranger", "bow", 3, "stealth", "charged_shot", 16, 28],
] as const)("%s to %s, both thresholds, weapons, inherited skills and saved choice", (id, hybrid, weapon, move, inherited, signature, a, b) => {
  const choice = id + ":" + hybrid;
  const rule = selectedPromotion(id, [choice])!;
  const needs = rule.needs;
  expect(needs.stats.map(n => n.value)).toEqual([a, b]);
  const pair = { [id]: needs.stats.map(n => n.stat) };
  const user = fieldLineup(base, 4, [id], 10, pair, [choice]).units[0];
  expect(user).toMatchObject({ weapon: { id: weapon }, stats: { move }, name: rule.name });
  expect(user.skills.map(s => s.id)).toEqual([inherited, signature]);
  expect(qualifies(needs, 9, user.stats)).toBe(false);
  for (const n of needs.stats) {
    expect(qualifies(needs, 10, { ...user.stats, [n.stat]: n.value - 1 })).toBe(false);
  }
  expect(rule.weapons).toEqual(["bow"]);
  const weapons = { [id]: "bow" };
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_: string, v: string) => raw = v, getItem: () => raw });
  try {
    saveStandaloneLineup("the-proving-ground", [id], 20, pair, [choice], weapons);
    const saved = loadStandaloneLineup("the-proving-ground");
    const picked = eligiblePromotions(saved, 20, focusForParty(saved), base);
    expect(picked).toEqual([choice]);
    const equipped = weaponsFor(saved, picked);
    expect(equipped).toEqual(weapons);
    const again = fieldLineup(base, 4, [id], 20, pair, picked, equipped).units[0];
    expect(again.stats.move).toBe(move);
    expect(again.weapon?.id).toBe("bow");
    expect(again.skills.map(s => s.id)).toEqual([inherited, "charged_shot", "steady_aim", "piercing_shot"]);
  } finally { vi.unstubAllGlobals(); }
});

test("bow reach, equipment and line of sight", () => {
  const { s, user, foe, ally } = ranger();
  expect(user.weapon).toMatchObject({ range: 4, attack_type: "physical", contact: "ranged" });
  expect(equippedSkills(["sweep", "backstab", "stealth"].map(skill), user.weapon).skills).toEqual([skill("stealth")]);
  const aim = () => previewAttack(s, user.id, foe.id);
  for (let i = 1; i <= 4; i++) {
    foe.column = 4 + i;
    expect(aim()).toMatchObject({ damage: 45, secondDamage: 45 });
  }
  foe.column = 9;
  expect(aim()).toBeNull();
  foe.column = 8;
  s.rubble = [{ ...at(6), stacks: 3, ownerId: foe.id }];
  expect(aim()).toBeNull();
  expect(previewRubble(s, user, at(6))!.left).toBe(1);
  s.rubble = [];
  foe.illusion = at(7);
  expect(get(strikeIllusion(s, user.id, at(7)), foe.id).illusion).toBeUndefined();
  Object.assign(ally, at(6));
  Object.assign(s.rules, { line_of_sight: true });
  expect(aim()?.hit.id).toBe(ally.id);
});

test("bow uses the countdown, interruption and physical shield rules", () => {
  const { s, user, foe, cast, land } = ranger();
  foe.elementalShield = "ice";
  for (const [speed, count] of [[10, 4], [15, 3], [20, 2]]) {
    Object.assign(user, { exactSpeed: speed });
    const start = cast().result;
    expect(get(start, user.id)).toMatchObject({ cooldowns: { charged_shot: 1 }, channel: { remaining: count } });
    expect(get(silence(start, foe.id, user.id), user.id).channel).toBeUndefined();
    expect(land(start).hits[0]).toMatchObject({ answered: "ice" });
    expect(get(land(start).result, foe.id).bleed).toBeUndefined();
    const deadline = advanceChannels({ ...start, turn: start.turn + 1 }, user.id);
    expect(get(deadline, foe.id).hp).toBeLessThan(foe.hp);
    let next = { ...start, phase: "enemy" as const } as typeof s;
    for (let i = 0; i < count; i++) {
      expect(get(next, foe.id).hp).toBe(foe.hp);
      next = advanceChannels(next, s.units[4 + i].id);
    }
    expect(get(next, foe.id).hp).toBeLessThan(foe.hp);
  }
});

test("bow follows a unit or fixes a square, intercepts allies and loses distant shots", () => {
  const { user, foe, ally, cast, land } = ranger();
  foe.column = 8;
  const fixed = cast(at(8)).result;
  const lock = cast(at(8), foe.id).result;
  expect(land(lock).hits[0].strikes).toEqual([54, 54]);
  get(fixed, foe.id).row = 4;
  expect(land(fixed).hits).toHaveLength(0);
  expect(land(lock).event.centre).toEqual(at(8, 4));
  get(lock, foe.id).row = 5;
  Object.assign(get(lock, ally.id), at(6));
  expect(land(lock).hits[0]).toMatchObject({ hit: { id: ally.id }, friendly: true });
  get(lock, user.id).column = 2;
  expect(land(lock)).toBeNull();
  expect(get(lock, user.id).cooldowns.charged_shot).toBe(1);
});

test("bow charge stops on the first rock and breaks only one stack", () => {
  const { s, user, foe, cast, land } = ranger();
  foe.column = 6;
  s.rubble = [{ ...at(5), stacks: 3, ownerId: user.id }];
  const shot = land(cast(at(6)).result);
  expect(shot.hits).toHaveLength(0);
  expect(shot.result.rubble![0].stacks).toBe(2);
});

test("Volley with bow ignores intervening units and hits allies and rubble", () => {
  const { s, user, foe, ally, volley } = ranger("fighter", 10);
  const x = 8;
  foe.column = x;
  Object.assign(ally, at(x, 4));
  s.rubble = [{ ...at(x,6), stacks: 2, ownerId: user.id }];
  const v = volley(at(x));
  expect(v.friendly).toBe(true);
  expect("event" in v && v.event.tiles).toHaveLength(5);
  expect(v.hits.map(h => h.damage)).toEqual([18,18]);
  expect(get(v.result, ally.id).bleed).toBeUndefined();
  expect(v.result.rubble![0].stacks).toBe(1);
  expect(get(v.result, user.id).cooldowns.volley).toBe(2);
});

test("bow is vulnerable while charging and rechecks disabilities at release", () => {
  const { s, user, foe, cast, land } = ranger();
  const start = cast(at(5), foe.id).result;
  const charging = get(start, user.id);
  const hit = (state: typeof s) => previewAttack({ ...state, phase: "enemy" }, foe.id, user.id)!.damage;
  expect(hit(start)).toBe(Math.ceil(hit(s) * 1.5));
  charging.blinded = true;
  charging.dazzled = 1;
  expect(land(start)).toBeNull();
  const ground = cast(at(6)).result;
  get(ground, user.id).dazzled = 1;
  expect(land(ground)).toBeNull();
  user.blinded = true;
  user.dazzled = 1;
  expect(cast(at(5))).toBeTruthy();
  expect(cast(at(5), foe.id)).toBeNull();
});

test("at the deadline Dazzled prevents a far bow shot before expiring", () => {
  const { user, foe, other, cast } = ranger();
  other.column = 6;
  other.row = 5;
  const start = cast(at(6)).result;
  get(start, user.id).dazzled = 1;
  const end = finishUnitTurn({ ...start, turn: start.turn + 1 }, user.id);
  expect(get(end, user.id).dazzled).toBeUndefined();
  expect(get(end, other.id).hp).toBe(other.hp);
  expect(get(end, foe.id).hp).toBe(foe.hp);
});

test("the Ranger's release square determines the shield answer", () => {
  const { user, foe, cast, land } = ranger();
  const shot = cast().result;
  for (const shield of ["fire", "ice", "lightning"] as const) {
    get(shot, foe.id).elementalShield = shield;
    for (const near of [false, true]) {
      get(shot, user.id).column = near ? 4 : 2;
      const hit = land(shot).hits[0];
      expect(hit.answered).toBe(shield === "ice" || near === (shield === "fire") ? shield : undefined);
      expect(hit.strikes).toEqual([54,54]);
    }
  }
});
