import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import BattlePage from "../app/battle/[id]/page";
import FormationScreen from "../components/FormationScreen";
import StandalonePrepare from "../components/StandalonePrepare";
import party from "../data/test_party.json";
import { openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { classLabel } from "../src/engine/scene/token";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { battleIndexSchema, loadBattleIndex } from "../src/translate/battleIndex";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries, rosterSchema } from "../src/translate/registries";
import {
  candidates, defaultTicks, fieldLineup, lineupFor, testPartySchema, togglePick,
} from "../src/translate/standaloneParty";

const id = "the-proving-ground";
const battle = prepareBattle(id)!;
const base = battle.initialState!;
const defaults = ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage"];
const { roster } = loadRegistries();
afterEach(() => vi.unstubAllGlobals());

test.each([
  ["unit_fighter_speed", "Speed Fighter", "FIs", "speed", 60, 19, 16, 6, 6, 6, 4, 1],
  ["unit_guard_hp", "HP Guard", "GUh", "hp", 60, 16, 16, 9, 6, 6, 4, 1],
  ["unit_scout_attack", "Attack Scout", "SCa", "attack", 50, 16, 16, 6, 6, 9, 4, 1],
  ["unit_mage_speed", "Speed Mage", "MAs", "speed", 50, 16, 19, 6, 6, 6, 4, 2],
  ["unit_acolyte_magic", "Magic Acolyte", "ACm", "magic", 50, 16, 16, 6, 9, 6, 4, 2],
  ["unit_monk_defense", "Defense Monk", "MOd", "defense", 90, 16, 16, 6, 6, 6, 3, 1],
] as const)("roster and board label for %s", (id, name, code, focus, hp, attack, magic, defense, resistance, speed, move, range) => {
  expect(roster.units.find(u => u.id === id)).toEqual({
    id, name, focus: [focus], role: range === 2 ? "caster" : "melee", attack_type: range === 2 ? "magic" : "physical",
    ...(id === "unit_guard_hp" && { equipment: ["shield"] }),
    weapons: [{ unit_fighter_speed: "sword", unit_guard_hp: "sword", unit_scout_attack: "daggers",
      unit_mage_speed: "staff", unit_acolyte_magic: "staff", unit_monk_defense: "fists" }[id], ...(["unit_fighter_speed","unit_scout_attack"].includes(id) ? ["bow"] : [])],
    skills: {
      unit_fighter_speed: ["sweep", "volley"], unit_guard_hp: ["guard_bash", "raise_shield"], unit_scout_attack: ["stealth"],
      unit_mage_speed: ["flame_cross"], unit_acolyte_magic: ["mend"], unit_monk_defense: ["recovery"],
    }[id],
    stats: { hp, attack, magic, defense, resistance, speed, move, range },
  });
  expect(classLabel(id, name)).toBe(code);
  expect(classLabel(id, name + " 2")).toBe(code + "2");
});

test("party 1.0 requires twelve different members of roster 1.9 in file order", () => {
  expect(rosterSchema.safeParse({ ...roster, schema_version: "1.4" }).success).toBe(false);
  expect(candidates).toEqual(["unit_fighter", "unit_fighter_speed", "unit_guard", "unit_guard_hp",
    "unit_scout", "unit_scout_attack", "unit_class_mage", "unit_mage_speed",
    "unit_acolyte", "unit_acolyte_magic", "unit_monk", "unit_monk_defense"]);
  const rest = candidates.slice(1);
  for (const units of [rest, ["missing", ...rest], [rest[0], ...rest]]) {
    expect(testPartySchema.safeParse({ ...party, units }).success).toBe(false);
  }
});

test("the index accepts only a whole max from 1 through 12", () => {
  const entry = loadBattleIndex().find(b => b.id === id)!;
  const valid = (party: unknown) => battleIndexSchema.safeParse([{ ...entry, party }]).success;
  for (const max of [1, 12]) expect(valid({ max })).toBe(true);
  for (const value of [{}, { max: 4, other: 1 }, { max: 0 }, { max: 13 }, { max: 1.5 }, { max: "4" }]) {
    expect(valid(value)).toBe(false);
  }
});

test("visible party battles open Prepare and the default four recreate the starting state", async () => {
  for (const entry of loadBattleIndex()) {
    const page = await BattlePage({ params: Promise.resolve({ id: entry.id }) });
    if (entry.retired) expect(renderToStaticMarkup(page)).toContain("Battle not found");
    else expect(page.type).toBe(entry.party ? StandalonePrepare : FormationScreen);
  }
  expect(prepareBattle(id, "story")?.party).toBeUndefined();
  expect(battle.party).toEqual({ max: 4 });
  expect(defaultTicks(base)).toEqual(defaults);
  expect(fieldLineup(base, 4, defaults)).toEqual(base);
});

test("one to four picks, no required members and party order regardless of tap order", () => {
  const solo = ["unit_monk"];
  expect(togglePick(solo, "unit_monk", 4)).toBe(solo);
  expect(togglePick(defaults, "unit_monk", 4)).toBe(defaults);
  expect(togglePick(solo, "unit_guard_hp", 4)).toEqual(["unit_guard_hp", "unit_monk"]);
  expect(togglePick(defaults, "unit_fighter", 4)).toEqual(defaults.slice(1));
});

test("formation replaces allies, keeps enemy prefixes and opening speed, and retry keeps the lineup", () => {
  const original = structuredClone(base);
  const slow = fieldLineup(base, 4, ["unit_guard_hp", "unit_monk"]);
  expect(slow.units.slice(0, 2).map(u => u.name)).toEqual(["HP Guard", "Monk"]);
  expect(slow.units.slice(2)).toEqual(base.units.slice(4).map((u, i) => ({
    ...u, name: ["Enemy Fighter", "Enemy Guard", "Enemy Scout", "Enemy Mage", "Enemy Monk"][i],
  })));
  expect(slow).toEqual({ ...base, units: slow.units, firstMover: "enemy", phase: "enemy" });
  const started = startBattle(slow, openFormation(slow))!;
  expect(retryBattle(started).formation?.board).toEqual(slow);
  const fast = fieldLineup(base, 4, ["unit_mage_speed", "unit_scout_attack"]);
  expect([fast.firstMover, fast.phase]).toEqual(["ally", "ally"]);
  expect(base).toEqual(original);
});

test("a hidden deployment retains the selected lineup when the enemies are revealed", () => {
  const deployment = { ambush: true };
  const hidden = openFormation(base, deployment).board;
  const lineup = ["unit_guard_hp"];
  const placing = openFormation(fieldLineup(hidden, 4, lineup), deployment);
  expect(placing.board.units.map(unit => unit.name)).toEqual(["HP Guard"]);
  const revealed = fieldLineup(base, 4, lineup);
  expect(startBattle(revealed, placing, deployment)).toEqual(revealed);
});

test("saved choices are separate per battle and never read during server rendering", () => {
  const data = new Map<string, string>();
  const getItem = vi.fn((key: string) => data.get(key));
  vi.stubGlobal("local" + "Storage", { getItem, setItem: (k: string, v: string) => data.set(k, v) });
  saveStandaloneLineup(id, ["unit_monk"]);
  const html = renderToStaticMarkup(<StandalonePrepare id={id} screen={battle} max={4} />);
  expect(html).toContain("4 chosen · up to 4");
  expect(html).not.toContain("Facing:");
  expect(html).toContain("5 chosen · up to 5");
  expect(html).toContain("Change enemy");
  expect(html).toContain("Change party");
  for (const name of ["Fighter", "Guard", "Scout", "Mage", "Monk"]) expect(html).toContain(name);
  expect(html).not.toContain(">GUh<");
  expect(getItem).not.toHaveBeenCalled();
  expect(lineupFor(base, 4, loadStandaloneLineup(id))).toEqual(["unit_monk"]);
  expect(loadStandaloneLineup("other")).toBeNull();
});

test("missing, corrupt, unavailable or invalid preferences restore the original allies", () => {
  for (const saved of [null, [], "bad", ["unknown"], ["unit_mage"], [...defaults, "unit_monk"], ["unit_monk", "unit_monk"]]) {
    expect(lineupFor(base, 4, saved)).toEqual(defaults);
  }
  vi.stubGlobal("local" + "Storage", { getItem: () => "{" });
  expect(loadStandaloneLineup(id)).toBeNull();
  vi.stubGlobal("local" + "Storage", undefined);
  expect(() => saveStandaloneLineup(id, defaults)).not.toThrow();
  expect(loadStandaloneLineup(id)).toBeNull();
});
