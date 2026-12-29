import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { PrepareView, UnitSheet } from "../components/Prepare";
import StandalonePrepare from "../components/StandalonePrepare";
import { UnitDetails } from "../components/UnitDetails";
import { createUnits, statsAtLevel } from "../src/engine/core/battleState";
import { hitResult } from "../src/engine/core/combat";
import { openFormation, retryBattle, startBattle } from "../src/engine/core/formation";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { loadBattle, loadBattleIndex } from "../src/translate/battleIndex";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries } from "../src/translate/registries";
import { defaultTicks, fieldLineup, preferencesFor } from "../src/translate/standaloneParty";

const { roster } = loadRegistries();
const id = "the-proving-ground";
const screen = prepareBattle(id)!;
const base = screen.initialState!;
const defaults = defaultTicks(base);
const fighter = roster.units.find(u => u.id === "unit_fighter")!;
const plain = (html: string) => html.replace(/<[^>]+>/g, "");

test.each([
  [60, 136, 216], [16, 36, 58], [6, 14, 22], [22, 50, 79], [12, 27, 43],
  [9, 20, 32], [19, 43, 68], [50, 113, 180], [90, 204, 324], [120, 272, 432],
])("growth from base %i at levels 1, 20 and 40", (hp, mid, high) => {
  const stats = { ...fighter.stats, hp };
  expect([1, 20, 40].map(n => statsAtLevel({ stats }, n).stats.hp)).toEqual([hp, mid, high]);
});

test("the whole roster keeps its level 1 stats and never gains Move or Range", () => {
  for (const entry of roster.units) {
    const { stats } = entry;
    const baseStats = { ...stats };
    expect(statsAtLevel({ stats }, 1).stats).toEqual(baseStats);
    const move = entry.equipment || entry.weapons?.includes("staff") ? 3 : entry.weapons?.includes("daggers") ? 5 : baseStats.move;
    expect(statsAtLevel(entry, 40).stats).toMatchObject({ move, range: baseStats.range });
    expect(stats).toEqual(baseStats);
  }
  for (const entry of loadBattleIndex()) {
    const { units } = prepareBattle(entry.id, "standalone")!.initialState!;
    if (!("level" in entry)) {
      expect(units.every(u => u.level === 1)).toBe(true);
      continue;
    }
    const { result } = loadBattle(entry.id, "standalone")!;
    if (!result.ok || result.config.schema_version !== "1.4") throw Error("Invalid fixed battle");
    const enemies = result.config.units.filter(u => u.faction === "enemy");
    for (const unit of units) {
      const owner = unit.companion?.ownerId ?? unit.id;
      const level = unit.faction === "ally" ? entry.level : entry.level + enemies.find(u => u.id === owner)!.level_offset;
      expect(unit.level).toBe(level);
    }
  }
});

test.each([0, -1, 41, 1.5, NaN, Infinity])("rejects level %s", level => {
  expect(() => statsAtLevel(fighter, level)).toThrow(RangeError);
});

test("unit modifiers multiply the rounded grown stat, including when preparing a lineup", () => {
  const config = { units: [{ id: "fighter", roster_ref: fighter.id, faction: "ally",
    disposition: "calm", stat_mods: { speed: 1.5, move: 1.5 } }] };
  const positions = { fighter: { column: 3, row: 9 } };
  // Level 20 Speed rounds from 13.6 to 14 before the multiplier, giving 21 rather than 20.
  const [built] = createUnits(config, positions, roster, 20);
  expect(built.stats).toMatchObject({ speed: 21, move: 6 });
  const state = { ...base, units: createUnits(config, positions, roster) };
  expect(fieldLineup(state, 4, [fighter.id], 20).units[0].stats).toEqual(built.stats);
});

test("both sides start at full grown HP and retry keeps the chosen level and lineup", () => {
  const lineup = fieldLineup(base, 4, ["unit_monk_defense", "unit_scout"], 40);
  const playing = startBattle(lineup, openFormation(lineup))!;
  expect(playing.units.map(u => u.maxHp)).toEqual([180, 324, 216, 216, 180, 180, 477]);
  for (const unit of playing.units) {
    expect(unit).toMatchObject({ level: 40, hp: unit.stats.hp, maxHp: unit.stats.hp });
  }
  expect(retryBattle(playing).formation!.board.units).toEqual(playing.units);
  expect(base.units[0]).toMatchObject({ level: 1, hp: 60 });
});

test("standalone Prepare has six level buttons with only 1 selected, story Prepare has none", () => {
  const html = renderToStaticMarkup(<StandalonePrepare id={id} screen={screen} max={4} />);
  const choices = [...html.matchAll(/aria-pressed="(true|false)">(\d+)<\/button>/g)];
  expect(choices.map(m => Number(m[2]))).toEqual([1, 5, 10, 20, 30, 40]);
  expect(choices.filter(m => m[1] === "true").map(m => m[2])).toEqual(["1"]);
  const story = renderToStaticMarkup(<PrepareView screen={screen} storyHref="/story/story" rows={[]}
    bag={[]} chosen={[]} max={4} toggle={() => {}} start={() => {}} />);
  expect(story).not.toContain("level-choice");
});

afterEach(() => vi.unstubAllGlobals());

test("one preference remembers both values and accepts the previous lineup-only format", () => {
  const data = new Map<string, string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => data.get(key), setItem: (key: string, value: string) => data.set(key, value),
  });
  const read = () => preferencesFor(base, 4, loadStandaloneLineup(id));
  expect(read()).toEqual({ chosen: defaults, level: 1 });
  const chosen = ["unit_monk"];
  const key = "legendsmith:lineup:" + id;
  data.set(key, JSON.stringify(chosen));
  expect(read()).toEqual({ chosen, level: 1 });
  for (const level of [undefined, 0, 3, 30.5, 41, "40", null]) {
    data.set(key, JSON.stringify({ lineup: chosen, level }));
    expect(read()).toEqual({ chosen, level: 1 });
  }
  for (const level of [1, 5, 10, 20, 30, 40]) {
    saveStandaloneLineup(id, chosen, level);
    expect(read()).toEqual({ chosen, level });
  }
  expect(data.size).toBe(1);
});

test("the level 20 sheet and battle agree on all eight stats", () => {
  const member = { id: fighter.id, name: fighter.name, unit: fighter.id, detail: "" };
  const sheet = plain(renderToStaticMarkup(<UnitSheet member={member} level={20} back={() => {}} />));
  expect(sheet).toContain("Fighter Level 20StatsHP136Attack55Defense14Magic36Resist14Speed14Move 4 · Range 1");
  const unit = fieldLineup(base, 4, defaults, 20).units[0];
  const panel = plain(renderToStaticMarkup(<UnitDetails unit={unit} inspecting={false} />));
  expect(panel).toContain("Fighter · Lv 20 · HP 136/136Atk 55 · Def 14 · Mag 36 · Res 14Spd 14 · Move 4 · Range 1");
});

test("the panel preserves level 1 wording and puts higher levels before HP", () => {
  const original = plain(renderToStaticMarkup(<UnitDetails unit={base.units[0]} inspecting={false} />));
  expect(original).toContain("Fighter · HP 60/60");
  expect(original).not.toContain("Lv");
  const acolyte = fieldLineup(base, 4, ["unit_acolyte_magic"], 40).units[0];
  const enemy = { ...acolyte, name: "Enemy Magic Acolyte", faction: "enemy" };
  expect(plain(renderToStaticMarkup(<UnitDetails unit={enemy} inspecting />)))
    .toContain("Enemy Magic Acolyte · Lv 40 · HP 180/180");
});

test.each([
  ["unit_fighter", "unit_guard", [6, 5, 5]],
  ["unit_guard", "unit_fighter", [6, 7, 6]],
  ["unit_class_mage", "unit_acolyte", [5, 4, 4]],
  ["unit_scout", "unit_monk", [9, 12, 13]],
] as const)("ordinary hits from %s to %s at levels 1, 20 and 40", (from, to, expected) => {
  const hits = [1, 20, 40].map(level => {
    const units = fieldLineup(base, 4, [from, to], level).units;
    const attacker = units.find(u => u.rosterRef === from)!;
    const target = units.find(u => u.rosterRef === to)!;
    const { damage } = hitResult(attacker, target, false);
    return Math.ceil(target.maxHp / damage);
  });
  expect(hits).toEqual(expected);
  expect(Math.max(...hits) - Math.min(...hits)).toBe(from === "unit_scout" ? 4 : 1);
});
