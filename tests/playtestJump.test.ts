import { afterEach, expect, test, vi } from "vitest";
import { withOpenEnds } from "../src/story/playtest";
import { jumpToScene, parseSaveText, saveText } from "../src/story/playtestJump";
import { fitsStory, startStory } from "../src/story/reader";
import { storySchema, type Story } from "../src/story/schema";
import { checkStorySave, loadStory } from "../src/story/storage";

const now = "2026-12-15T12:00:00.000Z";
const raw = {
  "schema_version":"1.6", "id":"playtest", "title":"The Watch", "description":"Guard the ford.",
  "characters":[{"id":"char_player","name":"You"},{"id":"char_mira","name":"Mira"}],
  "party":[{"character":"char_player","unit":"unit_hero_swordsman","protagonist":true}],
  "start":"road",
  "scenes":[
    {"id":"road","chapter":"One","place":"Road",
     "lines":[{"speaker":null,"text":"A horn sounds."}],
     "next":{"type":"choices","choices":[
       {"id":"help","text":"Join Mira.","goto":"camp"},
       {"id":"hide","text":"Stay here.","goto":"hideout"}]}},
    {"id":"camp","chapter":"One","place":"Camp",
     "remember":[{"type":"recruit","character":"char_mira","unit":"unit_militia_archer"},
                 {"type":"give","id":"bandage","count":1}],
     "lines":[{"speaker":null,"text":"Mira takes your side.","pin":true}],
     "next":{"type":"goto","scene":"ford"}},
    {"id":"ford","chapter":"One","place":"Ford",
     "lines":[{"speaker":null,"text":"The raiders cross."}],
     "next":{"type":"battle","chapter":1,"battle":"hold-the-pass",
             "victory":[{"if_fallen":"char_mira","goto":"rescue"},{"goto":"safe"}],"defeat":"retreat"}},
    {"id":"rescue","chapter":"One","place":"Reeds",
     "lines":[{"speaker":null,"text":"Mira lies among the reeds."}],
     "next":{"type":"goto","scene":"safe"}}
  ]
};
const story = storySchema.parse(withOpenEnds({
  ...raw, notes: [{ kind: "place", id: "ford", name: "Ford", text: "Shallow water." }],
}).story);

function jump(id: string, source = story) {
  const save = jumpToScene(source, id, now, id === "retreat" ? "easy" : "standard")!;
  expect(save).toMatchObject({ scene_id: id, line_index: 0, finished: false });
  expect(fitsStory(source, save)).toBe(true);
  return save;
}

test("a jump to the start is a fresh start", () => {
  expect(jump(story.start)).toEqual(startStory(story, now));
});

test("choices, recruit, gift and automatic pin run once on the way to the battle", () => {
  expect(jump("camp").choices).toEqual([{ scene_id: "road", choice_id: "help" }]);
  const save = jump("ford");
  expect(save.party.map(m => m.character)).toEqual(["char_player", "char_mira"]);
  expect(save.bag).toEqual([{ id: "bandage", count: 1 }]);
  expect(save.remembered).toEqual(["camp"]);
  expect(save.pins).toMatchObject([{ scene_id: "camp", text: "Mira takes your side." }]);
});

test("battle exits use the first matching five-turn result", () => {
  expect(jump("rescue").battles).toEqual([{
    scene_id: "ford", outcome: "victory", turns: 5, dead: [], down: ["char_mira"], lineup: ["char_player", "char_mira"],
  }]);
  expect(jump("safe").battles).toMatchObject([{ outcome: "victory", dead: [], down: [] }]);
  expect(jump("retreat").battles).toMatchObject([{ outcome: "defeat", turns: 5, dead: [], down: [] }]);
});

test("open ends stay on the first line of the placeholder", () => {
  expect(jump("hideout").choices[0].choice_id).toBe("hide");
  expect(story.scenes.find(s => s.id === "hideout")?.next.type).toBe("end");
});

test("a Downed battle cannot reach a branch that requires losing the protagonist", () => {
  const input = structuredClone(raw);
  const fight = input.scenes[2].next;
  input.schema_version = "1.8";
  Object.assign(fight, { victory: [{ if_dead: "char_player", goto: "impossible" },
    { if_dead: "char_mira", goto: "rescue" }, { goto: "safe" }] });
  const source = storySchema.parse(withOpenEnds(input).story);
  // Keep encounter validation independent of the Downed battle's setup.
  Object.assign(source.scenes[2].next, { battle: "the-ember-circle" });
  const before = structuredClone(source);
  expect(jumpToScene(source, "impossible", now)).toBeNull();
  expect(jumpToScene(source, "missing", now)).toBeNull();
  expect(source).toEqual(before);
  expect(jump("rescue", source).party).toEqual(source.party);
});

function chain(length: number): Story {
  const scenes = Array.from({ length }, (_, i) => ({
    id: String(i), chapter: "One", place: "Road", lines: [{ speaker: null, text: "Go." }],
    next: i === length - 1 ? { type: "end", ending: "Home." } : { type: "goto", scene: String(i + 1) },
  }));
  return storySchema.parse({ ...raw, start: "0", scenes });
}

test("200 scenes are traversed within the normal timeout", () => {
  jump("199", chain(200));
});

test("breadth-first search keeps the short route and terminates on a cycle", () => {
  const source = chain(5);
  source.scenes[0].next = { type: "choices", choices: [
    { id: "long", text: "Walk", goto: "1" }, { id: "short", text: "Ride", goto: "3" },
  ] };
  source.scenes[3].next = { type: "choices", choices: [
    { id: "back", text: "Return", goto: "0" }, { id: "on", text: "Go", goto: "4" },
  ] };
  expect(jump("4", source).choices.map(c => c.choice_id)).toEqual(["short", "on"]);
  expect(jumpToScene(source, "missing", now)).toBeNull();
});

afterEach(() => vi.unstubAllGlobals());

test("the shared check and browser loader return the same saves and rejections", async () => {
  const current = jump("rescue");
  const old = {
    schema_version: "1.0", story_id: "playtest", scene_id: "road", line_index: 0,
    choices: [], finished: false, updated_at: now,
  };
  for (const [value, expected] of [
    [current, current], [old, startStory(story, now, "easy")],
    [{ ...current, story_id: "other" }, null], [{ ...current, party: story.party }, null],
  ] as const) {
    vi.stubGlobal("local" + "Storage", { getItem: () => JSON.stringify(value) });
    expect(checkStorySave(story, value)).toEqual(expected);
    expect(await loadStory(story)).toEqual(expected);
  }
});

test("copy and paste preserve progress and allow only edits the reader accepts", () => {
  const save = jump("rescue");
  const text = saveText(save);
  expect(text).toBe("LEGENDSMITH SAVE v1\n" + JSON.stringify(save, null, 2));
  expect(checkStorySave(story, parseSaveText("Before " + text + " after"))).toEqual(save);
  const edited = structuredClone(save);
  edited.notes[0].text = "Watch the water.";
  edited.bag[0].count = 3;
  edited.pins = [];
  expect(checkStorySave(story, parseSaveText(saveText(edited)))).toEqual(edited);
  edited.party[1].unit = "unit_knight";
  expect(checkStorySave(story, parseSaveText(saveText(edited)))).toBeNull();
  expect(parseSaveText("bad { json }")).toBeNull();
});
