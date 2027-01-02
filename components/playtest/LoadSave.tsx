import { QuestPool } from "../camp/QuestPool";
import { useContext, useEffect, useRef, useState } from "react";
import { parseSaveText } from "../../src/story/playtestJump";
import type { SavedStory, Story } from "../../src/story/schema";
import { checkStorySave } from "../../src/story/storage";

export default function LoadSave({ story, close, replace }: {
  story: Story;
  close: () => void;
  replace: (save: SavedStory) => Promise<boolean>;
}) {
  const pool = useContext(QuestPool);
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [hint, setHint] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  async function paste() {
    try {
      setText(await navigator.clipboard.readText());
      setHint("");
      setError("");
    } catch {
      setHint("Press and hold in the box to paste.");
    }
  }

  async function load() {
    setHint("");
    const save = checkStorySave(story, parseSaveText(text), undefined, pool, false);
    if (!save) {
      setError("Not loaded. This save does not fit the current playtest story.");
      return;
    }
    if (!confirm("Replace your current place with this save?")) return;
    if (await replace(save)) close();
    else setError("Cannot save your place in this browser.");
  }

  return (
    <dialog className="test-panel skip-sheet" ref={dialog} onCancel={close} aria-labelledby="load-title">
      <h2 id="load-title">Load a save <span className="test-tag">TEST</span></h2>
      <textarea className="test-control" aria-label="Save as text" rows={5} spellCheck={false}
        value={text} onChange={event => { setText(event.target.value); setError(""); }} />
      {hint && <p role="status">{hint}</p>}
      {error && <p role="alert">{error}</p>}
      <div className="test-row">
        <button className="test-control" onClick={paste}>Paste</button>
        <button className="test-control" onClick={load}>Load it</button>
      </div>
      <button className="test-control" onClick={close}>Cancel</button>
    </dialog>
  );
}
