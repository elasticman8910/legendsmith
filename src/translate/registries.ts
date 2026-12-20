import { z } from "zod";
import { skillRegistry, skillsById } from "./skillRegistry";
import mechanics from "../../data/mechanics_registry.json";
import roster from "../../data/unit_roster.json";
import vocab from "../../data/vocab.json";

const version = z.literal("1.0");
const label = z.string().trim().min(1);
const vocabulary = z.array(label).min(1).refine(
  entries => new Set(entries).size === entries.length,
  "Vocabulary entries must be unique",
);

export const mechanicsSchema = z.strictObject({
  schema_version: version,
  mechanics: z.array(z.strictObject({ id: label, description: label })),
});

const stat = z.int().positive();
export const statsSchema = z.strictObject({
  hp: stat,
  attack: stat,
  defense: stat,
  magic: z.int().nonnegative(),
  resistance: z.int().nonnegative(),
  speed: stat,
  move: stat,
  range: stat,
});

export const rosterSchema = z.strictObject({
  schema_version: z.literal("1.9"),
  units: z.array(z.strictObject({
    id: label, name: label, role: label, stats: statsSchema,
    training: z.enum(["hp", "attack", "magic", "defense", "resistance", "speed"]).optional(),
    body_hp: z.int().nonnegative().optional(),
    attack_type: z.enum(["physical", "magic"]).optional(),
    skills: z.array(label.refine(id => skillsById.has(id), "Unknown skill"))
      .refine(ids => new Set(ids).size === ids.length, "Duplicate skill"),
  }).refine(unit => (unit.training === undefined) === (unit.body_hp === undefined),
    "Training and body_hp must be supplied together"))
    .refine(list => new Set(list.map(unit => unit.id)).size === list.length, "Duplicate roster id"),
});

export const vocabSchema = z.strictObject({
  schema_version: version,
  dispositions: vocabulary,
  behaviors: vocabulary,
  objective_types: vocabulary,
  trigger_conditions: vocabulary,
  actions: vocabulary,
  factions: vocabulary,
  environment_tags: vocabulary,
  expressions: vocabulary,
  event_tags: vocabulary,
});

export function loadRegistries() {
  return {
    skills: skillRegistry,
    mechanics: mechanicsSchema.parse(mechanics),
    roster: rosterSchema.parse(roster),
    vocab: vocabSchema.parse(vocab),
  };
}
