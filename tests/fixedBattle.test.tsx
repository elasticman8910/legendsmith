import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import BattlePicker from "../app/battle/page";
import { generateStaticParams } from "../app/battle/[id]/page";
import input from "../data/battles/slay_the_brute.json";
import { battleIndexSchema, loadBattle, loadBattleIndex } from "../src/translate/battleIndex";
import { validateBattleConfig } from "../src/translate/battleConfig";
import { scaledBattle } from "../src/translate/fixedBattle";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup, preferencesFor } from "../src/translate/standaloneParty";
import { storySchema } from "../src/story/schema";
import { endPhase, selectUnit } from "../src/engine/core/battleState";
import { attackTargets, attackUnit } from "../src/engine/core/combat";
import { resolveBattle } from "../src/engine/core/resolution";
import { nextEnemyAction } from "../src/engine/core/enemy";

const id = "slay-the-brute";
const prepare = () => prepareBattle(id)!.initialState!;

test.each(["the-rearguard", "the-burning-ford", "the-night-riders"])("%s stays loadable outside the picker", battle => {
  expect(renderToStaticMarkup(<BattlePicker />)).not.toContain("/battle/" + battle);
  expect(generateStaticParams()).not.toContainEqual({ id: battle });
  expect(loadBattle(battle)?.result.ok).toBe(true);
  const location = { chapter: "I", place: "Road", lines: [{ speaker: null, text: "A battle." }] };
  for (let minor = 0; minor <= 6; minor++) {
    const modern = minor === 6;
    const story = {
      schema_version: "1." + minor, start: "start", title: "Test", description: "Test", id: "test",
      characters: [{ id: "lead", name: "Lead" }],
      party: modern ? [{ character: "lead", unit: "unit_fighter", protagonist: true }] : undefined,
      scenes: [
        { ...location, id: "start", next: { type: "battle", battle, victory: "end", defeat: "end",
          chapter: modern ? 1 : undefined } },
        { ...location, id: "end", next: { type: "end", ending: "Done" } },
      ],
    };
    if (!minor) expect(() => storySchema.parse(story)).toThrow(/require story version 1.1/);
    else expect(storySchema.parse(story)).toBeDefined();
  }
});

test("the fixed battle has a complete index entry and can start in a story", () => {
  expect(prepareBattle(id, "story")).toMatchObject({
    initialState: { fixedLevel:10, stash:[] }, messages: [],
  });
  const entry = loadBattleIndex().find(e => e.id === id)!;
  for (const key of ["level", "tuned", "party", "stash", "item_slots", "enemy_ai", "second_hit"]) {
    expect(battleIndexSchema.safeParse([{ ...entry, [key]: undefined }]).success).toBe(false);
  }
  expect(battleIndexSchema.safeParse([{ ...entry, defeat_rule: "downed" }]).success).toBe(false);
  expect(validateBattleConfig(input)).toMatchObject({ ok: true, config: input });
});

test.each([
  [{ level_offset: 0.5 }, "level_offset"], [{ joins_at: 0 }, "joins_at"], [{ joins_at: 9 }, "joins_at"],
  [{ promotion: "unit_monk:unknown" }, "promotion"], [{ promotion: "unit_fighter:ranger" }, "promotion"],
  [{ level: 9 }, "level"], [{ name: undefined }, "name"], [{ weapon: "bow" }, "weapon"], [{ stat_mods: {} }, "stat_mods"],
  [{ roster_ref: "unit_hero_swordsman" }, "class unit"], [{ disposition: "calm" }, "disposition"],
  [{ behavior: "rush" }, "behavior"], [{ other: true }, "other"], [{ beast: "wolf" }, "beast"],
  [{ steps: { 13: "magic" } }, "steps"],
] as const)("rejects invalid fixed enemy %j", (change, message) => {
  const units = input.units.map(u => u.id === "brute" ? { ...u, ...change } : u);
  const result = validateBattleConfig({ ...input, units });
  if (result.ok) throw Error("Unexpectedly accepted " + message);
  expect(result.errors.join(" ").toLowerCase()).toContain(message);
});

test("enemy levels and gear mirror player training and ignore saved opponent and level overrides", () => {
  const base = prepare();
  const lab = prepareBattle("the-proving-ground")!.initialState!;
  const party = defaultTicks(base);
  expect(preferencesFor(base, 4, { lineup: party, level: 40 })).toEqual({ chosen: party, level: 10 });
  const enemies = base.units.filter(u => u.faction === "enemy");
  const team = fieldLineup(base, 4, party, 40, {}, party);
  expect(team.units.filter(u => u.faction === "enemy")).toEqual(enemies);
  expect(team.units.slice(0,4).every(u => u.level === 10)).toBe(true);
  for (const unit of enemies) {
    const ids = [unit.rosterRef];
    const player = fieldLineup(lab, 4, ids, unit.level, {}, ids).units[0];
    expect(unit).toMatchObject({ stats: player.stats, weapon: player.weapon, skills: player.skills,
      exactSpeed: player.exactSpeed, promotedLetters: player.promotedLetters });
  }
});

test("each fixed slot can choose its own class, weapon, stat steps and beast", () => {
  const units = input.units.map(u => {
    if (u.id === "bandit_1") return { ...u, level_offset: 20, promotion: "unit_fighter:ranger",
      weapon: "bow", steps: { 13: "speed", 22: "speed" } };
    if (u.id === "brute") return { ...u, promotion: "unit_monk:beastmaster", beast: "hawk" };
    return u;
  });
  const parsed = validateBattleConfig({ ...input, units });
  if (!parsed.ok || parsed.config.schema_version !== "1.4") throw Error("Invalid fixed battle");
  const { config } = parsed;
  const team = scaledBattle({ config, stash: prepare().stash! }, 10, 4)!.units;
  const key = "unit_fighter:ranger";
  const ranger = fieldLineup(prepareBattle("the-proving-ground")!.initialState!, 4, ["unit_fighter"], 30,
    { unit_fighter: ["attack", "speed"] }, [key], { unit_fighter: "bow" }, undefined, undefined,
    { [key]: { 13: "speed", 22: "speed" } }).units[0];
  expect(team.find(u => u.id === "bandit_1")).toMatchObject({
    stats: ranger.stats, skills: ranger.skills, weapon: { id: "bow" }, promotedLetters: "RA",
  });
  expect(team.find(u => u.id === "bandit_2")).toMatchObject({ level: 10, promotedLetters: "SL" });
  expect(team.find(u => u.companion)?.companion).toMatchObject({ ownerId: "brute", kind: "hawk" });
});

test("duplicate slots have independent names, positions, cooldowns and HP", () => {
  const [a,b] = prepare().units.filter(u => u.faction === "enemy" && u.rosterRef === "unit_fighter");
  a.hp--;
  a.cooldowns.sunder = 2;
  expect(a.column).not.toBe(b.column);
  expect(a.name).toBe("Tovran");
  expect(b).toMatchObject({ name: "Galven", cooldowns: {}, hp: b.maxHp });
});

test("downing the Brute wins immediately with all bandits still standing", () => {
  const s = prepare();
  const brute = s.units.find(u => u.id === "brute")!;
  brute.hp = 1;
  Object.assign(s.units[0], { column: brute.column, row: 1 });
  const result = attackUnit(selectUnit(s, "fighter"), "brute");
  expect(result.outcome).toBe("victory");
  expect(result.units.filter(u => u.id.startsWith("bandit") && u.hp && !u.fled)).toHaveLength(4);
});

test("a fled bandit cannot be targeted, act or keep a side in battle", () => {
  const s = prepare();
  s.exit_triggers = [{ condition: "hp_below_pct", action: "flee_battle", threshold: 0.25, target_id: "bandit_1" }];
  const bandit = s.units.find(u => u.id === "bandit_1")!;
  Object.assign(s.units[0], { column: bandit.column, row: 1 });
  expect(attackTargets(s, "fighter")).toContain(bandit);
  bandit.hp = 1;
  const result = resolveBattle(s);
  expect(attackTargets(result, "fighter")).toEqual([]);
  const enemy = endPhase(result);
  for (const u of enemy.units) if (u.id !== bandit.id) u.hasActed = true;
  expect(nextEnemyAction(enemy)).toBe(enemy);
  enemy.objectives = { win: [{ type: "defeat_all" }], lose: [] };
  for (const u of enemy.units) if (u.faction === "enemy" && !u.fled) u.defeated = true;
  expect(resolveBattle(enemy).outcome).toBe("victory");
});

test("party defeat requires all four allies down", () => {
  const state = prepare();
  for (const [index, u] of state.units.slice(0,4).entries()) {
    u.hp = 0;
    u.downed = true;
    expect(resolveBattle(state).outcome).toBe(index === 3 ? "defeat" : null);
  }
});
