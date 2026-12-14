import { expect, test } from "vitest";
import {
  loadRegistries, mechanicsSchema, rosterSchema, vocabSchema,
} from "../src/translate/registries";

test("all three checked-in registries validate", () => {
  const { mechanics, roster, vocab } = loadRegistries();
  expect(mechanics.mechanics).toBeInstanceOf(Array);
  expect(roster.units).toBeInstanceOf(Array);
  expect(vocab.event_tags).toContain("critical_hit");
});

test("rejects unsupported versions", () => {
  expect(mechanicsSchema.safeParse({ schema_version: "2.0", mechanics: [] }).success).toBe(false);
});

test("rejects a unit missing its role", () => {
  const invalid = { schema_version: "1.0", units: [{ id: "test" }] };
  expect(rosterSchema.safeParse(invalid).success).toBe(false);
});

test("rejects duplicate vocabulary entries", () => {
  const { vocab } = loadRegistries();
  const invalid = { ...vocab, behaviors: [...vocab.behaviors, vocab.behaviors[0]] };
  expect(vocabSchema.safeParse(invalid).success).toBe(false);
});
