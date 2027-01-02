import { QuestPool } from "../camp/QuestPool";
import { storytellers, type StorytellerId } from "../../src/story/storytellers";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import { useContext, useEffect, useRef, useState } from "react";
import { loadMessage, pasteStory, resumePaste } from "../../src/story/playtest";
import { jumpToScene, saveText } from "../../src/story/playtestJump";
import type { SavedStory } from "../../src/story/schema";
import { readScene, startStory } from "../../src/story/reader";
import {
  checkStorySave, clearStory, loadStory, removePlaytestBattle, removePlaytestStory, saveStory, writePlaytestStory,
} from "../../src/story/storage";
import { check, type State } from "./session";
import Copy from "./Copy";
import LoadSave from "./LoadSave";

export default function TestTools({ state, update }: { state: State; update: (state: State) => void }) {
  const pool = useContext(QuestPool);
  const { raw, checked } = state;
  const router = useRouter();
  const path = usePathname();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState("");
  const [result, setResult] = useState("");
  const [errors, setErrors] = useState(state.errors);
  const scene = useRef<HTMLSelectElement>(null);
  const [saved, setSaved] = useState<SavedStory | null>();
  const canChoose = checked && !busy && saved !== undefined;
  const [loadingSave, setLoadingSave] = useState(false);
  const [notice, setNotice] = useState<{ kind: "jump" | "error" | "load"; text: string }>();

  useEffect(() => {
    let active = true;
    setNotice(undefined);
    setSaved(undefined);
    if (checked) loadStory(checked.story, pool, false).then(save => { if (active) setSaved(save); });
    return () => { active = false; };
  }, [checked, pool]);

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
      const save = checked ? await loadStory(checked.story, pool, false) : null;
      const resume = save && checked
        ? resumePaste(next.story, checked.openEnds, next.openEnds, save, new Date().toISOString(),
          readScene(checked.story, save).chapter) : null;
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

  async function replaceSave(save: SavedStory) {
    if (!checked) return false;
    // Normal storage writes tolerate a full or blocked browser. Verify before reporting success.
    const valid = checkStorySave(checked.story, save);
    if (!valid) return false;
    await saveStory(valid);
    const stored = await loadStory(checked.story, pool, false);
    if (!stored || JSON.stringify(stored) !== JSON.stringify(valid)) return false;
    removePlaytestBattle();
    setSaved(stored);
    setNotice(undefined);
    return true;
  }

  async function changeChoice(choice: { mode: "standard" | "easy" } | { storyteller: StorytellerId }) {
    if (!canChoose) return;
    const now = new Date().toISOString();
    const next = { ...(saved ?? startStory(checked.story, now)), ...choice, updated_at: now };
    await saveStory(next);
    setSaved(next);
  }

  async function jump() {
    const id = scene.current?.value;
    if (!checked || !id) return;
    if (!confirm(`Jump to ${id}? This replaces your current place and notes. Copy your save first if you want it back.`)) return;
    const save = jumpToScene(checked.story, id, new Date().toISOString(), saved?.mode, saved?.story_mode, saved?.mode_changed, saved?.storyteller);
    if (!save) setNotice({ kind: "error", text: `No playable route reaches ${id}.` });
    else if (await replaceSave(save)) setNotice({ kind: "jump", text: `Jumped to ${id}.` });
    else setNotice({ kind: "error", text: "Cannot save your place in this browser." });
  }

  async function loadSave(save: SavedStory) {
    if (!await replaceSave(save)) return false;
    setNotice({ kind: "load", text: "Save loaded." });
    return true;
  }

  async function restart() {
    if (!checked || !confirm("Start over and erase your saved progress and all your notes?")) return;
    if (!await replaceSave(startStory(checked.story, new Date().toISOString(), saved?.mode, false, saved?.storyteller))) {
      setErrors(["Cannot save your place in this browser."]);
      return;
    }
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
          <h2>Mode</h2>
          <div className="test-row">
            {(["easy", "standard"] as const).map(mode => (
              <button key={mode} className="test-control" disabled={!canChoose}
                aria-pressed={mode === (saved?.mode === "easy" ? "easy" : "standard")}
                onClick={() => changeChoice({ mode })}>{mode === "easy" ? "Easy" : "Standard"}</button>
            ))}
          </div>
          <p>Real players cannot change the mode mid-story. This switch is for testing only and takes effect at the next fight.</p>
        </section>
        <section className="test-panel">
          <h2>Storyteller</h2>
          <div className="test-row voices">
            {storytellers.map(({id,name}) => <button key={id} className="test-control" disabled={!canChoose}
              aria-pressed={id === (saved?.storyteller ?? "dawn")} onClick={() => changeChoice({ storyteller: id })}>{name}</button>)}
          </div>
          <p>Real players choose once, before the story begins.</p>
        </section>
        <section className="test-panel">
          <h2><label htmlFor="jump-scene">Jump to a scene</label></h2>
          <select className="test-control" id="jump-scene" ref={scene} disabled={!checked || busy}>
            {checked?.story.scenes.map(({ id, chapter }) => (
              <option key={id} value={id}>{id}{saved?.after && saved.scene_id === id ? "" : " — " + chapter}{checked.openEnds.includes(id) ? " (open end)" : ""}</option>
            ))}
          </select>
          <button className="test-control" onClick={jump} disabled={!canChoose}>Jump</button>
          {notice?.kind === "jump" && <p role="status" className="test-success">{notice.text}</p>}
          {notice?.kind === "error" && <p role="alert">{notice.text}</p>}
        </section>
        <section className="test-panel">
          <h2>Save as text</h2>
          <div className="test-row">
            {saved && checked && !busy ? <Copy key={saved.updated_at} label="Copy save" text={saveText(saved)} /> :
              <button className="test-control" disabled>Copy save</button>}
            <button className="test-control" disabled={!checked || busy} onClick={() => setLoadingSave(true)}>
              Load save
            </button>
          </div>
          {notice?.kind === "load" && <p role="status" className="test-success">{notice.text}</p>}
          {loadingSave && checked &&
            <LoadSave story={checked.story} close={() => setLoadingSave(false)} replace={loadSave} />}
        </section>
        <section className="test-panel">
          <h2>Playtest story</h2>
          {raw ? <Copy label="Copy whole story" text={raw} /> :
            <button className="test-control" disabled>Copy whole story</button>}
          <div className="test-row">
            <button className="test-control" onClick={restart} disabled={!canChoose}>Start over</button>
            <button className="test-control" onClick={clear} disabled={busy}>Clear all</button>
          </div>
        </section>
      </div>
    </main>
  );
}
