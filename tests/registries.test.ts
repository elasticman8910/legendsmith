import { expect, test } from "vitest";
import {
  loadRegistries, mechanicsSchema, rosterSchema, vocabSchema,
} from "../src/translate/registries";

test("all three checked-in registries validate", () => {
  const { mechanics, roster, vocab } = loadRegistries();
  expect(mechanics.mechanics).toBeInstanceOf(Array);
  expect(roster.units).toBeInstanceOf(Array);
  expect(roster.units).toHaveLength(4);
  expect(vocab.actions).toContain("flee_battle");
  expect(vocab.factions).toEqual(["ally", "enemy"]);
  expect(vocab.environment_tags).toContain("narrow");
  expect(vocab.event_tags).toContain("critical_hit");
});

test("rejects unsupported versions", () => {
  expect(mechanicsSchema.safeParse({ schema_version: "2.0", mechanics: [] }).success).toBe(false);
});

test("rejects a unit missing its role", () => {
  const { roster } = loadRegistries();
  const invalid = { ...roster, units: [{ ...roster.units[0], role: undefined }] };
  expect(rosterSchema.safeParse(invalid).success).toBe(false);
});

test("rejects duplicate vocabulary entries", () => {
  const { vocab } = loadRegistries();
  const invalid = { ...vocab, behaviors: [...vocab.behaviors, vocab.behaviors[0]] };
  expect(vocabSchema.safeParse(invalid).success).toBe(false);
});

test.each([0, -1, 1.5])("rejects invalid roster stat %s", hp => {
  const { roster } = loadRegistries();
  roster.units[0].stats.hp = hp;
  expect(rosterSchema.safeParse(roster).success).toBe(false);
});

test.each(["actions", "factions", "environment_tags"])("requires %s", field => {
  const { vocab } = loadRegistries();
  expect(vocabSchema.safeParse({ ...vocab, [field]: undefined }).success).toBe(false);
});
