import { z } from "zod";
import data from "../../data/skills_registry.json";

const label = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const amount = z.int().positive();
export const supportEffect = z.union([
  z.strictObject({ type: z.literal("heal"), amount }),
  z.strictObject({ type: z.literal("revive"), fraction: z.number().positive().max(1) }),
]);
const area = z.discriminatedUnion("shape", [
  z.strictObject({ shape: z.literal("front") }),
  z.strictObject({ shape: z.literal("cross") }),
  z.strictObject({ shape: z.literal("radius"), size: z.int().positive() }),
]);
const skill = z.strictObject({
  id: label, name: label, description: label,
  range: z.int().nonnegative(),
  area: area.optional(),
  channel: z.strictObject({ turns: z.int().positive() }).optional(),
  max_range: z.int().nonnegative().optional(),
  end_turn: z.literal(true).optional(),
  push: z.literal(1).optional(),
  silence: z.literal(true).optional(),
  cooldown: z.int().nonnegative(),
  effect: z.union([
    z.strictObject({ type: z.literal("damage"), amount }),
    z.strictObject({ type: z.literal("damage"), bonus: z.int() }),
    z.strictObject({ type: z.literal("damage"), magic: z.literal(true), power: z.int().nonnegative() }),
    z.strictObject({ type: z.literal("damage"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("heal"), scale: z.literal("magic") }),
    z.strictObject({ type: z.literal("shield"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("recovery"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("stealth"), bonus: z.number().positive() }),
    supportEffect,
  ]),
}).refine(s => !s.area || s.effect.type === "damage", "Only damage skills can have an area")
  .refine(s => !s.channel || !!s.area, "Channeling needs an area")
  .refine(s => s.max_range === undefined || !!s.channel, "Maximum range requires a channel")
  .refine(s => !s.push || (!s.area && s.effect.type === "damage"), "Push requires single-target damage")
  .refine(s => !s.silence || (!s.area && s.effect.type === "damage"), "Silence requires single-target damage")
  .refine(s => s.area?.shape !== "front" || (s.range === 1 && !s.channel),
    "A front area requires an instant skill with range 1")
  .refine(s => !!s.end_turn === (s.effect.type === "shield"), "Only shield is an end-of-turn choice")
  .refine(s => s.end_turn || s.effect.type === "recovery" || s.effect.type === "stealth"
    ? s.range === 0 : s.range > 0 || s.effect.type === "heal", "Invalid range for skill effect");

export type Skill = z.infer<typeof skill>;
export const skillsSchema = z.strictObject({
  schema_version: z.literal("1.7"),
  skills: z.array(skill).min(1).refine(list => new Set(list.map(s => s.id)).size === list.length,
    "Skill ids must be unique"),
});

export const skillRegistry = skillsSchema.parse(data);
export const skillsById = new Map(skillRegistry.skills.map(skill => [skill.id, skill]));
