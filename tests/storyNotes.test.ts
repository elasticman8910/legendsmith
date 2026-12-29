import { expect, test, vi } from "vitest";
import { stories } from "../src/story/catalog";
import { storySchema, saveSchema, type SavedStory } from "../src/story/schema";
import { advance, choose, continueStory, endingRecap, startStory } from "../src/story/reader";
import { addNote, deleteNote, editHistory, editNote, editRecap, enterScene, writeRecap } from "../src/story/notes";
import { loadStory, saveStory } from "../src/story/storage";

const story = stories[0];
const now = "2026-12-15T12:00:00.000Z";
const initial = startStory(story, now, "easy");
const road = { ...initial, line_index: 8 };
const hold = choose(story, road, "hold", now);
const battle = { ...hold, line_index: 6 };
const mira = "char_mira";
const player = "char_player";

function note(save: SavedStory, id: string) {
  return save.notes.find(n => n.id === id);
}

test("starting notes, ordered updates, and the chapter so far", () => {
  expect(initial.notes).toHaveLength(8);
  expect(initial.notes.every(n => !n.locked)).toBe(true);
  expect(note(initial, player)?.text).toBe("Leader of three travelers on the northern road.");
  expect(note(hold, player)?.text).toBe("Leader of the three. Chose to hold the pass.");
  expect(note(hold, "bell")).toMatchObject({ kind: "thread", status: "open" });
  expect(hold.recaps).toEqual([{ chapter: 1, title: "The Northern Road", locked: false, finished: false,
    text: "You chose to hold the northern pass against the raiders." }]);
  expect(note(continueStory(story, battle, { outcome: "victory", turns: 8, unit_fates: {} }, now), "bell")).toMatchObject({ status: "done" });
});

test.each(["hold_victory", "hold_defeat", "gate", "runner"])("%s shows the saved recap only at the end", id => {
  const scene = story.scenes.find(s => s.id === id)!;
  if (scene.next.type !== "end") throw new Error("Expected ending");
  const entered = id.startsWith("hold") ? continueStory(story, battle, { outcome: id === "hold_victory" ? "victory" : "defeat", turns: 8, unit_fates: {} }, now)
    : choose(story, road, id === "gate" ? "fall_back" : "runner", now);
  expect(entered.scene_id).toBe(id);
  const last = { ...entered, line_index: scene.lines.length - 1 };
  expect(endingRecap(story, last)).toBeUndefined();
  const end = advance(story, last, now);
  expect(end.recaps).toEqual([{ ...scene.next.recap, finished: true, locked: false }]);
  expect(endingRecap(story, end)).toEqual(end.recaps[0]);
  expect(saveSchema.parse(end)).toEqual(end);
});

test("ordered creation and history on first entry only, including reload and re-entry", async () => {
  const draft = structuredClone(story);
  const person = { kind: "person" as const, id: "new", name: "Traveler", text: "Visiting" };
  draft.scenes[0].remember = [
    { type: "set", note: person },
    { type: "history", person: "new", chapter: 1, text: "First" },
    { type: "history", person: "new", chapter: 1, text: "Second" },
  ];
  const saved = startStory(storySchema.parse(draft), now);
  expect(note(saved, "new")).toMatchObject({ history: [{ text: "Second" }, { text: "First" }] });
  let raw = "";
  vi.stubGlobal("local" + "Storage", { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } });
  try {
    await saveStory(saved);
    const loaded = (await loadStory(draft))!;
    expect(loaded).toEqual(saved);
    expect(enterScene(draft, loaded)).toBe(loaded);
    draft.scenes[1].next = { type: "goto", scene: "road" };
    const again = advance(draft, { ...loaded, scene_id: "hold", line_index: 5 }, now);
    expect(again.scene_id).toBe("road");
    expect(again.notes).toEqual(saved.notes);
  } finally {
    vi.unstubAllGlobals();
  }
  draft.scenes[0].remember.reverse();
  expect(() => storySchema.parse(draft)).toThrow(/existing person/);
});

test("lock protects a person but allows history, unlocking permits later updates", () => {
  const draft = structuredClone(story);
  draft.scenes.find(s => s.id === "runner")!.remember!.push({
    type: "set", note: { kind: "person", id: mira, name: "Mira", text: "Updated" },
  });
  const fields = { name: "Scout", text: "Edited" };
  const locked = editNote(road, mira, fields);
  const run = choose(draft, locked, "runner", now);
  expect(note(run, mira)).toMatchObject({ ...fields, locked: true, history: [{ chapter: 1,
    text: "Ran the ridge alone and woke the garrison." }] });
  const unlocked = editNote(locked, mira, fields, false);
  expect(note(choose(draft, unlocked, "runner", now), mira)?.text).toBe("Updated");
  const edited = editHistory(run, mira, 0, "Corrected");
  expect(note(edited, mira)).toMatchObject({ history: [{ chapter: 1, text: "Corrected" }] });
  expect(note(editHistory(edited, mira, 0, null), mira)).toMatchObject({ history: [] });
  expect(note(locked, mira)).toMatchObject({ history: [] });
});

test("the ending gives a locked recap its chapter title without changing the player's text", () => {
  const draft = writeRecap(battle, { chapter: 1, title: "Draft", text: "In progress" }, false);
  const last = { ...continueStory(story, draft, { outcome: "defeat", turns: 8, unit_fates: {} }, now), line_index: 2 };
  const locked = editRecap(last, 1, "My version");
  expect(writeRecap(locked, { chapter: 1, title: "Update", text: "Later" }, false)).toBe(locked);
  const end = advance(story, locked, now);
  expect(endingRecap(story, end)).toEqual({
    chapter: 1, title: "The Northern Road", text: "My version", finished: true, locked: true,
  });
  expect(locked.recaps[0]).toMatchObject({ title: "Draft", finished: false });
});

test("the ending replaces an unlocked recap", () => {
  const last = { ...continueStory(story, battle, { outcome: "defeat", turns: 8, unit_fates: {} }, now), line_index: 2 };
  const locked = editRecap(last, 1, "My version");
  const unlocked = editRecap(locked, 1, "My version", false);
  expect(advance(story, unlocked, now).recaps[0]).toEqual({
    chapter: 1, title: "The Northern Road", locked: false, finished: true,
    text: "You tried to hold the northern pass and the line broke. The three of you reached the garrison gate with the raiders close behind.",
  });
});

test("a second ending leaves a finished recap untouched", () => {
  const first = writeRecap(hold, { chapter: 1, title: "Original", text: "First" }, true);
  for (const save of [first, editRecap(first, 1, "Mine")]) {
    expect(writeRecap(save, { chapter: 1, title: "Changed", text: "Second" }, true)).toBe(save);
  }
});

test("player changes are immutable, deletion persists until starting over", () => {
  const before = structuredClone(road);
  const thread = { kind: "thread" as const, id: "task", name: "Task", text: "Learn", status: "open" as const };
  const added = addNote(road, thread);
  expect(note(added, "task")).toMatchObject({ ...thread, locked: true });
  expect(addNote(added, thread)).toBe(added);
  const edited = editNote(added, "task", { name: "New", text: "Done", status: "done" });
  expect(note(edited, "task")).toMatchObject({ name: "New", text: "Done", status: "done" });
  expect(note(deleteNote(edited, "task"), "task")).toBeUndefined();
  const deleted = deleteNote(edited, player);
  expect(note(choose(story, deleted, "hold", now), player)).toBeUndefined();
  expect(road).toEqual(before);
  expect(startStory(story, now, "easy")).toEqual(initial);
});

test("invalid references, kinds, duplicates and overlong values are rejected", () => {
  const person = { kind: "person", id: "new", name: "Name", text: "Text" };
  for (const bad of [{ id: "" }, { id: mira }, { character_id: "unknown" }, { kind: "pet" },
    { kind: "thread" }, { name: "x".repeat(41) }, { text: "x".repeat(201) }]) {
    expect(storySchema.safeParse({ ...story, notes: [...story.notes!, { ...person, ...bad }] }).success).toBe(false);
  }
  const draft = structuredClone(story);
  draft.scenes[0].remember = [{ type: "history", chapter: 1, person: "shield", text: "wrong" }];
  expect(() => storySchema.parse(draft)).toThrow(/existing person/);
  expect(editNote(hold, mira, { name: "x", text: "x".repeat(201) })).toBe(hold);
  const run = choose(story, road, "runner", now);
  expect(editHistory(run, mira, 0, "x".repeat(201))).toBe(run);
  expect(editRecap(hold, 1, "x".repeat(401))).toBe(hold);
  expect(editRecap(hold, 1, "x".repeat(400)).recaps[0].text).toHaveLength(400);
});
