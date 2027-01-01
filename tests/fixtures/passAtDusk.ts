import { layout } from "../../src/story/mapLayout";
import input from "../../data/stories/the_pass_at_dusk.json";
import { storySchema } from "../../src/story/schema";

// Recreate the story before pictures and places for saves and tests that need the old validation rules.
export function passAtDusk18() {
  const { places, scenes, ...story } = input;
  return storySchema.parse({
    ...story, schema_version: "1.8",
    scenes: scenes.map(({ picture, at, carried, ...scene }) => scene),
  });
}

export function passLocation(place = "northern_pass") {
  return {
    place, known: ["northern_pass", "garrison_gate", "garrison_road", "harrows_ford", "harrow_farms"],
    visited: place === "northern_pass" ? [place] : ["northern_pass", place],
    map: layout(storySchema.parse(input)), trips: [],
  };
}
