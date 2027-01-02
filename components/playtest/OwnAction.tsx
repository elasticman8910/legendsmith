import { QuestPool } from "../camp/QuestPool";
import { useContext, useLayoutEffect, useRef, useState } from "react";
import { appendAction, cleanAction } from "../../src/story/playtest";
import { choose } from "../../src/story/reader";
import { loadStory, readPlaytestStory, saveStory, writePlaytestStory } from "../../src/story/storage";
import { useStory } from "../StorySession";
import NoteIcon from "../notes/NoteIcon";
import { ReplacePlaytest } from "./PlaytestSession";
import { check } from "./session";

export default function OwnAction({ children }: { children: React.ReactNode }) {
  const pool = useContext(QuestPool);
  const { progress } = useStory();
  const replace = useContext(ReplacePlaytest);
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState(false);
  const inFlight = useRef(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const rows = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const list = rows.current;
    if (!list) return;
    function fit() {
      if (!list) return;
      list.classList.remove("compact");
      if (list.getBoundingClientRect().bottom > window.innerHeight - 12) list.classList.add("compact");
    }
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [writing]);

  async function send() {
    if (inFlight.current || !replace || !cleanAction(text)) return;
    inFlight.current = true;
    setSending(true);
    setFailed(false);
    try {
      const raw = readPlaytestStory();
      const action = raw && appendAction(JSON.parse(raw), progress.scene_id, text);
      if (!action) throw Error();
      const checked = await check(action.story);
      if (!checked.ok || !box.current || readPlaytestStory() !== raw) throw Error();

      const json = JSON.stringify(action.story, null, 2);
      if (!writePlaytestStory(json)) throw Error();
      const save = choose(checked.story, progress, action.id, new Date().toISOString());
      await saveStory(save);
      // Storage can fail quietly. Only reload the session once the new choice is durable.
      const stored = await loadStory(checked.story, pool, false);
      if (stored?.scene_id !== action.id) {
        writePlaytestStory(raw);
        throw Error();
      }
      replace({ raw: json, checked });
    } catch {
      inFlight.current = false;
      setFailed(true);
      setSending(false);
    }
  }

  if (!writing) {
    return (
      <div className="actions choices" ref={rows}>
        {children}
        <button className="own-row" onClick={() => setWriting(true)}>
          <NoteIcon name="pen" />Write your own...
        </button>
      </div>
    );
  }

  return (
    <div className="own-action">
      <textarea ref={box} aria-label="What do you do?" autoFocus rows={3} maxLength={200}
        disabled={sending} value={text} onChange={event => { setText(event.target.value); setFailed(false); }} />
      {failed && <span role="alert">Could not send. Try again.</span>}
      <div className="actions">
        <span>{text.length} / 200</span>
        <button disabled={sending} onClick={() => setWriting(false)}>Choices</button>
        <button className="primary" disabled={sending || !cleanAction(text)} onClick={send}>Send</button>
      </div>
    </div>
  );
}
