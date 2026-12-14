import { z } from "zod";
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

export const rosterSchema = z.strictObject({
  schema_version: version,
  units: z.array(z.strictObject({ id: label, role: label })),
});

export const vocabSchema = z.strictObject({
  schema_version: version,
  dispositions: vocabulary,
  behaviors: vocabulary,
  condition_types: vocabulary,
  event_tags: vocabulary,
});

export function loadRegistries() {
  return {
    mechanics: mechanicsSchema.parse(mechanics),
    roster: rosterSchema.parse(roster),
    vocab: vocabSchema.parse(vocab),
  };
}
