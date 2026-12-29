import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { FocusPicker, growthLabel, toggleFocus } from "../components/FocusPicker";
import { UnitSheet } from "../components/Prepare";
import { openingSide, statsAtLevel } from "../src/engine/core/battleState";
import { hitResult, secondHitStrength } from "../src/engine/core/combat";
import { exactStat, growingStats, growthStep, type Focus } from "../src/engine/core/focus";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries, rosterSchema } from "../src/translate/registries";
import { candidates, fieldLineup, focusForParty, preferencesFor } from "../src/translate/standaloneParty";

const { roster } = loadRegistries();
const entry = (id: string) => roster.units.find(u => u.id === id)!;
const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const scout = entry("unit_scout");

test("roster 1.10 accepts one or two distinct growing stats or no focus", () => {
  const accepts = (focus: unknown) => rosterSchema.safeParse({ ...roster, units: [{ ...scout, focus }] }).success;
  for (const focus of [undefined, ["hp"], ["defense", "magic"]]) expect(accepts(focus)).toBe(true);
  for (const focus of ["hp", [], ["attack","attack"], ["hp","magic","speed"], ["range"], ["move"], ["xp"]]) {
    expect(accepts(focus)).toBe(false);
  }
  expect(rosterSchema.safeParse({ ...roster, schema_version: "1.9" }).success).toBe(false);
  expect(() => statsAtLevel(scout, 10, undefined, [])).toThrow(RangeError);
});

test.each([
  ["unit_fighter", "unit_fighter_speed", "attack", "speed"],
  ["unit_guard", "unit_guard_hp", "defense", "hp"],
  ["unit_scout", "unit_scout_attack", "speed", "attack"],
  ["unit_class_mage", "unit_mage_speed", "magic", "speed"],
  ["unit_acolyte", "unit_acolyte_magic", "resistance", "magic"],
  ["unit_monk", "unit_monk_defense", "hp", "defense"],
] as const)("%s and %s share their class line at level one", (main, variant, first, second) => {
  expect(entry(main).focus).toEqual([first]);
  expect(entry(variant).focus).toEqual([second]);
  for (const unit of [entry(main), entry(variant)]) {
    for (const key of growingStats) {
      const { stats, exactSpeed } = statsAtLevel(unit, 1, undefined, [key]);
      const base = entry(main).stats;
      const move = ["unit_guard", "unit_class_mage", "unit_acolyte"].includes(main) ? 3 : main === "unit_scout" ? 5 : base.move;
      expect(stats).toEqual({ ...base, move });
      expect(exactSpeed).toBe(stats.speed);
    }
  }
});

test("steps accumulate in sixtieths and never compound", () => {
  for (const stat of growingStats) {
    const other = stat === "hp" ? "attack" : "hp";
    const steps = [growthStep(stat), growthStep(stat, [stat]), growthStep(stat, [other, stat])];
    expect(steps).toEqual([4, 6, 5]);
    expect(exactStat(50, steps.reduce((a, b) => a + b))).toBe(62.5);
    expect(statsAtLevel(scout, 4, undefined, ["hp", "magic"]).stats.hp).toBe(63);
  }
});

test.each([
  ["unit_fighter", "attack", 93.1], ["unit_class_mage", "magic", 93.1],
  ["unit_guard", "defense", 44.1], ["unit_acolyte", "resistance", 44.1],
  ["unit_scout", "speed", 44.1], ["unit_monk", "hp", 441],
] as const)("%s has exact %s of %s at level 40", (unit, stat, exact) => {
  const role = entry(unit);
  expect(exactStat(role.stats[stat], 39 * growthStep(stat, role.focus))).toBe(exact);
  expect(statsAtLevel(role, 40).stats[stat]).toBe(Math.round(exact));
});

test.each([[6,21.6], [16,57.6], [60,216], [50,180]])("unfocused growth from %i", (value, expected) => {
  expect(exactStat(value, 39 * growthStep("hp", ["speed"]))).toBe(expected);
});

test("the original Hero still uses class growth alone", () => {
  const hero = entry("unit_hero_swordsman");
  expect(hero.focus).toBeUndefined();
  expect([1, 20, 40].map(n => statsAtLevel(hero, n).stats)).toEqual([
    hero.stats,
    { hp: 68, attack: 18, magic: 5, defense: 9, resistance: 7, speed: 14, move: 4, range: 1 },
    { hp: 108, attack: 29, magic: 7, defense: 14, resistance: 11, speed: 22, move: 4, range: 1 },
  ]);
});

test("a split applies only to the player, stays fixed as level changes and preserves exact Speed", () => {
  const split = { unit_scout: ["attack", "speed"] as const };
  expect(statsAtLevel(scout, 10)).toMatchObject({ stats: { speed: 17 }, exactSpeed: 17.1 });
  for (const level of [1,5,10,20,30,40]) {
    const { units } = fieldLineup(base, 4, [scout.id], level, split);
    const enemy = units.find(u => u.id === "enemy_scout")!;
    const extra = level >= 22 ? 24 : level >= 13 ? 12 : 0;
    const speed = 9 * (60 + 6 * (level - 1) + extra) / 60;
    const unpromoted = statsAtLevel(scout, level);
    expect(enemy).toMatchObject({ stats: { ...unpromoted.stats, speed: Math.round(speed) }, exactSpeed: speed });
    expect(units[0].exactSpeed).toBe(9 * (60 + 5 * (level - 1)) / 60);
    if (level === 40) expect(units[0]).toMatchObject({ stats: { attack: 68, speed: 38 }, exactSpeed: 38.25 });
  }
  expect(split.unit_scout).toEqual(["attack", "speed"]);
});

test("opening uses displayed Speed, second hits use both unrounded values", () => {
  const [fighter] = fieldLineup(base, 4, ["unit_fighter"], 20).units;
  expect(fighter.stats.speed).toBe(14);
  expect(fighter.exactSpeed).toBe(13.6);
  expect(openingSide([fighter, { ...fighter, faction: "enemy", exactSpeed: 14.3 }])).toBe("ally");
  const [fast, target] = fieldLineup(base, 4, [scout.id], 40).units;
  expect(secondHitStrength(fast.exactSpeed, target.exactSpeed)).toBe(1);
  const hit = hitResult(fast, target, true);
  expect(hit.secondDamage).toBe(hit.damage);
  const [mid, slow] = fieldLineup(base, 4, [scout.id], 10).units;
  expect(secondHitStrength(mid.exactSpeed, slow.exactSpeed)).toBeCloseTo(17.1 / 9.6 - 1);
  expect(hitResult(mid, slow, true)).toMatchObject({ damage: 16, secondDamage: 13 });
});

test.each([
  ["unit_fighter", "unit_guard", 5, 6],
  ["unit_fighter", "unit_scout", 3, 6],
  ["unit_fighter", "unit_monk", 7, 6],
  ["unit_class_mage", "unit_acolyte", 4, 5],
] as const)("level 40 ordinary hits to defeat in %s vs %s", (a, b, forward, reverse) => {
  const [left, right] = fieldLineup(base, 4, [a,b], 40).units;
  expect(Math.ceil(right.hp / hitResult(left, right).damage)).toBe(forward);
  expect(Math.ceil(left.hp / hitResult(right, left).damage)).toBe(reverse);
  if (b === scout.id) expect(hitResult(right, left, true)).toMatchObject({ damage: 36, secondDamage: 36 });
});

afterEach(() => vi.unstubAllGlobals());

test("one browser preference remembers all twelve units and validates each independently", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => data.get(key), setItem: (key: string, value: string) => data.set(key, value),
  });
  const lineup = ["unit_guard"];
  const focus = { ...focusForParty(), unit_scout: ["magic", "hp"] as const };
  expect(Object.keys(focus)).toHaveLength(candidates.length);
  saveStandaloneLineup(id, lineup, 40, focus);
  expect(data.size).toBe(1);
  const saved = loadStandaloneLineup(id);
  expect(focusForParty(saved)).toEqual(focus);
  expect(preferencesFor(base, 4, saved)).toEqual({ chosen: lineup, level: 40 });
  const broken = { focus: { ...focus, unit_guard: ["hp", "hp"] } };
  expect(focusForParty(broken)).toEqual(focus);
  const legacy = { lineup, level: 10, allocations: { unit_scout: { attack: 5 } } };
  expect(focusForParty(legacy)).toEqual(focusForParty());
  expect(preferencesFor(base, 4, legacy)).toEqual({ chosen: lineup, level: 10 });
});

test("picker limits, Reset and growth labels agree with the sheet", () => {
  const preset: Focus = ["speed"];
  expect(toggleFocus(preset, "speed")).toBe(preset);
  const focus = toggleFocus(preset, "attack");
  expect(toggleFocus(focus, "hp")).toBe(focus);
  expect(toggleFocus(focus, "attack")).toEqual(preset);
  expect(growthLabel("speed", preset)).toBe("+10%");
  const editor = { focus, change: vi.fn() };
  const picker = renderToStaticMarkup(<FocusPicker {...editor} preset={preset} />);
  expect(picker.match(/disabled=""/g)).toHaveLength(4);
  expect(picker).toContain("Reset");
  const member = { id: scout.id, name: scout.name, unit: scout.id, detail: "" };
  const sheet = renderToStaticMarkup(<UnitSheet member={member} level={40} editor={editor} back={vi.fn()} />);
  expect(sheet).toContain("68<small>+8.3%");
  expect(sheet).toContain("38<small>+8.3%");
  expect(sheet).toContain("180<small>+6.7%");
  expect(sheet.match(/class="focused"/g)).toHaveLength(2);
  expect(renderToStaticMarkup(<UnitSheet member={member} back={vi.fn()} />)).not.toContain("focus-picker");
});
