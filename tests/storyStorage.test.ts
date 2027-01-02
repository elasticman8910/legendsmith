import { passLocation } from "./fixtures/passAtDusk";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { startingMemory, deleteNote, editRecap } from "../src/story/notes";
import { stories } from "../src/story/catalog";
import { advance, startStory, choose } from "../src/story/reader";
import { clearStory, loadStory, saveStory } from "../src/story/storage";

const story = stories[0];
const now = "2026-12-15T12:00:00.000Z";
const save = advance(story, startStory(story, now), now);
const storageName = "local" + "Storage";
afterEach(() => { vi.unstubAllGlobals(); });

test("round trips independent documents, clears one and tolerates a missing save", async () => {
  const data = new Map<string, string>();
  vi.stubGlobal(storageName, {
    getItem: (key: string) => data.get(key),
    setItem: (key: string, value: string) => data.set(key, value),
    removeItem: (key: string) => data.delete(key),
  });
  expect(await loadStory(story)).toBeNull();
  const other = { ...story, id: "other" };
  const second = startStory(other, now);
  await saveStory(save);
  await saveStory(second);
  expect(await loadStory(story)).toEqual(save);
  await clearStory(story.id);
  expect(await loadStory(story)).toBeNull();
  expect(await loadStory(other)).toEqual(second);
});

test("ignores broken JSON, incompatible versions, impossible routes and stale positions", async () => {
  for (const raw of [
    "{", "{}", JSON.stringify({ ...save, schema_version: "2.0" }),
    JSON.stringify({ ...save, story_id: "other" }), JSON.stringify({ ...save, scene_id: "lost" }),
    JSON.stringify({ ...save, line_index: 50 }), JSON.stringify({ ...save, finished: true }),
    JSON.stringify({ ...save, scene_id: "hold" }),
    JSON.stringify({ ...save, scene_id: "gate", choices: [{ scene_id: "road", choice_id: "hold" }] }),
    JSON.stringify({ ...save, choices: [{ scene_id: "road", choice_id: "missing" }] }),
  ]) {
    vi.stubGlobal(storageName, { getItem: () => raw });
    expect(await loadStory(story)).toBeNull();
  }
});

test("storage failures and absent storage never interrupt reading", async () => {
  function fail() { throw new Error("blocked"); }
  for (const storage of [undefined, { getItem: fail, setItem: fail, removeItem: fail }]) {
    vi.stubGlobal(storageName, storage);
    expect(await loadStory(story)).toBeNull();
    await expect(saveStory(save)).resolves.toBeUndefined();
    await expect(clearStory(story.id)).resolves.toBeUndefined();
  }
});

test("only the saving module mentions the browser storage API", () => {
  const violations: string[] = [];
  for (const root of ["app", "components", "src", "tests"]) {
    for (const file of readdirSync(root, { recursive: true, encoding: "utf8" })) {
      const path = join(root, file);
      if (path === join("src", "story", "storage.ts") || !/\.[cm]?[jt]sx?$/.test(file)) continue;
      if (readFileSync(path, "utf8").includes(storageName)) violations.push(path);
    }
  }
  expect(violations).toEqual([]);
});

function migratedHold() {
  const hold = choose(story, { ...startStory(story, now), line_index: 8 }, "hold", now);
  const memory = startingMemory(story);
  return { ...memory, gold: 0, storyteller: "dawn", requests: [], gear: [], story_mode: false, mode_changed: false, resting: [], rest_days: [], day: 1, quests: hold.quests, quest_log: [], progress: hold.progress, party: hold.party, remembered: ["hold"],
    notes: [...memory.notes, hold.notes.find(n => n.id === "char_tobin")!] };
}

test("a compatible 1.0 save resumes with empty battle history, removed branches start fresh", async () => {
  const legacy = {
    schema_version: "1.0", story_id: story.id, scene_id: "hold", line_index: 4,
    choices: [{ scene_id: "road", choice_id: "hold" }], finished: false, updated_at: now,
  };
  vi.stubGlobal(storageName, { getItem: () => JSON.stringify(legacy) });
  expect(await loadStory(story)).toEqual({ ...legacy, ...migratedHold(), ...passLocation(), schema_version: "1.19", mode: "easy", setups: [], bag: [], pins: [], attempted_pins: [], battles: [] });
  legacy.scene_id = "hold_wait";
  legacy.line_index = 0;
  legacy.choices.push({ scene_id: "hold", choice_id: "wait" });
  expect(await loadStory(story)).toBeNull();
});

test("1.1 saves require valid battle records and matching exits", async () => {
  const result = {
    schema_version: "1.1", story_id: story.id, line_index: 1, finished: false, updated_at: now,
    scene_id: "hold_defeat", choices: [{ scene_id: "road", choice_id: "hold" }],
    battles: [{ scene_id: "hold", outcome: "defeat" }],
  };
  vi.stubGlobal(storageName, { getItem: () => JSON.stringify(result) });
  expect(await loadStory(story)).toEqual({ ...result, battles: [{ ...result.battles[0], turns: null, down: [], dead: [], lineup: story.party!.map(m => m.character) }], ...migratedHold(), ...passLocation("garrison_gate"), schema_version: "1.19", mode: "easy", setups: [], bag: [], pins: [], attempted_pins: [] });
  for (const battles of [undefined, [], [{ scene_id: "hold", outcome: "draw" }], [{ scene_id: "hold", outcome: "victory" }]]) {
    vi.stubGlobal(storageName, { getItem: () => JSON.stringify({ ...result, battles }) });
    expect(await loadStory(story)).toBeNull();
  }
});

test("starting over clears saved edits, deleted notes, chapter memory and histories", async () => {
  const data = new Map<string, string>();
  vi.stubGlobal(storageName, {
    getItem: (key: string) => data.get(key),
    setItem: (key: string, value: string) => data.set(key, value),
  });
  const fresh = startStory(story, now);
  const runner = choose(story, { ...fresh, line_index: 8 }, "runner", now);
  const end = advance(story, { ...runner, line_index: 4 }, now);
  const changed = deleteNote(editRecap(end, 1, "My recap"), "shield");
  await saveStory(changed);
  expect(await loadStory(story)).toEqual(changed);
  await saveStory(startStory(story, now));
  const restarted = await loadStory(story);
  expect(restarted).toEqual(fresh);
  expect(restarted?.notes.find(n => n.id === "char_mira")).toMatchObject({ history: [] });
  expect(restarted?.notes.some(n => n.id === "shield")).toBe(true);
  expect(restarted?.recaps).toEqual([]);
});
