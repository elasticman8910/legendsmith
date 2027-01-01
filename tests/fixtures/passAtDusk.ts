import input from "../../data/stories/the_pass_at_dusk.json";
import { storySchema } from "../../src/story/schema";

// Recreate the pre-picture story for saves and tests that need the old validation rules.
export function passAtDusk18() {
  return storySchema.parse({
    ...input, schema_version: "1.8", scenes: input.scenes.map(({ picture, ...scene }) => scene),
  });
}
