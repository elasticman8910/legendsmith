import { buildEncounter, encounterSchema } from "../translate/encounter";
import { battleLevel } from "../translate/fixedBattle";
import { canStartWith } from "../translate/storyField";
import { ids, rosterId, partySchema, type Party } from "./party";
import { validateEncounter, validateParties } from "./partyValidation";
import type { BattleConfig } from "../translate/battleConfig";
import { bagSchema } from "../translate/itemRegistry";
import { noteInput, recapInput, rememberEntry, validateNotes } from "./noteSchema";
import { z } from "zod";
import { loadBattle } from "../translate/battleIndex";
import vocab from "../../data/vocab.json";

const text = z.string().trim().min(1);
const pin = z.literal(true).optional();
const line = z.union([
  z.strictObject({ speaker: z.null(), text, pin }),
  z.strictObject({
    speaker: text, text, pin,
    expression: z.enum(vocab.expressions, { error: "A spoken line needs a known expression." }),
  }),
], { error: "Use narration without an expression or a speaker with a valid expression." });

const choice = z.strictObject({ id: text, text, goto: text });
const route = z.union([
  text,
  z.array(z.strictObject({ if_fallen: text.optional(), if_down: text.optional(), if_dead: text.optional(), goto: text })).min(1)
    .refine(entries => entries.every((entry, i) =>
      [entry.if_fallen, entry.if_down, entry.if_dead].filter(Boolean).length === (i < entries.length - 1 ? 1 : 0)),
      "Only the last battle exit must be unconditional."),
]);
const speech = z.strictObject({ speaker: text, expression: z.enum(vocab.expressions), text: text.max(140) });
const talk = z.strictObject({
  start: z.array(speech).max(6).optional(),
  during: z.array(z.strictObject({
    when: z.union([z.strictObject({ turn: z.int().min(2) }), z.strictObject({ hurt: text }), z.strictObject({ down: text })]),
    lines: z.array(speech).min(1).max(3),
  })).max(6).optional(),
  win: z.array(speech).max(4).optional(), loss: z.array(speech).max(4).optional(),
});
const battleInstruction = z.strictObject({
  type: z.literal("battle"), battle: text.optional(), encounter: encounterSchema.optional(), talk: talk.optional(),
  victory: route, defeat: route,
  level: battleLevel.optional(),
  lineup: z.strictObject({ max: z.int().min(1).max(8) }).optional(),
  guests: ids.optional(), required: ids.optional(),
  cast: z.record(text, text).optional(), chapter: z.int().positive().optional(),
});
const next = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("choices"),
    choices: z.array(choice).min(2, "Provide at least two choices.").max(4, "Provide at most four choices."),
  }),
  battleInstruction,
  z.strictObject({ type: z.literal("goto"), scene: text }),
  z.strictObject({ type: z.literal("end"), ending: text, recap: recapInput.optional() }),
]);

const legacyCast = new Map([
  ["hero", "unit_hero_swordsman"], ["knight", "unit_knight"],
  ["archer", "unit_militia_archer"], ["mage", "unit_mage"],
]);

// Keep the notes vocabulary intact. Only story recruits can specify starting gear.
const recruit = z.strictObject({ type:z.literal("recruit"), character:text, unit:rosterId, weapon:text })
  .refine(m => canStartWith(m.unit, m.weapon), "This recruit cannot start with that weapon.");
const scene = z.strictObject({
  remember: z.array(rememberEntry.or(recruit)).optional(),
  id: text, chapter: text, place: text, lines: z.array(line).min(1), next,
});

export const storySchema = z.strictObject({
  schema_version: z.enum(["1.0", "1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9"]),
  party: partySchema.optional(),
  bag: bagSchema.optional(),
  notes: z.array(noteInput).optional(),
  id: text, title: text, description: text,
  characters: z.array(z.strictObject({ id: text, name: text })),
  start: text, scenes: z.array(scene).min(1),
}).superRefine((story, ctx) => {
  function report(message: string) {
    ctx.addIssue({ code: "custom", message });
  }
  const split = story.schema_version === "1.8" || story.schema_version === "1.9";
  const scaled = story.schema_version === "1.7" || split;
  const modern = story.schema_version === "1.6" || scaled;
  if (!scaled && (story.party?.some(m => m.weapon) || story.scenes.some(s =>
    (s.next.type === "battle" && s.next.level !== undefined) || s.remember?.some(e => "weapon" in e)))) {
    report("A battle level or starting weapon requires story version 1.7.");
  }
  const encounters = new Map<string, BattleConfig>();
  if (!modern && (story.party || story.scenes.some(s => s.remember?.some(e =>
    e.type === "leave" || e.type === "recruit")))) report("Party changes require version 1.6.");
  if (!modern && story.schema_version !== "1.5" && (story.bag || story.scenes.some(scene =>
    scene.remember?.some(entry => entry.type === "give")))) report("Bags and gifts require version 1.5.");
  const speakers = new Set(story.characters.map(c => c.id));
  if (speakers.size !== story.characters.length) report("Duplicate character id.");
  const scenes = new Map(story.scenes.map(s => [s.id, s]));
  if (scenes.size !== story.scenes.length) report("Duplicate scene id.");
  if (!scenes.has(story.start)) report(`Unknown start scene ${story.start}.`);
  const ids = new Set<string>();
  const exits = new Map<string, string[]>();
  for (const { id, lines, next } of story.scenes) {
    for (const { speaker, pin } of lines) {
      if (pin && !["1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "1.9"].includes(story.schema_version)) report("Pinned lines require story version 1.3.");
      if (speaker && !speakers.has(speaker)) report(`Unknown speaker ${speaker} in ${id}.`);
    }
    const targets: string[] = [];
    if (next.type === "battle") {
      if (story.schema_version === "1.0") report("Battle scenes require story version 1.1.");
      if (!!next.battle === !!next.encounter) report("Choose exactly one battle or encounter in " + id + ".");
      if ((next.encounter || next.talk) && story.schema_version !== "1.9") report("Encounters and talk require version 1.9.");
      const source = next.battle && loadBattle(next.battle) || undefined;
      let config = source?.result.ok ? source.result.config : undefined;
      if (next.encounter) {
        if (next.guests) report("Guests belong inside the encounter.");
        if (!next.level) report("An encounter needs a level.");
        else try {
          config = buildEncounter(next.encounter, next.level, next.lineup?.max ?? 4, id, story.characters).config;
        } catch (error) {
          report("Invalid encounter in " + id + ". " + String(error));
        }
      } else if (!config) report(`Unknown battle ${next.battle} in ${id}.`);
      if (scaled && (source?.retired || (config && config.schema_version !== "1.4"))) {
        report("This battle is not ready for stories yet.");
      }
      if (modern) {
        if (next.cast) report("Replace cast with a party in version 1.6.");
        if (!next.chapter) report("A party battle requires a chapter.");
        if (config) {
          encounters.set(id, config);
          validateEncounter(next, config, speakers, report);
        }
      } else if (next.lineup || next.required || next.guests) report("Lineups require version 1.6.");
      const cast = Object.entries(next.cast ?? {});
      if (cast.length && !next.chapter) report("A battle cast requires a chapter.");
      if (!["1.4", "1.5", "1.6", "1.7", "1.8", "1.9"].includes(story.schema_version) && (next.cast || next.chapter ||
          Array.isArray(next.victory) || Array.isArray(next.defeat))) report("Battle casts and branches require 1.4.");
      for (const [unit, character] of cast) {
        if (!legacyCast.has(unit)) report(`Cast unit ${unit} must be an ally in ${next.battle}.`);
        if (!speakers.has(character)) report(`Unknown cast character ${character} in ${id}.`);
      }
      for (const exit of [next.victory, next.defeat]) {
        if (typeof exit === "string") targets.push(exit);
        else for (const entry of exit) {
          if (split ? entry.if_fallen : entry.if_down || entry.if_dead) {
            report(`Use ${split ? "if_down or if_dead" : "if_fallen"} in ${id}.`);
          }
          const who = entry.if_fallen ?? entry.if_down ?? entry.if_dead;
          const guest = who && story.schema_version === "1.9" && next.guests?.includes(who);
          if (who && !guest && !(modern ? speakers.has(who) : cast.some(([, c]) => c === who))) {
            report(`Unknown battle character ${who} in ${id}.`);
          }
          targets.push(entry.goto);
        }
      }
    }
    if (next.type === "goto") targets.push(next.scene);
    if (next.type === "choices") {
      for (const option of next.choices) {
        if (ids.has(option.id)) report(`Duplicate choice id ${option.id}.`);
        ids.add(option.id);
        targets.push(option.goto);
      }
    }
    for (const target of targets) {
      if (!scenes.has(target)) report(`Unknown destination ${target} from ${id}.`);
    }
    exits.set(id, targets);
  }
  if (["1.0", "1.1"].includes(story.schema_version) && (story.notes || story.scenes.some(scene =>
    scene.remember || (scene.next.type === "end" && scene.next.recap)))) {
    report("Story notes require version 1.2.");
  }
  if (modern) validateParties(story, speakers, exits, encounters, report);
  validateNotes(story, speakers, exits, report);
  const reachable = new Set([story.start]);
  for (const id of reachable) {
    for (const target of exits.get(id) ?? []) reachable.add(target);
  }
  for (const id of scenes.keys()) {
    if (!reachable.has(id)) report(`Unreachable scene ${id}.`);
  }
  if (!story.scenes.some(s => s.next.type === "end")) report("The story needs an ending.");
}).transform((story, ctx) => {
  if (story.party) return story;
  const party: Party = [];
  for (const scene of story.scenes) {
    const next = scene.next;
    if (next.type !== "battle" || !next.cast?.hero) continue;
    next.required = Object.values(next.cast);
    next.lineup = { max: Math.max(4, next.required.length) };
    for (const [id, character] of Object.entries(next.cast)) {
      if (party.some(m => m.character === character)) continue;
      const unit = legacyCast.get(id)!;
      party.push({ character, unit, ...(id === "hero" && { protagonist: true as const }) });
    }
    delete next.cast;
  }
  if (party.length) {
    if (!partySchema.safeParse(party).success) ctx.addIssue({ code: "custom", message: "Invalid legacy party." });
    story.party = party;
    story.schema_version = "1.6";
  }
  return story;
});

export { saveSchema, type SavedStory } from "./saveSchema";
export type Story = z.infer<typeof storySchema>;
export type StoryLine = z.infer<typeof line>;
export type BattleInstruction = z.infer<typeof battleInstruction>;
