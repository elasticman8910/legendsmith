import { bagSchema } from "../translate/itemRegistry";
import { z } from "zod";
import { memory } from "./noteSchema";
import { pinFields } from "./pins";

const text = z.string().trim().min(1);
const progress = {
  story_id: text, scene_id: text, line_index: z.int().nonnegative(),
  choices: z.array(z.strictObject({ scene_id: text, choice_id: text })),
  finished: z.boolean(), updated_at: z.iso.datetime(),
};

const battleRecord = z.strictObject({ scene_id: text, outcome: z.enum(["victory", "defeat"]) });
const previousSave = z.strictObject({
  ...progress, schema_version: z.literal("1.2"), battles: z.array(battleRecord), ...memory,
});
const pinnedSave = previousSave.extend({ schema_version: z.literal("1.3"), ...pinFields });
const castSave = pinnedSave.extend({
  schema_version: z.literal("1.4"),
  battles: z.array(battleRecord.extend({
    turns: z.int().positive().nullable(),
    fallen: z.array(text).refine(ids => new Set(ids).size === ids.length),
  }).refine(record => record.turns !== null || !record.fallen.length)),
});

const currentSave = castSave.extend({ schema_version: z.literal("1.5"), bag: bagSchema });

export const saveSchema = z.discriminatedUnion("schema_version", [
  z.strictObject({ ...progress, schema_version: z.literal("1.0") }),
  z.strictObject({ ...progress, schema_version: z.literal("1.1"), battles: z.array(battleRecord) }),
  previousSave, pinnedSave, castSave, currentSave,
]);

export type SavedStory = z.infer<typeof currentSave>;
