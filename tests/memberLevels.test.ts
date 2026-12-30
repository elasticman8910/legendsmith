import { expect, test } from "vitest";
import { endPhase, openingSide, statsAtLevel, type BattleState } from "../src/engine/core/battleState";
import { growingStats, type Focus, type Stat } from "../src/engine/core/focus";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { openFormation, startBattle } from "../src/engine/core/formation";
import { battleSummarySchema, summarizeBattle } from "../src/translate/battleSummary";
import { encounterSchema } from "../src/translate/encounter";
import { prepareBattle } from "../src/translate/prepareBattle";
import {
  classes, fieldMembers, growthSchema, memberChoices, progressSchema, setGrowthFocus, starters, type FieldMember,
} from "../src/translate/storyField";
import { weaponsById } from "../src/translate/weapons";
import ridge from "./fixtures/ridge.json";

const fighter = classes.get("unit_fighter")!;
const first = { from: 1, focus: ["attack"] as Stat[] };
const second = { from: 6, focus: ["speed", "hp"] as Stat[] };

test.each(starters)("%s retains exact single-focus growth with and without equipment and tree grants", id => {
  const entry = classes.get(id)!;
  const alternate: Focus = ["speed", "hp"];
  for (const level of [1, 5, 10, 13, 22, 40]) {
    for (const focus of [entry.focus!, alternate]) {
      const history = [{ from: 1, focus }];
      expect(statsAtLevel(entry, level, undefined, history)).toStrictEqual(statsAtLevel(entry, level, undefined, focus));
      for (const weapon of entry.weapons!.map(key => weaponsById.get(key)!)) {
        const mods = { hp: 0.8, speed: 1.5, defense: 1.2 };
        const steps: Stat[] = level >= 22 ? ["speed", "hp"] : level >= 13 ? ["speed"] : [];
        expect(statsAtLevel(entry, level, mods, history, weapon, steps, alternate))
          .toStrictEqual(statsAtLevel(entry, level, mods, focus, weapon, steps, alternate));
      }
    }
  }
});

test("from 6 first affects level 7 and keeps the exact total until the final rounding", () => {
  const growth = [first, second];
  for (let level = 1; level <= 40; level++) {
    const result = statsAtLevel(fighter, level, undefined, growth);
    if (level <= 6) expect(result).toEqual(statsAtLevel(fighter, level, undefined, first.focus));
    const early = Math.min(5, level - 1);
    const late = level - 1 - early;
    for (const key of growingStats) {
      const total = early * (key === "attack" ? 6 : 4) + late * (key === "speed" || key === "hp" ? 5 : 4);
      const exact = fighter.stats[key] * (60 + total) / 60;
      expect(result.stats[key]).toBe(Math.round(exact));
      if (key === "speed") expect(result.exactSpeed).toBe(exact);
    }
  }
});

test("changing focus replaces that level and discards later choices only on a change", () => {
  const original = [first, second, { from: 11, focus: first.focus }];
  expect(setGrowthFocus(original, 6, ["hp", "speed"])).toBe(original);
  expect(setGrowthFocus(original, 8, second.focus)).toBe(original);
  expect(setGrowthFocus(original, 6, ["magic"])).toEqual([first, { from: 6, focus: ["magic"] }]);
  expect(setGrowthFocus(original, 8, ["defense"])).toEqual([first, second, { from: 8, focus: ["defense"] }]);
  expect(setGrowthFocus(original, 1, ["hp"])).toEqual([{ from: 1, focus: ["hp"] }]);
  expect(original).toHaveLength(3);
  expect(() => setGrowthFocus(original, 41, ["magic"])).toThrow();
});

test("progress is strict, ordered and bounded at the member's current level", () => {
  const full = Array.from({ length: 40 }, (_, i) => ({ from: i + 1, focus: ["attack"] }));
  expect(progressSchema.parse({ level: 40, growth: full }).growth).toHaveLength(40);
  for (const growth of [[], [second], [first, first], [first, second, first], [...full, second],
    [{ ...first, points: 1 }], [first, { ...second, from: 6.5 }], [first, { ...second, from: 41 }],
    ...[[], ["move"], ["hp", "hp"], ["attack", "speed", "hp"]].map(focus => [{ from: 1, focus }])]) {
    expect(growthSchema.safeParse(growth).success).toBe(false);
  }
  for (const level of [0, 1.5, 41]) expect(progressSchema.safeParse({ level, growth: [first] }).success).toBe(false);
  expect(progressSchema.safeParse({ level: 5, growth: [first, second] }).success).toBe(false);
  expect(progressSchema.safeParse({ level: 6, growth: [first, second], xp: 0 }).success).toBe(false);
});

const encounter = encounterSchema.parse(ridge.scenes[0].next.encounter);
const battle = prepareBattle(encounter, "story", 4, 5)!;
const base = battle.initialState!;
const scoutGrowth = growthSchema.parse([{ from: 1, focus: ["speed", "hp"] }, { from: 6, focus: ["speed"] }]);
const members: FieldMember[] = [
  { id: "hero", unit: "unit_fighter", progress: { level: 3, growth: [first] }, setup: { focus: ["speed"] } },
  { id: "guard", unit: "unit_guard", progress: { level: 9, growth: [first, second] } },
  { id: "scout", unit: "unit_scout", progress: { level: 14, growth: scoutGrowth },
    setup: { promotion: "unit_scout:beastmaster", beast: "wolf", steps: { 13: "hp", 22: "speed" } } },
  { id: "other", unit: "unit_fighter", setup: { focus: ["magic"] } },
];
const field = (mode: "easy" | "standard") => fieldMembers(base, {
  members, mode, guests: ["guide"], stash: [{ id: "bandage", count: 1 }],
});
const get = (state: BattleState, id: string) => state.units.find(u => u.id === id)!;

test("each party member trains independently while the fight, guest and even opponents stay at 5", () => {
  const state = field("standard");
  expect(state.fixedLevel).toBe(5);
  expect(state.firstMover).toBe(openingSide(state.units));
  expect(state.phase).toBe(state.firstMover);
  expect(get(state, "hero")).toMatchObject({ level: 3, ...statsAtLevel(fighter, 3, undefined, first.focus), slots: ["bandage", null] });
  expect(get(state, "guard")).toMatchObject({ level: 9, ...statsAtLevel(classes.get("unit_guard")!, 9, undefined, [first, second]) });
  expect(get(state, "other")).toMatchObject({ level: 5, ...statsAtLevel(fighter, 5, undefined, ["magic"]) });
  expect(get(state, "guide")).toMatchObject({ level: 5, guest: true });
  const enemies = state.units.filter(u => u.faction === "enemy");
  expect(enemies.map(u => u.level)).toEqual([5, 5, 5, 5]);
  expect(enemies).toEqual(base.units.filter(u => u.faction === "enemy"));
  expect(get(state, "scout_beast")).toMatchObject({ level: 14, companion: { ownerId: "scout" } });
  const expected = statsAtLevel(classes.get("unit_scout")!, 14, undefined, scoutGrowth, undefined, ["hp"], ["speed", "hp"]);
  expect(get(state, "scout")).toMatchObject({ level: 14, promotedLetters: "BS", ...expected });
});

test("promotion is explicit, uses completed growth and retains the player's choice when unavailable", () => {
  const progress = { level: 12, growth: [first, { from: 12, focus: ["speed" as const] }] };
  const member = { id: "hero", unit: "unit_fighter", progress };
  const setup = { promotion: "unit_fighter", weapon: "axe", focus: ["speed" as const] };
  const original = structuredClone(progress);
  expect(memberChoices(member, 5).promotion).toBeUndefined();
  expect(memberChoices({ ...member, setup: { promotion: null } }, 5).promotion).toBeUndefined();
  const qualified = memberChoices({ ...member, setup }, 5);
  expect(qualified.promotion?.name).toBe("Slayer");
  expect(qualified.focus).toEqual(["speed"]);
  expect(progress).toEqual(original);
  const late = { level: 12, growth: growthSchema.parse([{ from: 1, focus: ["speed"] }, { from: 12, focus: ["attack"] }]) };
  const unavailable = { ...member, progress: late, setup: { ...setup, focus: first.focus } };
  expect(memberChoices(unavailable, 40)).toMatchObject({ promotion: undefined, weapon: "sword" });
  expect(unavailable.setup.promotion).toBe("unit_fighter");
  expect(memberChoices({ id: "other", unit: "unit_fighter" }, 12).promotion?.name).toBe("Slayer");
});

test.each([12, 13, 21, 22])("tree grants and mount follow member level %i", level => {
  const scout = { ...members[2], progress: { level, growth: scoutGrowth }, setup: { ...members[2].setup, beast: "horse" } };
  const state = fieldMembers(base, { members: [scout], guests: ["guide"], stash: [] });
  const steps: Stat[] = level < 13 ? [] : level < 22 ? ["hp"] : ["hp", "speed"];
  const result = statsAtLevel(classes.get("unit_scout")!, level, undefined, scoutGrowth, undefined, steps, ["speed", "hp"]);
  expect(get(state, "scout").maxHp).toBe(result.stats.hp);
  expect(get(state, "scout").exactSpeed).toBe(result.exactSpeed);
  expect(get(state, "scout_horse").level).toBe(level);
});

test.each(["easy", "standard"] as const)("mixed-level formation plays to a valid %s summary", mode => {
  const initial = field(mode);
  let state = startBattle(initial, openFormation(initial, battle.deployment), battle.deployment)!;
  expect(state.rules.defeat_rule).toBe(mode === "easy" ? "easy" : "downed");
  state = { ...state, enemySeed: 22 };
  for (let i = 0; i < 100 && !state.outcome; i++) {
    const next = nextEnemyAction(state);
    state = next === state ? endPhase(state) : next;
  }
  expect(state.outcome).toBeTruthy();
  const result = summarizeBattle(state);
  if (!result.ok) throw Error(result.error);
  const summary = battleSummarySchema.parse(result.summary);
  expect(summary.outcome).toBe(state.outcome);
  expect(summary.items_left).toEqual([{ id: "bandage", count: 1 }]);
  expect(Object.keys(summary.unit_fates)).toEqual(expect.arrayContaining(["hero", "guard", "scout", "other", "guide"]));
}, 30000);
