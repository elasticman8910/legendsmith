import { goldSchema } from "./trade";
import { storytellerId, requestSchema } from "./storytellers";
import { gearSchema } from "../translate/gear";
import { wornSchema } from "./gear";
import { enemyShift } from "../translate/fixedBattle";
import { boardSchema } from "./quests";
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

const trainedSave = modeSave.extend({
  schema_version: z.literal("1.9"),
  progress: z.array(memberProgress).refine(rows => new Set(rows.map(r => r.character)).size === rows.length),
});

const positive = z.int().positive();
const questRecord = z.strictObject({
  quest: text, title: text, level: positive.max(40).optional(), day: positive, outcome: z.enum(["done","failed"]),
  lineup: ids.min(1).max(8), down: ids, dead: ids, scene_id: text,
  choices: z.int().nonnegative(), battles: positive,
}).refine(r => [...r.down,...r.dead].every(id => r.lineup.includes(id)) && !r.dead.some(id => r.down.includes(id)));
const boardSave = trainedSave.extend({
  schema_version: z.literal("1.10"), day: positive, quests: boardSchema, quest_log: z.array(questRecord),
}).refine(save => save.day === save.quest_log.length + 1 &&
  save.quest_log.every((q,i) => q.day === i + 1));

const telling = {
  told: z.literal(true).optional(), wounded: ids.optional(), words: text.max(500).optional(),
};
function validTelling(r: { told?: boolean; wounded?: string[]; words?: string; lineup: string[]; down: string[]; dead: string[] }) {
  if (!r.told) return r.wounded === undefined && r.words === undefined;
  return !r.wounded?.some(id => !r.lineup.includes(id) || r.down.includes(id) || r.dead.includes(id));
}
const rest = z.strictObject({
  character: text, fate: z.enum(["wounded","downed"]), left: positive.max(2), behind: z.literal(true).optional(),
}).refine(r => r.fate === "downed" || r.left === 1);
const storyModeSave = trainedSave.extend({
  schema_version: z.literal("1.11"), day: positive, quests: boardSchema,
  story_mode: z.boolean(), resting: z.array(rest), rest_days: z.array(positive),
  battles: z.array(battleRecord.extend({
    turns: positive.nullable(), lineup: ids.max(8), down: ids, dead: ids, ...telling,
  }).refine(validTelling).refine(r => !r.down.some(id => r.dead.includes(id)))
    .refine(r => r.told ? r.turns === null : r.turns !== null || !(r.down.length || r.dead.length))),
  quest_log: z.array(questRecord.safeExtend(telling).refine(validTelling)),
}).refine(validDays);

function validDays(save: { day: number; rest_days: number[]; quest_log: {day: number}[]; resting: {character:string}[]; trips?: {day:number; days:number}[] }) {
  const days = [...save.rest_days, ...save.quest_log.map(q => q.day)];
  const spans = [...days.map(day => ({ day, days: 1 })), ...save.trips ?? []].sort((a,b) => a.day - b.day);
  let next = 1;
  for (const span of spans) {
    if (span.day !== next) return false;
    next += span.days;
  }
  return next === save.day
    && save.quest_log.every((q,i) => !i || q.day > save.quest_log[i-1].day)
    && new Set(save.resting.map(r => r.character)).size === save.resting.length;
}

const options = {
  enemy_shift: enemyShift.refine(n => n !== 0).optional(),
  xp: z.enum(["none", "double"]).optional(),
};
const optionFields = {
  ...storyModeSave.shape, schema_version: z.literal("1.12"), mode_changed: z.boolean(),
  battles: z.array(storyModeSave.shape.battles.element.safeExtend(options)),
  quest_log: z.array(storyModeSave.shape.quest_log.element.safeExtend(options)),
};
function validOptions(save: Pick<z.infer<typeof optionsSaveBase>, 'story_mode' | 'battles' | 'quest_log'>) { return save.story_mode ||
  [...save.battles, ...save.quest_log].every(r => r.enemy_shift === undefined && r.xp === undefined); }

const optionsSaveBase = z.strictObject(optionFields);
const optionsSave = optionsSaveBase.refine(validDays).refine(validOptions);
const ownedSave = z.strictObject({
  ...optionFields,
  schema_version: z.literal("1.13"),
  gear: z.array(z.strictObject({ piece: z.string(), count: z.int().min(1).max(99) }))
    .refine(rows => new Set(rows.map(r => r.piece)).size === rows.length),
  setups: z.array(setupSave.shape.setups.element.extend({ worn: wornSchema.optional() }))
    .refine(rows => new Set(rows.map(r => r.character)).size === rows.length),
  quest_log: z.array(optionsSave.shape.quest_log.element.safeExtend({ piece: z.string().optional() })),
}).refine(validDays).refine(validOptions);

const slot = z.enum(["weapon","armor","first","second"]);
const savedGear = z.object({
  element: gearSchema.shape.armor.unwrap().shape.element.catch(undefined),
  accessories: z.array(gearSchema.shape.accessories.unwrap().element.shape.kind.nullable().catch(null))
    .transform(([a = null,b = null]) => [a, b === a ? null : b]),
});
const lockedSave = z.strictObject({ ...ownedSave.shape,
  schema_version: z.literal("1.14"),
  setups: z.array(ownedSave.shape.setups.element.extend({
    locked: z.array(slot.nullable().catch(null)).transform(keys => [...new Set(keys.filter(k => k !== null))]).optional().catch(undefined),
    loadouts: z.array(setupSave.shape.setups.element.shape.loadouts.element.extend({
      gear: savedGear.optional().catch(undefined),
    })),
  })).refine(rows => new Set(rows.map(r => r.character)).size === rows.length),
}).refine(validDays).refine(validOptions);

const chatSave = z.strictObject({
  ...lockedSave.shape, schema_version: z.literal("1.15"),
  storyteller: storytellerId.catch("dawn"),
  requests: z.array(requestSchema.nullable().catch(null)).catch([]).transform(rows => rows.filter(r => r !== null)),
  tried: text.optional().catch(undefined),
}).refine(validDays).refine(validOptions);

const travelSave = z.strictObject({
  ...chatSave.shape, schema_version: z.literal("1.16"),
  place: text.optional().catch(undefined),
  known: z.array(z.string()).optional().catch(undefined),
  visited: z.array(z.string()).optional().catch(undefined),
  map: z.array(z.object({ id: text, column: z.int().min(-1).max(1), row: z.int().min(-12).max(12) })
    .nullable().catch(null)).transform(rows => rows.filter(r => r !== null)).optional().catch(undefined),
  trips: z.array(z.strictObject({ day: positive, days: positive, to: z.string(), story: z.literal(true).optional() })).optional(),
}).refine(validDays).refine(validOptions);

const waitingSave = z.strictObject({
  ...travelSave.shape,
  schema_version: z.literal("1.17"),
  after: text.optional().catch(""),
  quest_log: z.array(travelSave.shape.quest_log.element.safeExtend({ before: z.literal(true).optional() })),
}).refine(validDays).refine(validOptions);

const encounter = z.strictObject({
  id: text, stopped: z.boolean().optional(), reveal: text.optional(),
  level: positive.max(40).optional(), size: positive.max(4).optional(),
});
const roadSave = z.strictObject({
  ...waitingSave.shape, schema_version: z.literal("1.18"),
  random_encounters: z.literal(true).optional().catch(undefined),
  trips: z.array(travelSave.shape.trips.unwrap().element.extend({
    sent: z.literal(true).optional().catch(undefined),
    encounter: encounter.optional().catch(undefined),
  })).optional(),
}).refine(validDays).refine(validOptions);

const currentSave = z.strictObject({
  ...roadSave.shape, schema_version: z.literal("1.19"), gold: goldSchema,
}).refine(validDays).refine(validOptions);

const versions = z.discriminatedUnion("schema_version", [
  z.strictObject({ ...progress, schema_version: z.literal("1.0") }),
  z.strictObject({ ...progress, schema_version: z.literal("1.1"), battles: z.array(battleRecord) }),
  previousSave, pinnedSave, castSave, bagSave, partySave, setupSave, modeSave, trainedSave, boardSave, storyModeSave, optionsSave, ownedSave, lockedSave, chatSave, travelSave, waitingSave, roadSave, currentSave,
]).refine(save => !("progress" in save) || save.party.every(m => save.progress.some(r => r.character === m.character)));

// Ignore fields from later versions in a pasted save. Old saves discover
// their places from the story route, even if a stale place ID was pasted.
export const saveSchema = z.preprocess(value => {
  if (!value || typeof value !== "object" || !("schema_version" in value) || value.schema_version === "1.19") return value;
  const old: Record<string, unknown> = { ...value };
  delete old.gold;
  if (old.schema_version === "1.18") return old;
  delete old.random_encounters;
  if (old.schema_version === "1.17") return old;
  delete old.after;
  if (old.schema_version === "1.16") return old;
  for (const field of ["place", "map", "known", "visited", "trips"]) delete old[field];
  if (old.schema_version === "1.15") return old;
  delete old.storyteller;
  delete old.requests;
  delete old.tried;
  return old;
},versions);

export type SavedStory = z.infer<typeof currentSave>;
