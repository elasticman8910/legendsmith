import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { PrepareView, UnitSheet } from "../components/Prepare";
import { statsAtLevel } from "../src/engine/core/battleState";
import {
  adjustPoint, changeTrainingLevel, presetAllocation, trainingStats, unspent,
} from "../src/engine/core/training";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries } from "../src/translate/registries";
import {
  allocationsFor, candidates, changePartyLevel, defaultTicks, fieldLineup, preferencesFor,
} from "../src/translate/standaloneParty";

const id = "the-proving-ground";
const screen = prepareBattle(id)!;
const base = screen.initialState!;
const { roster } = loadRegistries();
const entry = (id: string) => roster.units.find(u => u.id === id)!;
const split = { ...presetAllocation("speed", 40), attack: 5, speed: 6 };

test("the picker presets reproduce the original twelve units at every level", () => {
  expect(fieldLineup(base, 4, defaultTicks(base), 1, allocationsFor(1))).toEqual(base);
  for (let level = 1; level <= 40; level++) {
    const party = fieldLineup(base, 12, candidates, level, allocationsFor(level)).units.slice(0, 12);
    expect(party.map(u => u.rosterRef)).toEqual(candidates);
    for (const unit of party) {
      const role = entry(unit.rosterRef);
      const stats = { ...role.stats };
      for (const stat of trainingStats) {
        const points = role.training === stat ? 3 + Math.floor(level / 5) : 0;
        const exact = stats[stat] * (level + 14) / 15 + (stat === "hp" ? points * role.body_hp! / 6 : points);
        if (stat === "speed") expect(unit.exactSpeed).toBe(exact);
        stats[stat] = Math.round(exact);
      }
      expect(unit.stats).toEqual(stats);
      expect(unit.hp).toBe(stats.hp);
    }
  }
});

test("a split changes only the allied Scout, including its exact Speed", () => {
  const lineup = defaultTicks(base);
  const state = fieldLineup(base, 4, lineup, 40, { unit_scout: split });
  const scout = state.units.find(u => u.id === "scout")!;
  expect(scout.stats).toMatchObject({ attack: 63, speed: 38 });
  expect(scout.exactSpeed).toBeCloseTo(38.4);
  const enemies = (units: typeof state.units) => units.filter(u => u.faction === "enemy");
  expect(enemies(state.units)).toEqual(enemies(fieldLineup(base, 4, lineup, 40).units));
});

test("points can remain unspent even at level 1 and opening order uses the new stats", () => {
  const empty = { ...presetAllocation("speed", 1), speed: 0 };
  const state = fieldLineup(base, 4, defaultTicks(base), 1, { unit_scout: empty });
  expect(state.units.find(u => u.id === "scout")!.stats.speed).toBe(9);
  expect(base.firstMover).toBe("ally");
  expect(state.firstMover).toBe("enemy");
});

test("HP points use the full body fraction before rounding and applying modifiers", () => {
  const points = presetAllocation("hp", 5);
  expect(statsAtLevel(entry("unit_scout"), 5, undefined, points).stats.hp).toBe(97);
  expect(statsAtLevel(entry("unit_scout"), 5, { hp: 1.5 }, points).stats.hp).toBe(146);
  expect(statsAtLevel(entry("unit_fighter"), 5, undefined, points).stats.hp).toBe(116);
});

test("minus and plus respect zero and budget, and Reset restores this level's preset", () => {
  const original = presetAllocation("speed", 40);
  expect(adjustPoint(original, 40, "hp", -1)).toBe(original);
  expect(adjustPoint(original, 40, "attack", 1)).toBe(original);
  const spare = adjustPoint(original, 40, "speed", -1);
  expect(unspent(spare, 40)).toBe(1);
  const changed = adjustPoint(spare, 40, "defense", 1);
  expect(changed).toMatchObject({ speed: 10, defense: 1 });
  expect(unspent(changed, 40)).toBe(0);
  const reset = presetAllocation(entry("unit_scout").training!, 40);
  expect(reset).toEqual(original);
  expect(reset).toMatchObject({ speed: 11, defense: 0 });
  expect(() => statsAtLevel(entry("unit_scout"), 40, undefined, { ...changed, hp: 1 })).toThrow();
});

test("presets rescale, custom points persist and a lower budget removes the largest first", () => {
  const training = allocationsFor(20);
  training.unit_scout = { ...split, attack: 2, speed: 5 };
  const raised = changePartyLevel(training, 20, 40);
  expect(raised.unit_guard).toEqual(presetAllocation("defense", 40));
  expect(raised.unit_scout).toEqual(training.unit_scout);
  expect(unspent(raised.unit_scout, 40)).toBe(4);
  expect(changePartyLevel(raised, 40, 20)).toEqual(training);
  expect(changeTrainingLevel(split, "speed", 40, 20)).toMatchObject({ attack: 3, speed: 4 });
  expect(split).toMatchObject({ attack: 5, speed: 6 });
  const tied = { hp: 1, attack: 1, magic: 1, defense: 1, resistance: 1, speed: 1 };
  expect(changeTrainingLevel(tied, "speed", 40, 1)).toEqual({ ...tied, hp: 0, attack: 0, magic: 0 });
});

afterEach(() => vi.unstubAllGlobals());

test("one preference remembers the full party, including unchosen members, with level and lineup", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => data.get(key),
    setItem: (key: string, value: string) => data.set(key, value),
  });
  const training = { ...allocationsFor(40), unit_scout: split };
  saveStandaloneLineup(id, ["unit_guard"], 40, training);
  expect(data.size).toBe(1);
  const saved = loadStandaloneLineup(id);
  expect(preferencesFor(base, 4, saved)).toEqual({ chosen: ["unit_guard"], level: 40 });
  expect(allocationsFor(40, saved)).toEqual(training);
  saveStandaloneLineup(id, ["unit_guard"], 40);
  expect(allocationsFor(40, loadStandaloneLineup(id))).toEqual(allocationsFor(40));
  expect(allocationsFor(1, ["unit_guard"])).toEqual(allocationsFor(1));
});

test("only the invalid allocation resets, using the stored level's budget", () => {
  const valid = { ...split, attack: 1, speed: 4 };
  for (const invalid of [split, { ...valid, hp: -1 }, { ...valid, hp: 0.5 }, { ...valid, move: 0 }, {}, null]) {
    const saved = { lineup: ["unit_guard"], level: 20, allocations: { unit_scout: valid, unit_guard: invalid } };
    const { chosen, level } = preferencesFor(base, 4, saved);
    expect(chosen).toEqual(saved.lineup);
    expect(allocationsFor(level, saved)).toEqual({ ...allocationsFor(20), unit_scout: valid });
  }
});

const member = { id: "unit_scout", unit: "unit_scout", name: "Scout", detail: "Move 5 · Range 1" };
const noop = () => {};
test("the sheet shows trained points, worth, stat values, button limits and Reset", () => {
  const sheet = renderToStaticMarkup(<UnitSheet member={member} level={40} back={noop}
    editor={{ points: split, change: noop }} />);
  const text = sheet.replace(/<[^>]+>/g, "");
  for (const value of ["11 points at level 40", "+8.3 each", "Attack63+5 trained", "Speed38+6 trained",
    "0 left to place", "Reset"]) expect(text).toContain(value);
  expect(sheet).toContain('aria-label="Take a point from HP" disabled=""');
  expect(sheet.match(/aria-label="Add a point to \w+" disabled/g)).toHaveLength(6);
  const fighter = renderToStaticMarkup(<UnitSheet member={{ ...member, unit: "unit_fighter" }}
    level={40} editor={{ points: { ...split, attack: 2 }, change: noop }} back={noop} />);
  expect(fighter).toContain("+10 each");
  expect(fighter).toContain("3 left to place");
  expect(fighter).not.toContain('aria-label="Add a point to Attack" disabled');
});

test("Prepare shows unspent points only when there are some", () => {
  const row = (attack: number) => renderToStaticMarkup(<PrepareView screen={screen} rows={[member]}
    bag={[]} chosen={[member.id]} max={4} toggle={noop} start={noop}
    levelChoice={{ level: 40, allocations: { unit_scout: { ...split, attack } }, setLevel: noop, train: noop }} />);
  expect(row(2)).toContain(" · 3 points unspent");
  expect(row(5)).not.toContain("points unspent");
});
