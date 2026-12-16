import { useRef } from "react";
import { personPins, unpin, type Pin } from "../../src/story/pins";
import { useStory } from "../StorySession";
import NoteIcon from "./NoteIcon";

export function PersonQuotes({ character }: { character?: string }) {
  const { progress } = useStory();
  const lines = personPins(progress, character);
  if (!lines.length) return null;
  return <>
    <h2 className="sub">Remembered lines</h2>
    <Quotes lines={lines} person />
  </>;
}

export function Quotes({ lines, person = false }: { lines: Pin[]; person?: boolean }) {
  const { story, progress, update } = useStory();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<Pin | null>(null);
  if (!lines.length) return null;

  function remove() {
    dialog.current?.close();
    if (pending.current) update({ ...unpin(progress, pending.current), updated_at: new Date().toISOString() });
  }

  return <>
    {lines.map(line => {
      const name = story.characters.find(c => c.id === line.speaker)?.name;
      return (
        <button key={JSON.stringify([line.scene_id, line.line_index])} className={person ? "entry quote" : "quotation"}
          onClick={() => { pending.current = line; dialog.current?.showModal(); }}>
          {person ? <span className="when"><NoteIcon name="pin" />{line.chapter}</span> : <NoteIcon name="pin" />}
          <span>“{line.text}”{!person && name && ` - ${name}`}</span>
        </button>
      );
    })}
    <dialog className="confirm unpin" aria-label="Unpin this line?" ref={dialog}>
      <h2>Unpin this line?</h2>
      <div className="row">
        <button className="btn" onClick={() => dialog.current?.close()}>Keep it</button>
        <button className="btn danger" onClick={remove}>Unpin</button>
      </div>
    </dialog>
  </>;
}
