import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { loadMessage, pasteStory, resumePaste } from "../../src/story/playtest";
import { startStory } from "../../src/story/reader";
import {
  clearStory, loadStory, removePlaytestBattle, removePlaytestStory, saveStory, writePlaytestStory,
} from "../../src/story/storage";
import { check, type State } from "./session";
import Copy from "./Copy";

export default function TestTools({ state, update }: { state: State; update: (state: State) => void }) {
  const { raw, checked } = state;
  const router = useRouter();
  const path = usePathname();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");
  const [result, setResult] = useState("");
  const [errors, setErrors] = useState(state.errors);

  useEffect(() => {
    if (path !== "/story/playtest/tools") router.replace("/story/playtest/tools");
  }, [path, router]);

  async function paste() {
    try {
      setText(await navigator.clipboard.readText());
      setHint("");
    } catch {
      setHint("Press and hold in the box to paste.");
    }
  }

  async function load() {
    setBusy(true);
    setHint("");
    setResult("");
    setErrors(undefined);
    try {
      let previous = null;
      if (raw) {
        try { previous = JSON.parse(raw); } catch { /* Allow a whole story to repair unreadable JSON. */ }
      }
      const { story, added, replaced } = pasteStory(text, previous);
      const next = await check(story);
      if (!next.ok) {
        setErrors(next.errors);
        return;
      }
      const save = checked ? await loadStory(checked.story) : null;
      const resume = save && checked
        ? resumePaste(next.story, checked.openEnds, next.openEnds, save, new Date().toISOString()) : null;
      const json = JSON.stringify(story, null, 2);
      if (!writePlaytestStory(json)) {
        setErrors(["Cannot save the story in this browser."]);
        return;
      }
      if (resume && resume.save !== save) await saveStory(resume.save);
      update({ raw: json, checked: next });
      setResult(resume?.restarted
        ? "Loaded, but your saved place no longer fits. The story will start from the beginning."
        : loadMessage(added, replaced, next.openEnds.length));
      setText("");
    } catch (error) {
      setErrors([error instanceof Error && !(error instanceof DOMException)
        ? error.message : "Cannot save the story in this browser."]);
    } finally {
      setBusy(false);
    }
  }

  async function restart() {
    if (!checked || !confirm("Start over and erase your saved progress and all your notes?")) return;
    removePlaytestBattle();
    await saveStory(startStory(checked.story, new Date().toISOString()));
    setErrors(undefined);
    setResult("Started over.");
  }

  async function clear() {
    if (!confirm("Remove the playtest story and its save?")) return;
    if (!removePlaytestStory()) {
      setErrors(["Cannot remove the story from this browser."]);
      return;
    }
    removePlaytestBattle();
    await clearStory("playtest");
    update({ raw: null });
    setErrors(undefined);
    setResult("");
    setText("");
  }

  return (
    <main className="test-tools">
      <header>
        <Link className="test-control" href="/story">Stories</Link>
        <h1>Test tools</h1>
        <span className="test-tag">TEST</span>
      </header>
      <div className="test-scroll">
        <section className="test-panel">
          <h2><label htmlFor="story-paste">Paste from the storyteller</label></h2>
          {!raw && !errors && <p>No playtest story yet. Paste a whole story first.</p>}
          <textarea id="story-paste" className="test-control" rows={5} spellCheck={false}
            value={text} onChange={event => setText(event.target.value)} disabled={busy} />
          {hint && <p role="status">{hint}</p>}
          <div className="test-row">
            <button className="test-control" disabled={busy} onClick={paste}>Paste</button>
            <button className="test-control" disabled={busy} onClick={load}>{busy ? "Checking…" : "Load it"}</button>
          </div>
          {result && <p role="status" className="test-success">{result}</p>}
          {errors && <>
            <div role="alert">Not loaded. Nothing was changed.
              <ul>{errors.map((message, i) => <li key={i}>{message}</li>)}</ul>
            </div>
            <Copy label="Copy errors for the storyteller" text={errors.join("\n")} />
          </>}
        </section>
        <div className="actions">
          <button className="primary" disabled={!checked || busy}
            onClick={() => router.push("/story/playtest")}>Play from where I was</button>
        </div>
        <section className="test-panel">
          <h2>Playtest story</h2>
          {raw ? <Copy label="Copy whole story" text={raw} /> :
            <button className="test-control" disabled>Copy whole story</button>}
          <div className="test-row">
            <button className="test-control" onClick={restart} disabled={!checked || busy}>Start over</button>
            <button className="test-control" onClick={clear} disabled={busy}>Clear all</button>
          </div>
        </section>
      </div>
    </main>
  );
}
