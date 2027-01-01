import { rosterId } from "./party";
import { stackSchema } from "../translate/itemRegistry";
import { z } from "zod";

const id = z.string().trim().min(1);
const chapter = z.int().positive();
const text = z.string().trim().min(1).max(200);
const status = z.enum(["open", "done"]);
const fields = { id, name: z.string().trim().min(1).max(40), text };
const person = { kind: z.literal("person"), character_id: id.optional() };
const other = { kind: z.enum(["place", "item"]) };
const thread = { kind: z.literal("thread"), status };
export const noteInput = z.discriminatedUnion("kind", [
  z.strictObject({ ...fields, ...person }),
  z.strictObject({ ...fields, ...other }),
  z.strictObject({ ...fields, ...thread }),
]);
const historyLine = z.strictObject({ chapter, text });
const saved = { ...fields, locked: z.boolean() };
export const savedNote = z.discriminatedUnion("kind", [
  z.strictObject({ ...saved, ...person, history: z.array(historyLine) }),
  z.strictObject({ ...saved, ...other }),
  z.strictObject({ ...saved, ...thread }),
]);

export const recapInput = z.strictObject({
  chapter, title: z.string().trim().min(1), text: z.string().trim().min(1).max(400),
});
const recap = recapInput.extend({ locked: z.boolean(), finished: z.boolean() });

export const rememberEntry = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("set"), note: noteInput }),
  historyLine.extend({ type: z.literal("history"), person: id }),
  z.strictObject({ type: z.literal("recruit"), character: id, unit: rosterId }),
  z.strictObject({ type: z.literal("leave"), character: id }),
  stackSchema.extend({ type: z.literal("give") }),
  z.strictObject({ type: z.literal("reveal"), place: id }),
  recapInput.extend({ type: z.literal("so_far") }),
]);

export const memory = {
  notes: z.array(savedNote).refine(list => new Set(list.map(n => n.id)).size === list.length),
  recaps: z.array(recap).refine(list => new Set(list.map(r => r.chapter)).size === list.length),
  remembered: z.array(id).refine(list => new Set(list).size === list.length),
  deleted: z.array(id).refine(list => new Set(list).size === list.length),
};

export type NoteInput = z.infer<typeof noteInput>;
export type Note = z.infer<typeof savedNote>;
export type Recap = z.infer<typeof recap>;
export type Remember = z.infer<typeof rememberEntry>;

type Source = {
  start: string;
  notes?: NoteInput[];
  scenes: { id: string; remember?: Remember[] }[];
};

export function validateNotes(story: Source, speakers: Set<string>, exits: Map<string, string[]>,
  report: (message: string) => void) {
  const definitions = new Map<string, NoteInput>();
  function register(note: NoteInput) {
    const first = definitions.get(note.id);
    if (first && first.kind !== note.kind) report(`Note ${note.id} changes kind.`);
    if (note.kind === "person" && note.character_id) {
      if (!speakers.has(note.character_id)) report(`Unknown character ${note.character_id}.`);
      if (first?.kind === "person" && first.character_id && first.character_id !== note.character_id) {
        report(`Person ${note.id} changes character.`);
      }
    }
    if (!first || (note.kind === "person" && note.character_id)) definitions.set(note.id, note);
  }
  for (const note of story.notes ?? []) {
    if (definitions.has(note.id)) report(`Duplicate starting note ${note.id}.`);
    register(note);
  }

  const scenes = new Map(story.scenes.map(scene => [scene.id, scene]));
  const people = new Set<string>();
  for (const scene of story.scenes) {
    for (const entry of scene.remember ?? []) {
      if (entry.type === "set") register(entry.note);
      if (entry.type === "history") people.add(entry.person);
    }
  }

  // Follow each path only until this person exists. A different branch cannot supply them.
  for (const person of people) {
    if (story.notes?.some(n => n.id === person && n.kind === "person")) continue;
    const pending = new Set([story.start]);
    for (const scene of pending) {
      let created = false;
      for (const entry of scenes.get(scene)?.remember ?? []) {
        if (entry.type === "set" && entry.note.id === person && entry.note.kind === "person") {
          created = true;
          break;
        }
        if (entry.type === "history" && entry.person === person) {
          report(`History in ${scene} needs an existing person ${person}.`);
        }
      }
      if (!created) for (const target of exits.get(scene) ?? []) pending.add(target);
    }
  }
}
