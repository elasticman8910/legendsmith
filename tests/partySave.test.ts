import { passAtDusk18 } from "./fixtures/passAtDusk";
import { afterEach, expect, test, vi } from "vitest";
import { stories } from "../src/story/catalog";
import { enterScene } from "../src/story/notes";
import { choose, continueStory, fitsStory, startStory } from "../src/story/reader";
import { storySchema } from "../src/story/schema";
import { loadStory, saveStory } from "../src/story/storage";

const story = stories[0];
const now = "2026-12-17T00:00:00.000Z";
const hold = choose(story, { ...startStory(story, now), line_index: 8 }, "hold", now);
const card = { ...hold, line_index: 6 };
const victory = { turns: 8, outcome: "victory", unit_fates: { char_mira: "dead" } } as const;
const tobin = { character: "char_tobin", unit: "unit_mage" };
const original = story.party!.map(m => m.character);

function storage(data?: unknown) {
  let raw = JSON.stringify(data);
  vi.stubGlobal("local" + "Storage", { getItem: () => raw, setItem: (_: string, text: string) => { raw = text; } });
}
afterEach(() => { vi.unstubAllGlobals(); });

test("recruit and note appear once on entry and survive a 1.19 round trip", async () => {
  expect(hold.party).toEqual([...story.party!, tobin]);
  expect(hold.notes.find(n => n.id === "char_tobin")).toMatchObject({ kind: "person", character_id: "char_tobin" });
  expect(enterScene(story, hold)).toBe(hold);
  storage();
  await saveStory(hold);
  expect(await loadStory(story)).toEqual(hold);
  const result = continueStory(story, card, victory, now, original);
  expect(result).toMatchObject({ schema_version: "1.19", setups: [], battles: [{ lineup: original, down: [], dead: ["char_mira"] }] });
  await saveStory(result);
  expect(await loadStory(story)).toEqual(result);
  expect(startStory(story, now).party).toEqual(story.party);
});

test.each(["1.0", "1.1", "1.2", "1.3", "1.4", "1.5"])("rebuilds %s party at the current scene", async version => {
  const legacy = {
    schema_version: version, scene_id: "hold", story_id: story.id, choices: hold.choices, updated_at: now,
    finished: false, line_index: 2,
    ...(version >= "1.1" && { battles: [] }),
    ...(version >= "1.2" && { notes: hold.notes.filter(n => n.id !== "char_tobin"),
      deleted: [], remembered: ["hold"], recaps: hold.recaps }),
    ...(version >= "1.3" && { pins: [], attempted_pins: [] }),
    ...(version >= "1.5" && { bag: hold.bag }),
  };
  storage(legacy);
  const saved = (await loadStory(story))!;
  expect(saved).toMatchObject({ schema_version: "1.19", mode: "easy", setups: [], party: hold.party, scene_id: "hold", line_index: 2 });
  expect(saved.notes.filter(n => n.id === "char_tobin")).toHaveLength(1);
  expect(enterScene(story, saved)).toBe(saved);
  await saveStory(saved);
  expect(await loadStory(story)).toEqual(saved);
});

test("old saves apply departures even when the original scene is behind them", async () => {
  const draft = passAtDusk18();
  draft.scenes[0].remember = [{ type: "leave", character: "char_mira" }];
  const source = storySchema.parse(draft);
  const { party, setups, mode, progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear, ...legacy } = hold;
  storage({ ...legacy, schema_version: "1.5" });
  expect((await loadStory(source))?.party).toEqual(party.filter(m => m.character !== "char_mira"));
});

test("only Continue removes permanent deaths, and the same loss replays on migration", async () => {
  const source = storySchema.parse(story);
  // Validate the original encounter first so only the Downed rule changes for replay.
  Object.assign(source.scenes[1].next, { battle: "the-ember-circle" });
  storage(card);
  const result = continueStory(source, card, { ...victory, unit_fates: { ...victory.unit_fates, char_aldric: "down" } }, now, original);
  expect((await loadStory(source))?.party).toEqual(card.party);
  expect(result.party).toEqual(card.party.filter(m => m.character !== "char_mira"));
  expect(fitsStory(source, result)).toBe(true);
  await saveStory(result);
  expect(await loadStory(source)).toEqual(result);
  const { party, battles, setups, mode, progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear, ...old } = result;
  const { lineup, dead, down, ...record } = battles[0];
  storage({ ...old, schema_version: "1.5", battles: [{ ...record, fallen: dead }] });
  expect(await loadStory(source)).toEqual({ ...result,
    progress: result.progress.map(row => ({ ...row, level: 10, xp: 0 })),
    setups: ["unit_fighter", "unit_guard", "unit_class_mage"].map((promotion, i) => ({
      character: result.party[i].character, setup: { promotion }, loadouts: [],
    })), mode: "easy", resting: [], battles: [{ ...battles[0], down: [] }] });
  expect(continueStory(source, card, { ...victory, unit_fates: { hero: "dead" } }, now)).toBe(card);
});

test("rejects unknown, missing, reordered, duplicate, altered and oversized parties", async () => {
  const [leader, knight, archer] = hold.party;
  for (const party of [
    [], [knight, archer], [leader, leader], [leader, archer, knight, tobin],
    [leader, knight, archer], [...hold.party, { ...tobin, character: "unknown" }],
    [leader, knight, archer, { ...tobin, unit: "unit_knight" }],
    [leader, knight, archer, { ...tobin, unit: "unknown" }],
    [leader, { ...knight, protagonist: true }, archer, tobin],
    Array.from({ length: 13 }, (_, i) => ({ ...tobin, character: String(i) })),
  ]) {
    storage({ ...card, party });
    expect(await loadStory(story)).toBeNull();
  }
});

test("rejects a forged lineup or a fall for a character who stayed behind", async () => {
  const result = continueStory(story, card, victory, now, original);
  for (const change of [{ lineup: [] }, { lineup: original.slice(1) }, { lineup: original.slice(0, 2) },
    { lineup: [...original, "missing"] }, { lineup: [...original, "char_player"] },
    { dead: ["char_mira", "char_tobin"] }]) {
    storage({ ...result, battles: [{ ...result.battles[0], ...change }] });
    expect(await loadStory(story)).toBeNull();
  }
});
