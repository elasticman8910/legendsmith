import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { stories } from "../src/story/catalog";
import { advance, startStory } from "../src/story/reader";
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

test("a compatible 1.0 save resumes with empty battle history, removed branches start fresh", async () => {
  const legacy = {
    schema_version: "1.0", story_id: story.id, scene_id: "hold", line_index: 4,
    choices: [{ scene_id: "road", choice_id: "hold" }], finished: false, updated_at: now,
  };
  vi.stubGlobal(storageName, { getItem: () => JSON.stringify(legacy) });
  expect(await loadStory(story)).toEqual({ ...legacy, schema_version: "1.1", battles: [] });
  legacy.scene_id = "hold_wait";
  legacy.line_index = 0;
  legacy.choices.push({ scene_id: "hold", choice_id: "wait" });
  expect(await loadStory(story)).toBeNull();
});

test("1.1 saves require valid battle records and matching exits", async () => {
  const result = {
    ...save, scene_id: "hold_defeat", choices: [{ scene_id: "road", choice_id: "hold" }],
    battles: [{ scene_id: "hold", outcome: "defeat" }],
  };
  vi.stubGlobal(storageName, { getItem: () => JSON.stringify(result) });
  expect(await loadStory(story)).toEqual(result);
  for (const battles of [undefined, [], [{ scene_id: "hold", outcome: "draw" }], [{ scene_id: "hold", outcome: "victory" }]]) {
    vi.stubGlobal(storageName, { getItem: () => JSON.stringify({ ...result, battles }) });
    expect(await loadStory(story)).toBeNull();
  }
});
