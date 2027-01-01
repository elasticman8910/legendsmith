import { expect, test } from "vitest";
import input from "../data/stories/the_pass_at_dusk.json";
import { daysBetween, isCarried, knownAtStart, startPlace, storyPlaces } from "../src/story/places";
import { jumpToScene } from "../src/story/playtestJump";
import { advance, currentLine } from "../src/story/reader";
import { storySchema, type SavedStory } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import saved from "./fixtures/camp-5411b90.json";
import { passAtDusk18, passLocation } from "./fixtures/passAtDusk";

const story = storySchema.parse(input);
const original = passAtDusk18();
const now = "2026-12-15T12:00:00Z";

test("The Pass at Dusk starts in the hills with five of seven places known", () => {
  expect(story.schema_version).toBe("1.11");
  expect(startPlace(story)).toMatchObject({ id: "northern_pass", kind: "hills" });
  expect(storyPlaces(story).map(p => p.id)).toEqual([
    "northern_pass", "garrison_gate", "garrison_road", "harrows_ford", "harrow_farms", "pinewatch", "silver_mine",
  ]);
  expect(knownAtStart(story).map(p => p.id)).toEqual([
    "northern_pass", "garrison_gate", "garrison_road", "harrows_ford", "harrow_farms",
  ]);
  expect(daysBetween(story, "northern_pass", "harrows_ford")).toBe(2);
  expect(daysBetween(story, "northern_pass", "garrison_gate")).toBe(1);
});

test("only gate and hold_defeat carry the party to the Garrison Gate", () => {
  expect(story.scenes.filter(isCarried).map(s => s.id).sort()).toEqual(["gate", "hold_defeat"]);
  for (const scene of story.scenes) {
    expect(scene.at).toBe(isCarried(scene) ? "garrison_gate" : "northern_pass");
  }
});

function withoutTravel({ place, known, visited, map, trips, day, ...rest }: SavedStory) {
  return rest;
}

test.each(original.scenes)("the reader shows the same lines in $id with places", scene => {
  const mode = scene.id === "hold_defeat" ? "easy" : "standard";
  let before = jumpToScene(original, scene.id, now, mode)!;
  let after = jumpToScene(story, scene.id, now, mode)!;
  expect(withoutTravel(after)).toEqual(withoutTravel(before));
  for (const line of scene.lines) {
    expect(currentLine(original, before)).toEqual(line);
    expect(currentLine(story, after)).toEqual(line);
    before = advance(original, before, now);
    after = advance(story, after, now);
    expect(withoutTravel(after)).toEqual(withoutTravel(before));
  }
});

test("a saved victory from before places reopens on its original line", () => {
  const reopened = checkStorySave(story, saved)!;
  expect(reopened).toMatchObject({ ...passLocation(), schema_version: "1.17", scene_id: saved.scene_id, line_index: saved.line_index });
  const scene = original.scenes.find(s => s.id === saved.scene_id)!;
  expect(currentLine(story, reopened)).toEqual(scene.lines[saved.line_index]);
});
