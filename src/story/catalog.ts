import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import index from "../../data/stories/index.json";
import { storySchema } from "./schema";

export const catalogStory = storySchema.refine(story => story.id !== "playtest",
  "The playtest id is reserved for test tools.");

const entries = z.array(z.strictObject({
  id: z.string().regex(/^[a-z0-9-]+$/),
  file: z.string().regex(/^[a-z0-9_]+\.json$/),
  title: z.string().min(1),
  description: z.string().min(1),
})).refine(items => new Set(items.map(item => item.id)).size === items.length,
  "Story ids must be unique.").parse(index);

export const stories = entries.map(entry => {
  const path = join(process.cwd(), "data", "stories", entry.file);
  const story = catalogStory.parse(JSON.parse(readFileSync(path, "utf8")));
  if (story.id !== entry.id || story.title !== entry.title || story.description !== entry.description) {
    throw new Error(`Story metadata differs from the index in ${entry.file}.`);
  }
  return story;
});
