import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { UnitSheet } from "../components/Prepare";
import { openingSide, statsAtLevel, trainingPoints } from "../src/engine/core/battleState";
import { hitResult, secondHitStrength } from "../src/engine/core/combat";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries, rosterSchema } from "../src/translate/registries";
import { candidates, fieldLineup } from "../src/translate/standaloneParty";

const { roster } = loadRegistries();
const entry = (id: string) => roster.units.find(unit => unit.id === id)!;
const base = prepareBattle("the-proving-ground")!.initialState!;
const partyAt = (level: number) => fieldLineup(base, 12, candidates, level).units.slice(0, 12);

test.each([[1, 3], [4, 3], [5, 4], [9, 4], [10, 5], [20, 7], [39, 10], [40, 11]])(
  "level %i has %i training points", (level, points) => expect(trainingPoints(level)).toBe(points),
);

test("training and whole body HP must be present together and Move and Range cannot be trained", () => {
  const accepts = (fields: object) => rosterSchema.safeParse({
    ...roster, units: [{ ...entry("unit_knight"), ...fields }],
  }).success;
  expect(accepts({})).toBe(true);
  expect(accepts({ training: "hp", body_hp: 50 })).toBe(true);
  expect(accepts({ training: "speed" })).toBe(false);
  expect(accepts({ body_hp: 60 })).toBe(false);
  for (const value of [-1, 50.5, "50"]) expect(accepts({ training: "hp", body_hp: value })).toBe(false);
  for (const training of ["move", "range", "xp"]) expect(accepts({ training, body_hp: 60 })).toBe(false);
  expect(rosterSchema.safeParse({ ...roster, schema_version: "1.8" }).success).toBe(false);
});

test("all twelve presets reproduce every level 1 stat from roster 1.8", () => {
  const party = partyAt(1);
  expect(party.map(u => u.rosterRef)).toEqual(candidates);
  expect(party.map(({ stats: s }) => [s.hp, s.attack, s.magic, s.defense, s.resistance, s.speed, s.move, s.range]))
    .toEqual([
      [60, 22, 16, 6, 6, 6, 4, 1], [60, 19, 16, 6, 6, 9, 4, 1],
      [60, 16, 16, 12, 6, 6, 3, 1], [90, 16, 16, 9, 6, 6, 3, 1],
      [50, 16, 16, 6, 6, 12, 5, 1], [50, 19, 16, 6, 6, 9, 5, 1],
      [50, 16, 22, 6, 6, 6, 3, 3], [50, 16, 19, 6, 6, 9, 3, 3],
      [50, 16, 16, 6, 12, 6, 3, 3], [50, 16, 19, 6, 9, 6, 3, 3],
      [120, 16, 16, 6, 6, 6, 3, 1], [90, 16, 16, 9, 6, 6, 3, 1],
    ]);
  for (const unit of party) {
    expect(unit.hp).toBe(unit.stats.hp);
    expect(unit.exactSpeed).toBe(unit.stats.speed);
  }
});

test.each([
  ["unit_fighter", "attack", 50, 79], ["unit_guard", "defense", 27, 43],
  ["unit_monk", "hp", 274, 434], ["unit_guard_hp", "hp", 206, 326],
  ["unit_guard_hp", "defense", 20, 32], ["unit_acolyte_magic", "magic", 43, 69],
  ["unit_acolyte_magic", "resistance", 20, 32], ["unit_fighter_speed", "attack", 43, 68],
  ["unit_fighter_speed", "speed", 21, 33],
] as const)("%s %s matches the level 20 and 40 reference values", (id, key, mid, high) => {
  expect([20, 40].map(level => partyAt(level).find(u => u.rosterRef === id)!.stats[key])).toEqual([mid, high]);
});

test("HP adds the full fractional training gain before rounding, then applies modifiers", () => {
  const trainee = { ...entry("unit_scout"), training: "hp" as const };
  // 63 1/3 grown HP plus 33 1/3 from four points rounds to 97.
  expect(statsAtLevel(trainee, 5).stats.hp).toBe(97);
  expect(statsAtLevel(trainee, 5, { hp: 1.5 }).stats.hp).toBe(146);
});

test("the original Hero still uses class growth alone", () => {
  const hero = entry("unit_hero_swordsman");
  expect(hero.training).toBeUndefined();
  expect([1, 20, 40].map(n => statsAtLevel(hero, n).stats)).toEqual([
    hero.stats,
    { hp: 68, attack: 18, magic: 5, defense: 9, resistance: 7, speed: 14, move: 4, range: 1 },
    { hp: 108, attack: 29, magic: 7, defense: 14, resistance: 11, speed: 22, move: 4, range: 1 },
  ]);
});

test.each([1, 5, 10, 20, 30, 40])("second hits use both exact Speeds at level %i", level => {
  const party = partyAt(level);
  const scout = party.find(u => u.id === "scout")!;
  const hybrid = party.find(u => u.rosterRef === "unit_fighter_speed")!;
  for (const id of ["fighter", "guard", "unit_monk"]) {
    const target = party.find(u => u.id === id)!;
    expect(secondHitStrength(scout.exactSpeed, target.exactSpeed)).toBe(1);
    const hit = hitResult(scout, target, true);
    expect(hit.secondDamage).toBe(hit.damage);
  }
  const fighter = party.find(u => u.id === "fighter")!;
  const strength = secondHitStrength(hybrid.exactSpeed, fighter.exactSpeed);
  if (level === 5) expect(strength).toBeCloseTo(10 / 19, 12);
  else if (level === 10) expect(strength).toBeCloseTo(25 / 48, 12);
  else expect(Math.abs(strength - 0.5)).toBeLessThanOrEqual(0.02);
});

test("between point increases the second hit follows the exact ratio", () => {
  for (let level = 1; level <= 40; level++) {
    const party = partyAt(level);
    const fighter = party.find(u => u.id === "fighter")!;
    const scout = party.find(u => u.id === "scout")!;
    const growth = 1 + (level - 1) / 15;
    const strength = (9 * growth + 3 + Math.floor(level / 5)) / (6 * growth) - 1;
    expect(secondHitStrength(scout.exactSpeed, fighter.exactSpeed)).toBeCloseTo(Math.min(1, strength), 12);
  }
});

test("opening order uses the displayed Speed even if the enemy is fractionally faster", () => {
  const [fighter] = partyAt(20);
  const enemy = { ...fighter, faction: "enemy", exactSpeed: 14.3 };
  expect(fighter.stats.speed).toBe(14);
  expect(fighter.exactSpeed).toBeCloseTo(13.6);
  expect(openingSide([fighter, enemy])).toBe("ally");
});

test("the sheet names the fixed training and its points, only for trained units", () => {
  function sheet(id: string, level: number) {
    const member = { id, unit: id, name: entry(id).name, detail: "" };
    return renderToStaticMarkup(<UnitSheet member={member} level={level} back={() => {}} />);
  }
  expect(sheet("unit_fighter", 1)).toContain("Training: Attack · 3 points");
  expect(sheet("unit_fighter", 40)).toContain("Training: Attack · 11 points");
  expect(sheet("unit_monk", 1)).toContain("Training: HP · 3 points");
  expect(sheet("unit_guard_hp", 40)).toContain("Training: HP · 11 points");
  expect(sheet("unit_hero_swordsman", 1)).not.toContain("Training:");
});
