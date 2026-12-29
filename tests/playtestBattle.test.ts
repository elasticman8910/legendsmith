import { prepareBattle } from "../src/translate/prepareBattle";
import { afterEach, expect, test, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import battles from "../data/battles/index.json";
import { stories } from "../src/story/catalog";
import { choose, continueStory, fitsStory, pendingBattle, startStory } from "../src/story/reader";
import { loadMessage, turnText } from "../src/story/playtest";
import {
  battleResult, battleText, canSkip, limitTurns, skipBattle, skippedResult, skipLineup,
} from "../src/story/playtestBattle";
import { readPlaytestBattle, removePlaytestBattle, writePlaytestBattle } from "../src/story/storage";
import type { BattleSummary } from "../src/translate/battleSummary";

const story = stories[0];
const now = "2026-12-15T12:00:00.000Z";
const hold = choose(story, { ...startStory(story, now), line_index: 8 }, "hold", now);
const save = { ...hold, line_index: 6 };
const battle = pendingBattle(story, save)!;
const downed = structuredClone(story);
const downedId = "the-ember-circle";
pendingBattle(downed, save)!.battle = downedId;
const lineup = ["char_player", "char_aldric", "char_mira", "char_tobin"];
const field = {
  units: [
    { id: "hero", name: "You", faction: "ally" },
    { id: "char_aldric", name: "Ser Aldric", faction: "ally" },
    { id: "grunt_1", name: "Bandit 1", faction: "enemy" },
  ],
};
const summary: BattleSummary = {
  schema_version: "1.3", items_used: [], items_left: [], outcome: "victory", turns: 7,
  unit_fates: { hero: "standing", char_aldric: "dead", grunt_1: "dead" },
  key_events: [
    { tag: "unit_killed", unit_id: "grunt_1", detail: "defeated on turn 2" },
    { tag: "unit_killed", unit_id: "char_aldric", detail: "defeated on turn 4" },
  ],
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test("skip uses the default lineup, keeps supplies and runs victory scene entry", () => {
  const next = skipBattle(story, save, "victory", 5, [], now);
  expect(next.battles).toEqual([{ scene_id: "hold", outcome: "victory", turns: 5, down: [], dead: [], lineup }]);
  expect(next.bag).toEqual(save.bag);
  expect(next.scene_id).toBe("hold_victory");
  expect(next.remembered).toContain(next.scene_id);
  expect(fitsStory(story, next)).toBe(true);
  const required = { ...battle, lineup: { max: 2 }, required: ["char_tobin"] };
  expect(skipLineup(story, save, required).map(row => row.name)).toEqual(["You", "Tobin"]);
});

test("Downed removes the fallen knight, records his history and branches", () => {
  const next = skipBattle(downed, save, "victory", 5, [], now, ["char_aldric"]);
  expect(next.scene_id).toBe("hold_victory_aldric_dead");
  expect(next.party.map(m => m.character)).not.toContain("char_aldric");
  const note = next.notes.find(n => n.id === "char_aldric");
  const title = battles.find(entry => entry.id === downedId)!.title;
  expect(note?.kind === "person" && note.history).toContainEqual({
    chapter: 1, text: `Died in the battle at ${title}.`,
  });
  expect(fitsStory(downed, next)).toBe(true);
});

test("loss, turn bounds and the protagonist follow the battle rule", () => {
  const fallen = ["char_player"];
  expect(canSkip(save, "victory", fallen)).toBe(false);
  expect(skipBattle(downed, save, "defeat", 2, fallen, now)).toBe(save);
  expect(canSkip({ ...save, mode: "easy" }, "defeat", [])).toBe(true);
  const next = skipBattle(story, { ...save, mode: "easy" }, "defeat", 101, fallen, now);
  expect(next.scene_id).toBe("hold_defeat");
  expect(next.battles[0]).toMatchObject({ down: fallen, dead: [], turns: 99 });
  expect(next.party).toEqual(save.party);
  expect([0, 1, 5, 99, 100].map(limitTurns)).toEqual([1, 1, 5, 99, 99]);
});

test("legacy cast maps unit ids to story characters", () => {
  const older = structuredClone(story);
  delete older.party;
  const fixed = { ...save, party: [] };
  const cast = pendingBattle(older, fixed)!;
  cast.cast = { knight: "char_aldric" };
  expect(skipLineup(older, fixed, cast)).toEqual([{ id: "knight", character: "char_aldric", name: "Ser Aldric" }]);
  const next = skipBattle(older, fixed, "victory", 4, ["char_aldric"], now);
  expect(next.scene_id).toBe("hold_victory_aldric");
  expect(skippedResult(next, cast, "Hold the Pass")).toMatchObject({
    lineup: ["char_aldric"], down: ["char_aldric"], dead: [], skipped: true,
  });
});

test("battle text uses field names, summary order and the same fallen as continuation", () => {
  const result = battleResult(save, battle, "Hold the Pass", field, lineup, summary);
  const after = continueStory(story, save, summary, now, lineup);
  expect(battleText(result)).toBe("LEGENDSMITH BATTLE v1\n" + JSON.stringify({
    scene: "hold", battle: "hold-the-pass", title: "Hold the Pass", mode: "standard",
    outcome: "victory", turns: 7, lineup, down: [], dead: after.battles[0].dead,
    units: [
      { id: "hero", name: "You", side: "ally", fate: "standing" },
      { id: "char_aldric", name: "Ser Aldric", side: "ally", fate: "dead" },
      { id: "grunt_1", name: "Bandit 1", side: "enemy", fate: "dead" },
    ],
    key_events: [
      { tag: "unit_killed", unit_id: "grunt_1", name: "Bandit 1", detail: "defeated on turn 2" },
      { tag: "unit_killed", unit_id: "char_aldric", name: "Ser Aldric", detail: "defeated on turn 4" },
    ],
    items_used: [], items_left: [],
  }, null, 2));
});

test("ambush export omits hidden enemy details and keeps ally details", () => {
  const hidden = { ...field, units: field.units.slice(0, 2) };
  const result = battleResult(save, { ...battle, battle: "bandit-ambush" }, "Bandit Ambush", hidden, lineup, summary);
  expect(result.units[0]).toMatchObject({ name: "You", side: "ally" });
  expect(result.units[2]).toStrictEqual({ id: "grunt_1", fate: "dead" });
  expect(result.key_events[0]).toStrictEqual(summary.key_events[0]);
  expect(result.key_events[1].name).toBe("Ser Aldric");
});

function memory() {
  const data = new Map<string, string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => data.get(key),
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
}

test.each([true, false])("only matching battle results enter a turn, skipped %s", skipped => {
  memory();
  const next = skipped ? skipBattle(story, save, "victory", 5, [], now) : continueStory(story, save, summary, now);
  const result = skipped ? skippedResult(next, battle, "Hold the Pass")
    : battleResult(save, battle, "Hold the Pass", field, lineup, summary);
  function arrival() {
    const text = turnText(story, next, [next.scene_id]);
    expect(text.startsWith("LEGENDSMITH TURN v1\n")).toBe(true);
    return JSON.parse(text.slice(text.indexOf("{"))).arrived_by;
  }
  writePlaytestBattle({ ...next, story_id: "other" }, result);
  expect(arrival()).not.toHaveProperty("result");
  writePlaytestBattle(save, result);
  expect(arrival()).not.toHaveProperty("result");
  writePlaytestBattle(next, result);
  removePlaytestBattle();
  expect(arrival().result).toEqual(result);
  writePlaytestBattle({ ...next, story_id: "playtest" }, result);
  removePlaytestBattle();
  expect(readPlaytestBattle()).toBeNull();
});

test("paste counts use singular only for one", () => {
  expect(loadMessage(1, 0, 1)).toBe("Loaded. 1 scene added, 0 replaced. 1 open end.");
  expect(loadMessage(2, 1, 3)).toBe("Loaded. 2 scenes added, 1 replaced. 3 open ends.");
  expect(loadMessage(0, 2, 0)).toBe("Loaded. 0 scenes added, 2 replaced. 0 open ends.");
});

test("disabled tools hide skipping and copying on story pages", async () => {
  vi.doMock("../src/story/testTools", () => ({ TEST_TOOLS: false }));
  vi.doMock("next/navigation", () => ({ useRouter: () => ({}) }));
  vi.doMock("../components/StorySession", () => ({ useStory: () => ({
    story: { ...story, party: undefined }, progress: save, started: true,
    battle: { title: "Hold the Pass", initialState: prepareBattle("hold-the-pass","story")!.initialState!, goalText: { win: "Win", lose: "Lose" } },
  }) }));
  vi.doMock("../components/FormationScreen", () => ({
    default: ({ resultActions }: { resultActions: (value: BattleSummary) => React.ReactNode }) => resultActions(summary),
  }));
  const reader = await import("../components/StoryReader");
  const page = await import("../app/story/[id]/battle/page");
  const card = renderToStaticMarkup(createElement(reader.default));
  const buttons = renderToStaticMarkup(createElement(page.default));
  expect(card).toContain("Begin battle");
  expect(card).not.toContain("Skip battle");
  expect(buttons).toContain("Continue story");
  expect(buttons).not.toContain("Copy battle result");
});
