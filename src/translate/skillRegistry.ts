import { z } from "zod";
import data from "../../data/skills_registry.json";

const label = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const amount = z.int().positive();
export const supportEffect = z.union([
  z.strictObject({ type: z.literal("heal"), amount }),
  z.strictObject({ type: z.literal("revive"), fraction: z.number().positive().max(1) }),
]);
const area = z.discriminatedUnion("shape", [
  z.strictObject({ shape: z.literal("cross") }),
  z.strictObject({ shape: z.literal("radius"), size: z.int().positive() }),
]);
const skill = z.strictObject({
  id: label, name: label, description: label,
  range: z.int().nonnegative(),
  area: area.optional(),
  cooldown: z.int().nonnegative(),
  effect: z.union([
    z.strictObject({ type: z.literal("damage"), amount }),
    z.strictObject({ type: z.literal("damage"), bonus: amount }),
    supportEffect,
  ]),
}).refine(s => !s.area || s.effect.type === "damage", "Only damage skills can have an area")
  .refine(s => s.range > 0 || s.effect.type === "heal", "Only healing can have range zero");

export type Skill = z.infer<typeof skill>;
export const skillsSchema = z.strictObject({
  schema_version: z.literal("1.1"),
  skills: z.array(skill).min(1).refine(list => new Set(list.map(s => s.id)).size === list.length,
    "Skill ids must be unique"),
});

export const skillRegistry = skillsSchema.parse(data);
export const skillsById = new Map(skillRegistry.skills.map(skill => [skill.id, skill]));
