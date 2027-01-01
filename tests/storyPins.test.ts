import { afterEach, expect, test, vi } from "vitest";
import { shouldConfirmLeave } from "../components/BattleBack";
import { stories } from "../src/story/catalog";
import { advance, startStory } from "../src/story/reader";
import { saveSchema, storySchema } from "../src/story/schema";
import { displayedPosition, personPins, pinDisplayed, storyChapters, unpin } from "../src/story/pins";
import { loadStory } from "../src/story/storage";

const story = stories[0];
const now = "2026-12-16T09:00:00Z";
const start = startStory(story, now);
const auto = advance(story, { ...start, line_index: 4 }, now);
const manual = pinDisplayed(story, start, false);

afterEach(() => vi.unstubAllGlobals());

test("pin and unpin a narration without advancing or changing inputs", () => {
  expect(manual.pins).toEqual([{ scene_id: "road", line_index: 0, chapter: story.scenes[0].chapter,
    text: story.scenes[0].lines[0].text, speaker: null }]);
  expect(start.pins).toEqual([]);
  expect(pinDisplayed(story, manual, false)).toBe(manual);
  expect(unpin(manual, manual.pins[0])).toEqual(start);
  expect(manual.pins).toHaveLength(1);
});

test("choices still pin the last displayed line and cards have no pin", () => {
  const choices = pinDisplayed(story, { ...start, line_index: 8 }, false);
  expect(choices.pins[0]).toMatchObject({ speaker: "char_mira", line_index: 7 });
  expect(displayedPosition(story, { ...start, scene_id: "hold", line_index: 6 })).toBeUndefined();
  expect(displayedPosition(story, { ...start, finished: true })).toBeUndefined();
});

test("story pin applies once, survives reload and stays removed on revisiting", async () => {
  expect(auto.pins).toHaveLength(1);
  expect(auto.pins[0].text).toMatch(/the gate closes behind us\.$/);
  const removed = unpin(auto, auto.pins[0]);
  vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify(removed) });
  expect(await loadStory(story)).toEqual(removed);
  expect(advance(story, { ...removed, line_index: 4 }, now).pins).toEqual([]);
  expect(pinDisplayed(story, removed, false).pins).toEqual(auto.pins);
  expect(startStory(story, now)).toMatchObject({ pins: [], attempted_pins: [] });
});

test("the 20-line limit skips automatic pins permanently and rejects oversized saves", () => {
  let full = start;
  for (const scene of story.scenes) {
    for (const [line_index, line] of scene.lines.entries()) {
      if (!line.pin) full = pinDisplayed(story, { ...full, scene_id: scene.id, line_index }, false);
    }
  }
  expect(full.pins).toHaveLength(20);
  expect(saveSchema.safeParse({ ...full, pins: [...full.pins, ...auto.pins] }).success).toBe(false);
  const blocked = advance(story, { ...full, scene_id: "road", line_index: 4 }, now);
  expect(blocked.pins).toEqual(full.pins);
  expect(pinDisplayed(story, blocked, false)).toBe(blocked);
  const room = unpin(blocked, blocked.pins[0]);
  expect(pinDisplayed(story, room, true)).toBe(room);
  expect(pinDisplayed(story, room, false).pins).toHaveLength(20);
});

test("version 1.3 permits a pin on the first narration but 1.2 does not", () => {
  const draft = structuredClone(story);
  delete draft.bag;
  delete draft.party;
  draft.scenes[1].remember = draft.scenes[1].remember?.filter(e => e.type !== "recruit");
  draft.schema_version = "1.3";
  for (const scene of draft.scenes) delete scene.picture;
  draft.scenes = draft.scenes.filter(s => !s.id.startsWith("hold_victory_"));
  draft.scenes[1].next = { type: "battle", battle: "hold-the-pass", victory: "hold_victory", defeat: "hold_defeat" };
  draft.scenes[0].lines[0].pin = true;
  expect(startStory(storySchema.parse(draft), now).pins).toEqual(manual.pins);
  draft.schema_version = "1.2";
  expect(() => storySchema.parse(draft)).toThrow(/1.3/);
});

test("a 1.2 save keeps its notes and gains empty pin lists", async () => {
  const { pins, attempted_pins, bag, party, setups, mode, progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear, ...old } = start;
  old.notes = old.notes.slice(1);
  vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify({ ...old, schema_version: "1.2" }) });
  expect(await loadStory(story)).toEqual({ ...old, day, quests, quest_log, story_mode, resting, rest_days, mode_changed, gear, progress, mode: "easy", party, setups: [], bag: [], pins: [], attempted_pins: [] });
});

test.each([{ text: "Edited" }, { line_index: 0 }, { chapter: "Different" }, { speaker: null }, { scene_id: "gone" }])(
  "rejects altered snapshots %j", async change => {
    const bad = { ...auto, pins: [{ ...auto.pins[0], ...change }] };
    vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify(bad) });
    expect(await loadStory(story)).toBeNull();
  });

test("person filters use character ids and chapters include quotes without recaps", () => {
  const older = pinDisplayed(story, { ...manual, line_index: 1 }, false);
  const saved = advance(story, { ...older, line_index: 4 }, now);
  expect(personPins(saved, "char_aldric").map(p => p.line_index)).toEqual([5, 1]);
  expect(personPins(saved, "char_mira")).toEqual([]);
  expect(personPins(saved)).toEqual([]);
  const second = { ...manual.pins[0], scene_id: "later", chapter: "Chapter 2 - South" };
  const recap = { chapter: 1, title: "The Northern Road", text: "Done", finished: true, locked: false };
  expect(storyChapters({ ...saved, recaps: [recap], pins: [second, ...saved.pins] })).toEqual([
    { title: "Chapter 1 - The Northern Road", recap, lines: saved.pins },
    { title: second.chapter, lines: [second] },
  ]);
});

test("only active story fights ask before leaving", () => {
  expect(shouldConfirmLeave("/story/test", null)).toBe(true);
  for (const outcome of ["victory", "defeat", undefined] as const) {
    expect(shouldConfirmLeave("/story/test", outcome)).toBe(false);
  }
  expect(shouldConfirmLeave(undefined, null)).toBe(false);
});
