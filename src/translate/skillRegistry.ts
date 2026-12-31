import { z } from "zod";
import { presentationSchema, fallback } from "./presentation";
import { equipmentById, gearList, weaponId, weaponsById, type Weapon } from "./weapons";
import data from "../../data/skills_registry.json";

const label = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const amount = z.int().positive();
export const supportEffect = z.union([
  z.strictObject({ type: z.literal("heal"), amount }),
  z.strictObject({ type: z.literal("revive"), fraction: z.number().positive().max(1) }),
]);
const spin = z.strictObject({ fraction: z.number().positive().max(1), description: label });
const area = z.discriminatedUnion("shape", [
  z.strictObject({ shape: z.literal("whirlwind"), sword: spin, lance: spin }),
  z.strictObject({ shape: z.literal("blink") }),
  z.strictObject({ shape: z.literal("rush"), shove: z.number().positive().max(1) }),
  z.strictObject({ shape: z.literal("pounce"), bonus: z.number().positive() }),
  z.strictObject({ shape: z.literal("ride_through") }),
  z.strictObject({ shape: z.literal("charge"), bonus: z.number().nonnegative(), sword: label.optional(), push: z.literal(true).optional() }),
  z.strictObject({ shape: z.literal("charged"), multiplier: z.number().positive() }),
  z.strictObject({ shape: z.literal("volley"), multiplier: z.number().positive() }),
  z.strictObject({ shape: z.literal("path"), charge_weapon: weaponId }),
  z.strictObject({
    shape: z.literal("wall"),
    strike: z.strictObject({ weapon: weaponId, description: label }).optional(),
    enclosure: z.strictObject({ width: z.literal(5), depth: z.literal(3) }).optional(),
  }),
  z.strictObject({ shape: z.literal("smite"), staff_description: label }),
  z.strictObject({ shape: z.literal("front") }),
  z.strictObject({ shape: z.literal("line"), size: z.int().positive(), chain: z.literal(true).optional() }),
  z.strictObject({ shape: z.literal("adjacent") }),
  z.strictObject({ shape: z.literal("square"), staff_reach: z.literal(true).optional() }),
  z.strictObject({ shape: z.literal("spike"), staff_reach: z.literal(true).optional() }),
  z.strictObject({ shape: z.literal("cross"), staff_reach: z.literal(true).optional() }),
  z.strictObject({ shape: z.literal("radius"), size: z.int().positive() }),
]);
const skill = z.strictObject({
  element: z.enum(["fire", "ice", "lightning", "earth"]).optional(),
  contact: z.enum(["melee", "ranged"]).optional(),
  weapon: weaponId.optional(), // Legacy single-weapon requirement.
  requires: gearList.optional(),
  cannot_use_with: gearList.optional(),
  infusion: z.strictObject({ element: z.enum(["fire", "ice"]), percent: z.int().positive() }).optional(),
  id: label, name: label, description: label,
  range: z.int().nonnegative(),
  area: area.optional(),
  channel: z.union([
    z.strictObject({ turns: z.int().positive() }),
    z.strictObject({ opponent_turns: z.literal(true), fixed: z.int().positive().optional() }),
  ]).optional(),
  max_range: z.int().nonnegative().optional(),
  end_turn: z.literal(true).optional(),
  push: z.literal(1).optional(),
  guard: z.number().positive().max(1).optional(),
  break_guard: z.literal(true).optional(),
  judgment: z.literal(true).optional(),
  condemn: z.strictObject({ bonus: z.number().positive(), limit: amount }).optional(),
  reckless: z.strictObject({ bonus: z.number().positive(), cost: z.number().positive().max(1), again: z.number().positive().max(1) }).optional(),
  drain: z.number().positive().max(1).optional(),
  pierce: z.strictObject({ cut: z.number().positive().max(1), cap: z.number().positive().max(1) }).optional(),
  ordinary_hit: z.literal(true).optional(),
  dive: z.literal(true).optional(),
  pin: z.literal(true).optional(),
  sunder: z.literal(true).optional(),
  silence: z.literal(true).optional(),
  presentation: presentationSchema.catch(fallback).optional(),
  summoner_cost: z.number().positive().lt(1).optional(),
  cleanse: z.literal(true).optional(),
  sacrifice: z.literal(true).optional(),
  chill: z.literal(1).optional(),
  cooldown: z.int().nonnegative().optional(),
  effect: z.union([
    z.strictObject({ type: z.literal("damage"), current_hp: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("damage"), amount }),
    z.strictObject({ type: z.literal("damage"), bonus: z.int() }),
    z.strictObject({ type: z.literal("damage"), magic: z.literal(true), power: z.int().nonnegative(), multiplier: z.number().positive().optional() }),
    z.strictObject({ type: z.literal("damage"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("heal"), scale: z.literal("magic") }),
    z.strictObject({ type: z.literal("purify"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("tether"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("chill"), stacks: z.int().min(1).max(3) }),
    z.strictObject({ type: z.literal("devotion"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("arcane_edge"), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("focus"), bonus: z.number().positive(), solo: z.number().positive() }),
    z.strictObject({ type: z.literal("blessing"), reach: z.int().positive() }),
    z.strictObject({ type: z.enum(["stalwart", "hex", "challenge", "prayer"]) }),
    z.strictObject({ type: z.literal("executioner"), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("vanish") }),
    z.strictObject({ type: z.literal("composure"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("fleet"), move: amount }),
    z.strictObject({ type: z.literal("keen_eyes"), radius: amount }),
    z.strictObject({ type: z.literal("tamer"), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("lifeshare"), cost: z.number().positive().lt(1) }),
    z.strictObject({ type: z.literal("companion") }),
    z.strictObject({ type: z.literal("fury"), bonus: z.number().positive() }),
    z.strictObject({ type: z.enum(["lurk", "web", "harry", "thick_skull"]) }),
    z.strictObject({ type: z.literal("thick_hide") }),
    z.strictObject({ type: z.literal("horsemanship") }),
    z.strictObject({ type: z.literal("rend") }),
    z.strictObject({ type: z.literal("steady_aim"), bonus: z.number().positive(), cap: z.number().positive() }),
    z.strictObject({ type: z.literal("chill_step") }),
    z.strictObject({ type: z.literal("bloodrage"), cap: z.number().positive() }),
    z.strictObject({ type: z.literal("lifelink") }),
    z.strictObject({ type: z.literal("wellspring"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("sacrifice"), cost: z.number().positive().lt(1) }),
    z.strictObject({ type: z.literal("haste"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("quickening"), amount }),
    z.strictObject({ type: z.literal("time_slip") }),
    z.strictObject({ type: z.literal("spell_ward") }),
    z.strictObject({ type: z.literal("pack_tactics"), bonus: z.number().positive() }),
    z.strictObject({ type: z.enum(["rampage", "venom"]), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("stoop"), reach: z.int().positive(), minimum: z.int().positive(), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("howl"), radius: z.int().positive(), fraction: z.number().positive() }),
    z.strictObject({ type: z.literal("brood"), count: z.int().positive(), fraction: z.number().positive(), leash: z.int().positive() }),
    z.strictObject({ type: z.literal("hold_fast") }),
    z.strictObject({ type: z.literal("retaliate"), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("backstab"), bonus: z.number().positive() }),
    z.strictObject({ type: z.literal("fortify"), stat: z.literal("resistance").optional(), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("aegis"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("dispel") }),
    z.strictObject({
      type: z.literal("summon"), elements: z.tuple([z.literal("fire"), z.literal("ice"), z.literal("lightning"), z.literal("earth")]),
      cost: z.number().positive().lt(1), leash: amount, attack_range: amount,
    }),
    z.strictObject({ type: z.literal("ice_illusion") }),
    z.strictObject({ type: z.literal("rune_mastery"), fraction: z.number().positive() }),
    z.strictObject({ type: z.literal("elemental_shield"), mastered: z.string().min(1) }),
    z.strictObject({ type: z.literal("confront") }),
    z.strictObject({ type: z.literal("shield"), hold: z.literal(true).optional(), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("recovery"), fraction: z.number().positive().max(1) }),
    z.strictObject({ type: z.literal("stealth"), bonus: z.number().positive() }),
    supportEffect,
  ]),
}).refine(s => !(s.weapon && s.requires), "Use one form of equipment requirement")
  .refine(s => !s.area || s.effect.type === "damage" || s.effect.type === "chill" ||
    s.effect.type === "prayer" || s.effect.type === "challenge", "Invalid area effect")
  .refine(s => s.effect.type !== "prayer" || (s.area?.shape === "radius" && s.channel && "fixed" in s.channel && s.channel.fixed === 4), "Prayer needs a fixed countdown and radius")
  .refine(s => s.effect.type !== "challenge" || (s.area?.shape === "radius" && !s.channel), "Challenge needs an instant radius")
  .refine(s => !(s.effect.type === "aegis" || s.effect.type === "summon") || s.range === 1, "Requires range 1")
  .refine(s => !(s.dive || s.ordinary_hit) || (!s.area && !s.channel && s.effect.type === "damage" && "bonus" in s.effect), "An ordinary strike needs a physical hit")
  .refine(s => s.area?.shape !== "whirlwind" || (!s.channel && s.contact === "melee" &&
    s.effect.type === "damage" && "fraction" in s.effect), "Whirlwind requires a physical weapon share")
  .refine(s => s.area?.shape !== "blink" || (!s.channel && s.contact === "melee" &&
    s.effect.type === "damage" && "bonus" in s.effect), "Blink requires an ordinary melee strike")
  .refine(s => s.area?.shape !== "rush" || (!s.channel && s.contact === "melee" &&
    s.effect.type === "damage" && "current_hp" in s.effect), "Rush requires a current HP finish")
  .refine(s => s.area?.shape !== "pounce" || (s.range === 2 && !s.channel && s.contact === "melee" &&
    s.effect.type === "damage" && "bonus" in s.effect), "Pounce needs an instant two-square leap")
  .refine(s => s.area?.shape !== "ride_through" || (!s.channel && s.contact === "melee" &&
    s.effect.type === "damage" && "fraction" in s.effect), "Ride Through needs an instant physical strike")
  .refine(s => s.area?.shape !== "smite" || (s.silence && s.range === 2 && !s.channel &&
    s.effect.type === "damage" && "bonus" in s.effect), "Smite needs an instant two-square silencing strike")
  .refine(s => !(s.condemn || s.reckless || s.drain) ||
    (s.effect.type === "damage" && "bonus" in s.effect && !s.area && s.range === 1 &&
      [s.condemn, s.reckless, s.drain].filter(Boolean).length === 1), "Expected one weapon strike")
  .refine(s => !s.judgment || (s.effect.type === "damage" && !s.area && !s.channel), "Judgment needs one direct hit")
  .refine(s => !(s.pin || s.break_guard) || (s.effect.type === "damage" && s.contact === "melee" &&
    !s.area && s.range === 1 && !(s.pin && s.break_guard)), "Requires one adjacent melee hit")
  .refine(s => !s.guard || (s.effect.type === "damage" && "bonus" in s.effect && !s.area && s.range === 1),
    "Guarding requires an adjacent physical strike")
  .refine(s => !s.sunder || (s.effect.type === "damage" && "bonus" in s.effect && !s.area && s.range === 1),
    "Sunder needs an adjacent physical strike")
  .refine(s => s.area?.shape !== "path" ||
    (!s.channel && s.contact === "ranged" && "magic" in s.effect), "Paths require instant ranged magic")
  .refine(s => !s.area || !("multiplier" in s.area) || ("bonus" in s.effect &&
    (s.area.shape === "charged" ? s.channel && "opponent_turns" in s.channel : !s.channel)),
    "Ranger strikes need physical damage and only Charged Shot uses a countdown")
  .refine(s => !s.channel || !!s.area, "Channeling needs an area")
  .refine(s => s.max_range === undefined || !!s.channel, "Maximum range requires a channel")
  .refine(s => !s.push || (!s.area && s.effect.type === "damage"), "Push requires single-target damage")
  .refine(s => !s.silence || s.area?.shape === "smite" || (!s.area && s.effect.type === "damage"), "Silence requires Smite or single-target damage")
  .refine(s => s.area?.shape !== "wall" || (s.element === "earth" && "magic" in s.effect && !s.channel &&
    (s.area.strike ? !s.summoner_cost && !s.area.enclosure :
      s.range === 1 && s.summoner_cost === (s.area.enclosure ? 0.2 : 0.1))), "Walls need an instant Earth spell")
  .refine(s => s.area?.shape !== "front" || (s.range === 1 && !s.channel),
    "A front area requires an instant skill with range 1")
  .refine(s => !!s.end_turn === (s.effect.type === "shield" || s.effect.type === "confront"), "Invalid end-of-turn choice")
  .refine(s => !s.chill || (s.area?.shape === "spike" && s.element === "ice"), "Only ice spikes add chill")
  .refine(s => s.area?.shape !== "spike" || !s.area.staff_reach || (s.channel && "opponent_turns" in s.channel
    && s.chill && s.contact === "ranged" && "magic" in s.effect), "Staff spikes require a counted ice spell")
  .refine(s => !!s.cleanse === (s.area?.shape === "square" && !!s.area.staff_reach) &&
    (!s.cleanse || (s.element === "fire" && s.contact === "ranged" && "magic" in s.effect &&
      s.channel && "opponent_turns" in s.channel)), "Cleansing requires a counted Fire square")
  .refine(s => (s.effect.type === "chill") === (s.area?.shape === "square" && !s.area.staff_reach),
    "Chill requires a centred square")
  .refine(s => s.area?.shape !== "line" || !s.area.chain || (s.summoner_cost && s.area.size === 4),
    "Branching lines are four-square creature spells")
  .refine(s => s.area?.shape !== "line" || (s.range === 1 && !s.channel && s.element === "lightning" &&
    s.contact === "ranged" && "magic" in s.effect), "Lightning lines use one adjacent direction")
  .refine(s => s.area?.shape === "line" || !!s.summoner_cost === (!!s.sacrifice || s.effect.type === "chill" ||
    (s.area?.shape === "wall" && !s.area.strike) ||
    s.area?.shape === "adjacent" || (s.area?.shape === "spike" && !s.area.staff_reach)),
    "Creature spells require a Summoner HP cost")
  .refine(s => !s.summoner_cost || (!s.channel && (s.effect.type === "chill" ? s.element === "ice" && !s.sacrifice :
    s.contact === "ranged" && "magic" in s.effect && (s.sacrifice ? s.area?.shape === "radius" && s.element === "fire"
      : s.area?.shape === "wall" ? s.element === "earth"
      : s.area?.shape === "line" ? s.element === "lightning"
      : s.area?.shape === "adjacent" ? s.element === "fire" : s.element === "ice" && s.range === 1))),
    "Creature spells require the matching element and area")
  .refine(s => (isPassive(s.effect.type) || s.effect.type === "summon" || !!s.summoner_cost) === (s.cooldown === undefined),
    "Only passives, Summon and creature spells omit cooldown")
  .refine(s => s.effect.type === "prayer" || s.effect.type === "challenge" || s.effect.type === "howl" || s.sacrifice || s.effect.type === "sacrifice" || s.effect.type === "chill" || s.area?.shape === "adjacent" || s.end_turn || s.effect.type === "ice_illusion" || s.effect.type === "elemental_shield" || isPassive(s.effect.type) || s.effect.type === "fortify" || s.effect.type === "recovery" || s.effect.type === "stealth"
    ? s.range === 0 : s.range > 0 || s.effect.type === "heal", "Invalid range for skill effect");

export function isPassive(type: string): type is "pack_tactics" | "thick_skull" | "rampage" | "harry" | "stoop" | "venom" | "lurk" | "fury" | "focus" | "stalwart" | "blessing" | "executioner" | "vanish" | "composure" | "fleet" | "keen_eyes" | "tamer" | "companion" | "thick_hide" | "horsemanship" | "rend" | "steady_aim" | "wellspring" | "quickening" | "spell_ward" | "bloodrage" | "rune_mastery" | "purify" | "tether" | "arcane_edge" | "chill_step" | "devotion" | "backstab" | "retaliate" | "hold_fast" {
  return type === "pack_tactics" || type === "thick_skull" || type === "rampage" || type === "harry" || type === "stoop" || type === "venom" || type === "lurk" || type === "fury" || type === "focus" || type === "stalwart" || type === "blessing" || type === "executioner" || type === "vanish" || type === "composure" || type === "fleet" || type === "keen_eyes" || type === "tamer" || type === "companion" || type === "thick_hide" || type === "horsemanship" || type === "rend" || type === "steady_aim" || type === "wellspring" || type === "quickening" || type === "spell_ward" || type === "bloodrage" || type === "rune_mastery" || type === "purify" || type === "tether" || type === "arcane_edge" || type === "chill_step" || type === "devotion" || type === "backstab" || type === "retaliate" || type === "hold_fast";
}

export type Skill = z.infer<typeof skill>;
export const skillsSchema = z.strictObject({
  schema_version: z.enum(["1.8", "1.9", "1.10", "1.11", "1.12", "1.13", "1.14", "1.15", "1.16", "1.17", "1.18", "1.19", "1.20", "1.21", "1.22", "1.23", "1.24", "1.25", "1.26", "1.27", "1.28", "1.29", "1.30", "1.31", "1.32", "1.33", "1.34", "1.35", "1.36", "1.37", "1.38", "1.39", "1.40", "1.41", "1.42"]),
  skills: z.array(skill).min(1).refine(list => new Set(list.map(s => s.id)).size === list.length,
    "Skill ids must be unique"),
}).refine(data => !["1.15", "1.16", "1.17", "1.18", "1.19", "1.20", "1.21", "1.22", "1.23", "1.24", "1.25", "1.26", "1.27", "1.28", "1.29", "1.30", "1.31", "1.32", "1.33", "1.34", "1.35", "1.36", "1.37", "1.38", "1.39", "1.40", "1.41", "1.42"].includes(data.schema_version) ||
  data.skills.every(s => s.effect.type !== "damage" || s.contact), "Damage skills need contact");

export function startingSpell(skill: Skill) {
  const area = skill.area;
  return !!skill.summoner_cost && ((area?.shape === "wall" && !area.enclosure) ||
    (area?.shape === "line" && !area.chain) || area?.shape === "spike" || area?.shape === "adjacent");
}

export const skillRegistry = skillsSchema.safeExtend({ schema_version: z.literal("1.42") })
  .refine(({ skills }) => ["fire", "ice", "lightning", "earth"].every(element =>
    skills.filter(s => startingSpell(s) && s.element === element).length === 1),
  "Each creature needs exactly one starting spell").parse(data);
export const presentations = new Map(skillRegistry.skills.map(s => [s.id, s.presentation ?? fallback]));

// Battle state and the rules registry keep the 1.8 contract without visual metadata.
export const skillRules = {
  schema_version: "1.8",
  skills: skillRegistry.skills.map(({ presentation, ...rules }) => rules),
};
export const skillsById = new Map<string, Skill>(skillRules.skills.map(skill => [skill.id, skill]));

export function requiredGear(skill: Skill) {
  return skill.requires ?? (skill.weapon ? [skill.weapon] : []);
}

export function gearReason(skill: Skill, weapon?: Weapon, equipment: string[] = []) {
  const has = (id: string) => weapon?.id === id || equipment.includes(id);
  const name = (id: string) => (weaponsById.get(id) ?? equipmentById.get(id))!.name.toLowerCase();
  const blocked = skill.cannot_use_with?.find(has);
  if (blocked) return "Cannot use with the " + name(blocked);
  const needs = requiredGear(skill);
  if (needs.length && !needs.some(has)) return "Needs the " + needs.map(name).join(" or ");
}

export function masteredSkill(skill: Skill, mastered: boolean) {
  return mastered && skill.effect.type === "elemental_shield"
    ? { ...skill, description: skill.effect.mastered } : skill;
}

export function classCanLearn(skill: Skill, options: string[], equipment: string[] = []) {
  const needs = requiredGear(skill);
  return !needs.length || needs.some(id => options.includes(id) || equipment.includes(id));
}

export function equippedSkills(learned: Skill[], weapon?: Weapon, equipment?: string[], options?: string[]) {
  // Legacy battles without loadouts keep the roster skills as written.
  if (!weapon && !equipment && !learned.some(s => s.judgment)) return { skills: learned };
  const skills: Skill[] = [];
  const unavailableSkills: Skill[] = [];
  for (const skill of learned) {
    if (options && !classCanLearn(skill, options, equipment)) continue;
    if (gearReason(skill, weapon, equipment)) unavailableSkills.push(skill);
    else if (skill.area?.shape === "whirlwind" && (weapon?.id === "sword" || weapon?.id === "lance")) {
      const form = skill.area[weapon.id];
      skills.push({ ...skill, description: form.description, effect: { type: "damage", fraction: form.fraction } });
    } else if (skill.area?.shape === "wall" && skill.area.strike && skill.area.strike.weapon === weapon?.id) {
      skills.push({ ...skill, range: 1, contact: "melee", description: skill.area.strike.description });
    } else if (skill.judgment && weapon) skills.push({
      ...skill, range: weapon.range, contact: weapon.contact,
    });
    else if (weapon && (skill.condemn || skill.area?.shape === "smite")) {
      const magic = weapon.attack_type === "magic";
      skills.push({ ...skill, contact: weapon.contact, range: skill.condemn ? weapon.range : skill.range,
        description: magic && skill.area?.shape === "smite" ? skill.area.staff_description : skill.description,
        effect: magic ? { type: "damage", magic: true, power: 0 } : skill.effect });
    } else skills.push(skill);
  }
  return { skills, ...(unavailableSkills.length > 0 && { unavailableSkills }) };
}
