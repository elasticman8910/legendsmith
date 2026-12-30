import { memberProgress } from "./progress";
import { modeSchema } from "../translate/mode";
import { setupSchema } from "../translate/storyField";
import { ids, partySchema } from "./party";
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
const result = battleRecord.extend({
  turns: z.int().positive().nullable(), fallen: ids,
}).refine(record => record.turns !== null || !record.fallen.length);
const castSave = pinnedSave.extend({ schema_version: z.literal("1.4"), battles: z.array(result) });
const bagSave = castSave.extend({ schema_version: z.literal("1.5"), bag: bagSchema });
const partySave = bagSave.extend({
  schema_version: z.literal("1.6"),
  // Only a legacy story without a cast may replay with an empty party.
  party: z.union([partySchema, z.tuple([])]),
  battles: z.array(result.safeExtend({ lineup: ids.max(8) })),
});

const setupSave = partySave.extend({
  schema_version: z.literal("1.7"),
  setups: z.array(z.strictObject({
    character: text, setup: setupSchema,
    loadouts: z.array(z.strictObject({ name: text, setup: setupSchema })),
  })).refine(rows => new Set(rows.map(row => row.character)).size === rows.length, "Duplicate character setup."),
});

const modeSave = setupSave.extend({
  schema_version: z.literal("1.8"), mode: modeSchema,
  battles: z.array(battleRecord.extend({
    turns: z.int().positive().nullable(), lineup: ids.max(8), down: ids, dead: ids,
  }).refine(r => r.turns !== null || !(r.down.length || r.dead.length))
    .refine(r => !r.down.some(id => r.dead.includes(id)))),
});

const currentSave = modeSave.extend({
  schema_version: z.literal("1.9"),
  progress: z.array(memberProgress).refine(rows => new Set(rows.map(r => r.character)).size === rows.length),
}).refine(save => save.party.every(m => save.progress.some(r => r.character === m.character)));

export const saveSchema = z.discriminatedUnion("schema_version", [
  z.strictObject({ ...progress, schema_version: z.literal("1.0") }),
  z.strictObject({ ...progress, schema_version: z.literal("1.1"), battles: z.array(battleRecord) }),
  previousSave, pinnedSave, castSave, bagSave, partySave, setupSave, modeSave, currentSave,
]);

export type SavedStory = z.infer<typeof currentSave>;
