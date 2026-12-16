import { pinFields } from "./pins";
import { memory, noteInput, recapInput, rememberEntry, validateNotes } from "./noteSchema";
import { z } from "zod";
import battles from "../../data/battles/index.json";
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
const next = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("choices"),
    choices: z.array(choice).min(2, "Provide at least two choices.").max(4, "Provide at most four choices."),
  }),
  z.strictObject({ type: z.literal("battle"), battle: text, victory: text, defeat: text }),
  z.strictObject({ type: z.literal("goto"), scene: text }),
  z.strictObject({ type: z.literal("end"), ending: text, recap: recapInput.optional() }),
]);

const scene = z.strictObject({
  remember: z.array(rememberEntry).optional(),
  id: text, chapter: text, place: text, lines: z.array(line).min(1), next,
});

export const storySchema = z.strictObject({
  schema_version: z.enum(["1.0", "1.1", "1.2", "1.3"]),
  notes: z.array(noteInput).optional(),
  id: text, title: text, description: text,
  characters: z.array(z.strictObject({ id: text, name: text })),
  start: text, scenes: z.array(scene).min(1),
}).superRefine((story, ctx) => {
  function report(message: string) {
    ctx.addIssue({ code: "custom", message });
  }
  const speakers = new Set(story.characters.map(c => c.id));
  if (speakers.size !== story.characters.length) report("Duplicate character id.");
  const scenes = new Map(story.scenes.map(s => [s.id, s]));
  if (scenes.size !== story.scenes.length) report("Duplicate scene id.");
  if (!scenes.has(story.start)) report(`Unknown start scene ${story.start}.`);
  const ids = new Set<string>();
  const exits = new Map<string, string[]>();
  for (const { id, lines, next } of story.scenes) {
    for (const { speaker, pin } of lines) {
      if (pin && story.schema_version !== "1.3") report("Pinned lines require story version 1.3.");
      if (speaker && !speakers.has(speaker)) report(`Unknown speaker ${speaker} in ${id}.`);
    }
    const targets: string[] = [];
    if (next.type === "battle") {
      if (story.schema_version === "1.0") report("Battle scenes require story version 1.1.");
      if (!battles.some(entry => entry.id === next.battle)) report(`Unknown battle ${next.battle} in ${id}.`);
      targets.push(next.victory, next.defeat);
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

const progress = {
  story_id: text, scene_id: text, line_index: z.int().nonnegative(),
  choices: z.array(z.strictObject({ scene_id: text, choice_id: text })),
  finished: z.boolean(), updated_at: z.iso.datetime(),
};

const battleRecord = z.strictObject({ scene_id: text, outcome: z.enum(["victory", "defeat"]) });
const previousSave = z.strictObject({
  ...progress, schema_version: z.literal("1.2"), battles: z.array(battleRecord), ...memory,
});
const currentSave = previousSave.extend({ schema_version: z.literal("1.3"), ...pinFields });
export const saveSchema = z.discriminatedUnion("schema_version", [
  z.strictObject({ ...progress, schema_version: z.literal("1.0") }),
  z.strictObject({ ...progress, schema_version: z.literal("1.1"), battles: z.array(battleRecord) }),
  previousSave, currentSave,
]);

export type Story = z.infer<typeof storySchema>;
export type SavedStory = z.infer<typeof currentSave>;
export type StoryLine = z.infer<typeof line>;
