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
  z.array(z.strictObject({ if_fallen: text.optional(), goto: text })).min(1)
    .refine(entries => entries.every((entry, i) => !!entry.if_fallen === (i < entries.length - 1)),
      "Only the last battle exit must be unconditional."),
]);
const battleInstruction = z.strictObject({
  type: z.literal("battle"), battle: text, victory: route, defeat: route,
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

const scene = z.strictObject({
  remember: z.array(rememberEntry).optional(),
  id: text, chapter: text, place: text, lines: z.array(line).min(1), next,
});

export const storySchema = z.strictObject({
  schema_version: z.enum(["1.0", "1.1", "1.2", "1.3", "1.4", "1.5"]),
  bag: bagSchema.optional(),
  notes: z.array(noteInput).optional(),
  id: text, title: text, description: text,
  characters: z.array(z.strictObject({ id: text, name: text })),
  start: text, scenes: z.array(scene).min(1),
}).superRefine((story, ctx) => {
  function report(message: string) {
    ctx.addIssue({ code: "custom", message });
  }
  if (story.schema_version !== "1.5" && (story.bag || story.scenes.some(scene =>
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
      if (pin && !["1.3", "1.4", "1.5"].includes(story.schema_version)) report("Pinned lines require story version 1.3.");
      if (speaker && !speakers.has(speaker)) report(`Unknown speaker ${speaker} in ${id}.`);
    }
    const targets: string[] = [];
    if (next.type === "battle") {
      if (story.schema_version === "1.0") report("Battle scenes require story version 1.1.");
      const result = loadBattle(next.battle)?.result;
      if (!result?.ok) report(`Unknown battle ${next.battle} in ${id}.`);
      const allies = result?.ok ? result.config.units.filter(u => u.faction === "ally") : [];
      const cast = Object.entries(next.cast ?? {});
      if (cast.length && !next.chapter) report("A battle cast requires a chapter.");
      if (!["1.4", "1.5"].includes(story.schema_version) && (next.cast || next.chapter ||
          Array.isArray(next.victory) || Array.isArray(next.defeat))) report("Battle casts and branches require 1.4.");
      for (const [unit, character] of cast) {
        if (!allies.some(a => a.id === unit)) report(`Cast unit ${unit} must be an ally in ${next.battle}.`);
        if (!speakers.has(character)) report(`Unknown cast character ${character} in ${id}.`);
      }
      for (const exit of [next.victory, next.defeat]) {
        if (typeof exit === "string") targets.push(exit);
        else for (const entry of exit) {
          if (entry.if_fallen && !cast.some(([, c]) => c === entry.if_fallen)) {
            report(`Character ${entry.if_fallen} is outside the cast in ${id}.`);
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
  validateNotes(story, speakers, exits, report);
  const reachable = new Set([story.start]);
  for (const id of reachable) {
    for (const target of exits.get(id) ?? []) reachable.add(target);
  }
  for (const id of scenes.keys()) {
    if (!reachable.has(id)) report(`Unreachable scene ${id}.`);
  }
  if (!story.scenes.some(s => s.next.type === "end")) report("The story needs an ending.");
});

export { saveSchema, type SavedStory } from "./saveSchema";
export type Story = z.infer<typeof storySchema>;
export type StoryLine = z.infer<typeof line>;
export type BattleInstruction = z.infer<typeof battleInstruction>;
