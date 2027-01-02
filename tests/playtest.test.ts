import { expect, test } from "vitest";
import { POST } from "../app/api/playtest/route";
import { catalogStory } from "../src/story/catalog";
import { pasteStory, resumePaste, turnText, withOpenEnds } from "../src/story/playtest";
import { advance, choose, continueStory, fitsStory, startStory } from "../src/story/reader";
import { storySchema } from "../src/story/schema";

const now = "2026-01-01T00:00:00Z";
const sample = {
  schema_version: "1.6", id: "bell", title: "The Last Bell", description: "A signal from the drowned tower.",
  characters: [{ id: "char_player", name: "You" }, { id: "char_mira", name: "Mira" }],
  party: [{ character: "char_player", unit: "unit_hero_swordsman", protagonist: true }],
  start: "shore",
  scenes: [
    { id: "shore", chapter: "Chapter 1", place: "North shore",
      lines: [{ speaker: null, text: "The bell rings below the water." }],
      next: { type: "goto", scene: "boat" } },
    { id: "boat", chapter: "Chapter 1", place: "The ferry",
      lines: [{ speaker: "char_mira", expression: "neutral", text: "Three bells means someone is alive." }],
      next: { type: "choices", choices: [
        { id: "row", text: "Row to the tower.", goto: "tower" },
        { id: "wait", text: "Wait for dawn.", goto: "dawn" },
      ] } },
  ],
};
const raw = pasteStory("Here: " + JSON.stringify(sample) + " Enjoy!", null).story;
const { story: padded, openEnds } = withOpenEnds(raw);
const story = storySchema.parse(padded);
const boat = advance(story, startStory(story, now), now);
const waiting = choose(story, advance(story, boat, now), "row", now);
const tower = {
  id: "tower", chapter: "Chapter 1", place: "The tower",
  remember: [
    { type: "recruit", character: "char_mira", unit: "unit_militia_archer" },
    { type: "give", id: "bandage", count: 1 },
  ],
  lines: [{ speaker: null, text: "Mira joins you. A hand reaches through the reeds.", pin: true }],
  next: { type: "goto", scene: "rescue" },
};

function request(input: unknown) {
  return POST(new Request("http://localhost/api/playtest", { method: "POST", body: JSON.stringify(input) }));
}

test("the pasted id is reserved and the raw story stays incomplete", () => {
  expect(raw.id).toBe("playtest");
  expect(raw.scenes).toEqual(sample.scenes);
  expect(openEnds).toEqual(["tower", "dawn"]);
  expect(storySchema.safeParse(raw).success).toBe(false);
  expect(catalogStory.safeParse(padded).success).toBe(false);
  expect(catalogStory.safeParse({ ...story, id: "bell" }).success).toBe(true);
});

test("packs replace in place, append and reject extra fields or missing stories", () => {
  const pack = JSON.stringify({
    scenes: [{ ...sample.scenes[0], place: "Beach" }, tower],
    characters: [{ id: "char_mira", name: "M" }, { id: "char_tobin", name: "Tobin" }],
  });
  expect(() => pasteStory(pack, null)).toThrow("Paste a whole story first.");
  expect(() => pasteStory('{"scenes":[],"extra":true}', raw)).toThrow();
  expect(() => pasteStory("{}", raw)).toThrow();
  const result = pasteStory(pack, raw);
  expect(result).toMatchObject({ added: 1, replaced: 1 });
  expect(result.story.scenes.map(s => s.place)).toEqual(["Beach", "The ferry", "The tower"]);
  expect(result.story.characters.map(c => c.name)).toEqual(["You", "M", "Tobin"]);
  expect(raw.scenes).toHaveLength(2);
});

const fight = {
  ...raw, party: [...sample.party, { character: "char_mira", unit: "unit_militia_archer" }],
  scenes: [{ ...sample.scenes[0], next: {
    type: "battle", chapter: 1, battle: "hold-the-pass",
    victory: [{ if_fallen: "char_mira", goto: "lost" }, { goto: "safe" }],
    defeat: [{ if_fallen: "char_mira", goto: "lost" }, { goto: "flee" }],
  } }],
};

test("battle exits include conditional branches once and prepare a playable screen", async () => {
  const result = await (await request({ story: fight })).json();
  expect(result.openEnds).toEqual(["lost", "safe", "flee"]);
  expect(result.battles[0].initialState).toBeTruthy();
  const second = { ...sample.scenes[1], chapter: "Later", next: { type: "goto", scene: "lost" } };
  const first = { ...fight.scenes[0], next: { ...fight.scenes[0].next, defeat: "boat" } };
  const checked = storySchema.parse(withOpenEnds({ ...fight, scenes: [first, second] }).story);
  expect(checked.scenes[2]).toMatchObject({ id: "lost", chapter: "Chapter 1", place: "North shore" });
  const save = advance(checked, startStory(checked, now), now);
  const after = continueStory(checked, save, { outcome: "victory", turns: 3, unit_fates: { char_mira: "dead" } }, now);
  expect(JSON.parse(turnText(checked, after, ["lost", "safe"]).split("\n").slice(1).join("\n")).arrived_by)
    .toEqual({ type: "battle", scene: "shore", battle: "hold-the-pass", outcome: "victory",
      turns: 3, down: [], dead: ["char_mira"], lineup: ["char_player", "char_mira"] });
});

test("the check explains bad lines and battle ids and enforces the byte limit", async () => {
  const bad = { ...raw, scenes: [sample.scenes[0], { ...sample.scenes[1],
    lines: [...sample.scenes[1].lines, { speaker: "char_mira", expression: "zzz", text: "Hello" }] }] };
  expect((await (await request({ story: bad })).json()).errors)
    .toContain("A spoken line needs a known expression. (boat, line 2)");
  const unknown = { ...fight, scenes: [{ ...fight.scenes[0], next: { ...fight.scenes[0].next, battle: "missing" } }] };
  expect((await (await request({ story: unknown })).json()).errors).toContain("Unknown battle missing in shore.");
  expect((await request({ story: "é".repeat(160000) })).status).toBe(413);
});

test("filling the current end enters once and preserves the choice", () => {
  const merged = pasteStory(JSON.stringify({ scenes: [tower] }), raw);
  const next = withOpenEnds(merged.story);
  const updated = storySchema.parse(next.story);
  const { save, restarted } = resumePaste(updated, openEnds, next.openEnds, waiting, now);
  expect(restarted).toBe(false);
  expect(save).toMatchObject({ scene_id: "tower", line_index: 0, choices: waiting.choices,
    remembered: ["tower"], bag: [{ id: "bandage", count: 1 }] });
  expect(save.party).toHaveLength(2);
  expect(save.pins).toHaveLength(1);
  expect(fitsStory(updated, save)).toBe(true);
  expect(resumePaste(updated, next.openEnds, next.openEnds, save, now).save).toBe(save);
  const jump = advance(updated, save, now);
  expect(turnText(updated, jump, next.openEnds)).toContain('"type": "jump"');
});

test("broken routes restart and report the reset", () => {
  const changed = storySchema.parse(withOpenEnds({ ...raw, scenes: [sample.scenes[0]] }).story);
  expect(resumePaste(changed, openEnds, ["boat"], waiting, now))
    .toEqual({ save: startStory(changed, now), restarted: true });
});

test("choice turns include only locked writing, with the exact envelope", () => {
  const save = { ...waiting, recaps: [
    { chapter: 1, title: "Mine", text: "Ring again", finished: false, locked: true },
    { chapter: 2, title: "Draft", text: "Hide", finished: false, locked: false },
  ] };
  expect(turnText(story, save, openEnds)).toBe("LEGENDSMITH TURN v1\n" + JSON.stringify({
    mode: "standard", storyteller: "dawn", requests: [], day: 1, gold: 0, story_mode: false, resting: [], days_rested: 0, quests: [], expected_level: 1, waiting_for: "tower", arrived_by: { type: "choice", scene: "boat", choice_id: "row", text: "Row to the tower." },
    chapter: "Chapter 1",
    party: [{ level: 1, character: "char_player", name: "You", unit: "unit_hero_swordsman", protagonist: true }],
    bag: [], pins: [], player_notes: [{ chapter: 1, title: "Mine", text: "Ring again" }],
    choices: [{ scene: "boat", choice_id: "row", text: "Row to the tower.", typed: false }],
    open_ends: openEnds,
  }, null, 2));
});
