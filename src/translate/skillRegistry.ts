import { z } from "zod";
import { presentationSchema, fallback } from "./presentation";
import { weaponId } from "./weapons";
import data from "../../data/skills_registry.json";

const label = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const amount = z.int().positive();
export const supportEffect = z.union([
  z.strictObject({ type: z.literal("heal"), amount }),
  z.strictObject({ type: z.literal("revive"), fraction: z.number().positive().max(1) }),
]);
const area = z.discriminatedUnion("shape", [
  z.strictObject({ shape: z.literal("path"), charge_weapon: weaponId }),
  z.strictObject({ shape: z.literal("front") }),
  z.strictObject({ shape: z.literal("cross") }),
  z.strictObject({ shape: z.literal("radius"), size: z.int().positive() }),
]);
const skill = z.strictObject({
  element: z.enum(["fire", "ice"]).optional(),
  contact: z.enum(["melee", "ranged"]).optional(),
  weapon: weaponId.optional(),
  id: label, name: label, description: label,
  range: z.int().nonnegative(),
  area: area.optional(),
  channel: z.union([
    z.strictObject({ turns: z.int().positive() }),
    z.strictObject({ opponent_turns: z.literal(true) }),
  ]).optional(),
  max_range: z.int().nonnegative().optional(),
  end_turn: z.literal(true).optional(),
  push: z.literal(1).optional(),
  guard: z.number().positive().max(1).optional(),
  sunder: z.literal(true).optional(),
  silence: z.literal(true).optional(),
  presentation: presentationSchema.catch(fallback).optional(),
  cooldown: z.int().nonnegative().optional(),
  effect: z.union([
    z.strictObject({ type: z.literal("damage"), current_hp: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("damage"), amount }),
    z.strictObject({ type: z.literal("damage"), bonus: z.int() }),
    z.strictObject({ type: z.literal("damage"), magic: z.literal(true), power: z.int().nonnegative(), multiplier: z.number().positive().optional() }),
    z.strictObject({ type: z.literal("damage"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("heal"), scale: z.literal("magic") }),
    z.strictObject({ type: z.literal("backstab"), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("fortify"), stat: z.literal("resistance").optional(), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("aegis"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("dispel") }),
    z.strictObject({ type: z.literal("ice_illusion") }),
    z.strictObject({ type: z.literal("elemental_shield") }),
    z.strictObject({ type: z.literal("confront") }),
    z.strictObject({ type: z.literal("shield"), hold: z.literal(true).optional(), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("recovery"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("stealth"), bonus: z.number().positive() }),
    supportEffect,
  ]),
}).refine(s => !s.area || s.effect.type === "damage", "Only damage skills can have an area")
  .refine(s => s.effect.type !== "aegis" || s.range === 1, "Aegis requires range 1")
  .refine(s => !s.guard || (s.effect.type === "damage" && "bonus" in s.effect && !s.area && s.range === 1),
    "Guarding requires an adjacent physical strike")
  .refine(s => !s.sunder || (s.effect.type === "damage" && "bonus" in s.effect && !s.area && s.range === 1),
    "Sunder needs an adjacent physical strike")
  .refine(s => s.area?.shape !== "path" ||
    (!s.channel && s.contact === "ranged" && "magic" in s.effect), "Paths require instant ranged magic")
  .refine(s => !s.channel || !!s.area, "Channeling needs an area")
  .refine(s => s.max_range === undefined || !!s.channel, "Maximum range requires a channel")
  .refine(s => !s.push || (!s.area && s.effect.type === "damage"), "Push requires single-target damage")
  .refine(s => !s.silence || (!s.area && s.effect.type === "damage"), "Silence requires single-target damage")
  .refine(s => s.area?.shape !== "front" || (s.range === 1 && !s.channel),
    "A front area requires an instant skill with range 1")
  .refine(s => !!s.end_turn === (s.effect.type === "shield" || s.effect.type === "confront"), "Invalid end-of-turn choice")
  .refine(s => (s.effect.type === "backstab") === (s.cooldown === undefined), "Only passive skills omit cooldown")
  .refine(s => s.end_turn || s.effect.type === "ice_illusion" || s.effect.type === "elemental_shield" || s.effect.type === "backstab" || s.effect.type === "fortify" || s.effect.type === "recovery" || s.effect.type === "stealth"
    ? s.range === 0 : s.range > 0 || s.effect.type === "heal", "Invalid range for skill effect");

export type Skill = z.infer<typeof skill>;
export const skillsSchema = z.strictObject({
  schema_version: z.enum(["1.8", "1.9", "1.10", "1.11", "1.12", "1.13", "1.14", "1.15", "1.16", "1.17", "1.18"]),
  skills: z.array(skill).min(1).refine(list => new Set(list.map(s => s.id)).size === list.length,
    "Skill ids must be unique"),
}).refine(data => !["1.15", "1.16", "1.17", "1.18"].includes(data.schema_version) ||
  data.skills.every(s => s.effect.type !== "damage" || s.contact), "Damage skills need contact");

export const skillRegistry = skillsSchema.safeExtend({ schema_version: z.literal("1.18") }).parse(data);
export const presentations = new Map(skillRegistry.skills.map(s => [s.id, s.presentation ?? fallback]));

// Battle state and the rules registry keep the 1.8 contract without visual metadata.
export const skillRules = {
  schema_version: "1.8",
  skills: skillRegistry.skills.map(({ presentation, ...rules }) => rules),
};
export const skillsById = new Map<string, Skill>(skillRules.skills.map(skill => [skill.id, skill]));
