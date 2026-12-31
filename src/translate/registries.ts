import { growingStats, validFocus } from "../engine/core/focus";
import { z } from "zod";
import { isPassive, skillRules, skillsById } from "./skillRegistry";
import mechanics from "../../data/mechanics_registry.json";
import { equipmentList, weaponList, weaponRegistry } from "./weapons";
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

export const focusSchema = z.array(z.enum(growingStats)).refine(validFocus, "Choose one or two distinct stats");

export const wildKind = z.enum(["wolf", "boar", "bear", "hawk", "spider"]);
const beastKind = z.enum([...wildKind.options, "horse"]);
export type BeastKind = z.infer<typeof beastKind>;
export type WildKind = z.infer<typeof wildKind>;

export const rosterSchema = z.strictObject({
  schema_version: z.literal("1.16"),
  beasts: z.array(z.strictObject({
    id: beastKind, flies: z.literal(true).optional(), name: label, stats: statsSchema,
    steps: z.array(z.strictObject({
      level: z.int().positive(), skills: z.array(label.refine(id => skillsById.has(id))).nonempty(),
    })).nonempty().refine(([first]) => first?.level === 1 && first.skills.length === 2 &&
      isPassive(skillsById.get(first.skills[0])?.effect.type ?? "") &&
      skillsById.get(first.skills[1])?.cooldown !== undefined, "Expected a passive and an ability"),
  }).refine(({id, steps}) => {
    const levels = id === "horse" ? [1] : [1, 13, 22];
    const ids = steps.flatMap(s => s.skills);
    return steps.length === levels.length && new Set(ids).size === ids.length &&
      steps.every((s, i) => s.level === levels[i] && (!i || s.skills.length === 1));
  }, "Invalid beast skill progression")).length(beastKind.options.length).refine(rows => new Set(rows.map(b => b.id)).size === rows.length, "Duplicate beast"),
  units: z.array(z.strictObject({
    id: label, name: label, role: label, stats: statsSchema,
    weapons: weaponList.optional(),
    equipment: equipmentList.optional(),
    focus: focusSchema.optional(),
    attack_type: z.enum(["physical", "magic"]).optional(),
    skills: z.array(label.refine(id => skillsById.has(id), "Unknown skill"))
      .refine(ids => new Set(ids).size === ids.length, "Duplicate skill"),
  }))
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
    weapons: weaponRegistry,
    skills: skillRules,
    mechanics: mechanicsSchema.parse(mechanics),
    roster: rosterSchema.parse(roster),
    vocab: vocabSchema.parse(vocab),
  };
}
