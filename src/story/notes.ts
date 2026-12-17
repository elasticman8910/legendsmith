import { changeParty } from "./party";
import { noteInput, savedNote, recapInput, type Note, type NoteInput, type Recap } from "./noteSchema";
import type { SavedStory, Story } from "./schema";

function createNote(input: NoteInput, locked: boolean): Note {
  return input.kind === "person" ? { ...input, history: [], locked } : { ...input, locked };
}

export function startingMemory(story: Story) {
  return {
    notes: (story.notes ?? []).map(note => createNote(note, false)),
    remembered: [] as string[], deleted: [] as string[], recaps: [] as Recap[],
  };
}

function replace(save: SavedStory, note: Note): SavedStory {
  return { ...save, notes: save.notes.map(n => n.id === note.id ? note : n) };
}

function writeNote(save: SavedStory, input: NoteInput) {
  if (save.deleted.includes(input.id)) return save;
  const before = save.notes.find(note => note.id === input.id);
  if (!before) return { ...save, notes: [...save.notes, createNote(input, false)] };
  if (before.locked || before.kind !== input.kind) return save;
  return replace(save, savedNote.parse({ ...before, ...input }));
}

export function writeRecap(save: SavedStory, input: Pick<Recap, "chapter" | "title" | "text">,
  finished: boolean): SavedStory {
  const before = save.recaps.find(r => r.chapter === input.chapter);
  if (before?.finished || (before?.locked && !finished)) return save;
  const { chapter, title, text } = input;
  const recap = before?.locked
    ? { ...before, title, finished }
    : { chapter, title, text, locked: false, finished };
  return { ...save, recaps: [...save.recaps.filter(r => r !== before), recap] };
}

export function enterScene(story: Story, save: SavedStory): SavedStory {
  const scene = story.scenes.find(s => s.id === save.scene_id);
  if (!scene?.remember?.length || save.remembered.includes(scene.id)) return save;
  let next = { ...save, party: changeParty(save.party, scene.remember), remembered: [...save.remembered, scene.id] };
  for (const entry of scene.remember) {
    if (entry.type === "give") {
      const { id, count } = entry;
      const stack = next.bag.find(item => item.id === id);
      const bag = stack
        ? next.bag.map(item => item === stack ? { id, count: Math.min(99, stack.count + count) } : item)
        : [...next.bag, { id, count }];
      next = { ...next, bag };
    }
    if (entry.type === "set") next = writeNote(next, entry.note);
    if (entry.type === "so_far") next = writeRecap(next, entry, false);
    if (entry.type === "history") {
      const note = next.notes.find(n => n.id === entry.person);
      if (note?.kind === "person") {
        const line = { chapter: entry.chapter, text: entry.text };
        next = replace(next, { ...note, history: [line, ...note.history] });
      }
    }
  }
  return next;
}

export function addNote(save: SavedStory, input: NoteInput): SavedStory {
  const result = noteInput.safeParse(input);
  if (!result.success || save.deleted.includes(result.data.id) ||
      save.notes.some(note => note.id === result.data.id)) return save;
  return { ...save, notes: [...save.notes, createNote(result.data, true)] };
}

export function editNote(save: SavedStory, id: string,
  fields: { name: string; text: string; status?: "open" | "done" }, locked = true) {
  const note = save.notes.find(n => n.id === id);
  if (!note) return save;
  const { name, text, status } = fields;
  const updated = { ...note, name, text, locked };
  const result = savedNote.safeParse(status ? { ...updated, status } : updated);
  return result.success ? replace(save, result.data) : save;
}

export function deleteNote(save: SavedStory, id: string): SavedStory {
  if (!save.notes.some(n => n.id === id)) return save;
  return { ...save, notes: save.notes.filter(n => n.id !== id), deleted: [...save.deleted, id] };
}

export function editHistory(save: SavedStory, person: string, index: number, text: string | null) {
  const note = save.notes.find(n => n.id === person);
  if (note?.kind !== "person" || !note.history[index]) return save;
  const history = note.history.slice();
  if (text === null) history.splice(index, 1);
  else history[index] = { ...history[index], text };
  const result = savedNote.safeParse({ ...note, history });
  return result.success ? replace(save, result.data) : save;
}

export function editRecap(save: SavedStory, chapter: number, text: string, locked = true) {
  const result = recapInput.shape.text.safeParse(text);
  if (!result.success) return save;
  const recaps = save.recaps.map(r => r.chapter === chapter ? { ...r, text: result.data, locked } : r);
  return { ...save, recaps };
}
