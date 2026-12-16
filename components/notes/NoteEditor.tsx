import { useState } from "react";
import type { Note, Recap } from "../../src/story/noteSchema";
import type { SavedStory } from "../../src/story/schema";
import { addNote, editHistory, editNote, editRecap } from "../../src/story/notes";
import { useStory } from "../StorySession";

export const kinds = ["person", "place", "item", "thread"] as const;
type Kind = Note["kind"];
export type Editor =
  | { type: "new"; kind: Kind }
  | { type: "note"; note: Note }
  | { type: "history"; note: Extract<Note, { kind: "person" }>; index: number }
  | { type: "recap"; recap: Recap };

function Pick<T extends string>({ options, selected, change, label }: {
  options: readonly T[]; selected: T; change: (value: T) => void; label: string;
}) {
  return (
    <div className="pick" role="group" aria-label={label}>
      {options.map(option => (
        <button key={option} type="button" aria-pressed={selected === option} onClick={() => change(option)}>
          {option[0].toUpperCase() + option.slice(1)}
        </button>
      ))}
    </div>
  );
}

type Props = {
  editor: Editor;
  cancel: () => void;
  commit: (next: SavedStory, kind?: Kind) => void;
  confirmDelete: () => void;
};

export default function NoteEditor({ editor, cancel, commit, confirmDelete }: Props) {
  const { progress } = useStory();
  const note = editor.type === "note" ? editor.note : null;
  const recap = editor.type === "recap" ? editor.recap : null;
  const creating = editor.type === "new";
  const [kind, setKind] = useState<Kind>(creating ? editor.kind : note?.kind ?? "person");
  const [name, setName] = useState(note?.name ?? "");
  const [text, setText] = useState(editor.type === "history"
    ? editor.note.history[editor.index].text : note?.text ?? recap?.text ?? "");
  const [status, setStatus] = useState<"open" | "done">(note?.kind === "thread" ? note.status : "open");
  const [override, setOverride] = useState<boolean>();
  const changed = (note && name !== note.name) || text !== (note ?? recap)?.text ||
    (note?.kind === "thread" && status !== note.status);
  const locked = override ?? (changed || Boolean((note ?? recap)?.locked));
  const edited = locked || changed || locked !== (note ?? recap)?.locked;
  let attribution = edited ? "Edited by you" : "Written by the story";
  if (creating) attribution = "New notes are locked as yours";
  if (editor.type === "history") attribution = "";
  const limit = recap ? 400 : 200;
  const needsName = creating || !!note;

  function save() {
    if (editor.type === "history") return commit(editHistory(progress, editor.note.id, editor.index, text));
    if (recap) return commit(editRecap(progress, recap.chapter, text, locked));
    if (note) {
      return commit(editNote(progress, note.id, { name, text, status: kind === "thread" ? status : undefined }, locked));
    }
    const fields = { id: crypto.randomUUID(), name, text };
    commit(addNote(progress, kind === "thread" ? { ...fields, kind, status } : { ...fields, kind }), kind);
  }

  return (
    <form onSubmit={event => { event.preventDefault(); save(); }}>
      <div className="form">
        {creating && <>
          <span className="label">Kind</span>
          <Pick label="Kind of note" options={kinds} selected={kind} change={setKind} />
        </>}
        {needsName && <>
          <label htmlFor="note-name">Name</label>
          <input id="note-name" className="field name" maxLength={40} required value={name}
            onChange={event => setName(event.target.value)} />
        </>}
        {kind === "thread" && <Pick label="Status" options={["open", "done"] as const}
          selected={status} change={setStatus} />}
        <label htmlFor="note-text">{recap ? "Chapter " + recap.chapter + " recap"
          : editor.type === "history" ? "History" : "What the story should remember"}</label>
        <textarea id="note-text" className="field" maxLength={limit} required value={text}
          onChange={event => setText(event.target.value)} />
        <div className="meta">
          <span>{attribution}</span>
          <span>{text.length} / {limit}</span>
        </div>
        {(note || recap) && (
          <button type="button" className="lock" role="switch" aria-checked={locked} onClick={() => setOverride(!locked)}>
            <span className="sw" aria-hidden="true" />
            <span><b>Locked</b><small>The storyteller {locked ? "can't" : "can"} change this {recap ? "recap" : "note"}.</small></span>
          </button>
        )}
      </div>
      <div className="row">
        {(note || editor.type === "history") && <button type="button" className="btn quiet fit" onClick={confirmDelete}>Delete</button>}
        <button className="btn" type="button" onClick={cancel}>Cancel</button>
        <button className="btn gold" disabled={!text.trim() || (needsName && !name.trim())}>{creating ? "Add note" : "Save"}</button>
      </div>
    </form>
  );
}
