"use client";

import { writtenWords } from "../../src/story/telling";
import { voice } from "../../src/story/storytellers";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useStory } from "../StorySession";
import { deleteNote, editHistory } from "../../src/story/notes";
import type { Note } from "../../src/story/noteSchema";
import type { SavedStory } from "../../src/story/schema";
import { storyChapters } from "../../src/story/pins";
import { PersonQuotes, Quotes } from "./Quotes";
import NoteIcon from "./NoteIcon";
import NoteEditor, { kinds, type Editor } from "./NoteEditor";

const tabs = ["Story", "People", "Places", "Items", "Threads"];
const hints = [
  "The storyteller writes a recap when a chapter ends. Tap one to correct it.",
  "Tap a note to change it. The storyteller follows these notes.",
  "Tap a note to change it. The storyteller follows these notes.",
  "Tap a note to change it. The storyteller follows these notes.",
  "Open threads are what the story still has to answer.",
];

function Card({ title, text, locked, status, onClick }: {
  title: string; text: string; locked: boolean; status?: "open" | "done" | "now"; onClick: () => void;
}) {
  return (
    <button className={`note ${locked ? "mine" : ""} ${status === "done" ? "closed" : ""}`} onClick={onClick}>
      <span className="top">
        <span className="heading">{title}</span>
        {locked && <span className="tag yours"><NoteIcon name="lock" />Yours</span>}
        {status && <span className={status === "done" ? "tag done" : "tag open"}>
          {status === "done" && <NoteIcon name="check" />}{status === "now" ? "You are here" : status[0].toUpperCase() + status.slice(1)}
        </span>}
      </span>
      <span className="text">{text}</span>
    </button>
  );
}

function List({ tab, open }: { tab: number; open: (params: Record<string, string>) => void }) {
  const { story, progress } = useStory();
  if (tab === 0) {
    const words = writtenWords(story, progress);
    const chapters = storyChapters(progress);
    const teller = voice(progress.storyteller);
    return <>
      <section className="note speaker">
        <span className="voice-ring" aria-hidden="true">{teller.name[0]}</span>
        <div><strong className="heading">{teller.name}</strong><em className="text">{teller.title}</em></div>
        <Link className="btn gold" href={`/story/${story.id}/storyteller`}>Speak</Link>
      </section>
      {chapters.map(({ title, recap, lines }) => (
        <section key={title} className={`note chapter ${recap?.locked ? "mine" : ""}`}>
          {recap ? (
            <Card title={title} text={recap.text} locked={recap.locked} status={recap.finished ? undefined : "now"}
              onClick={() => open({ recap: String(recap.chapter) })} />
          ) : <h2 className="heading">{title}</h2>}
          <Quotes lines={lines} />
        </section>
      ))}
      {!progress.finished && <section className="note">
        <h2 className="heading">? ? ? ?</h2>
        <p className="text">Not written yet. It depends on what you do.</p>
      </section>}
      {!!words.length && <section className="note chapter">
        <h2 className="heading">In your words</h2>
        {words.map(({title,words},i) => <div key={i} className="written"><b>{title}</b><p>{words}</p></div>)}
      </section>}</>;
  }
  const notes = progress.notes.filter(n => n.kind === kinds[tab - 1]);
  if (!notes.length) return <p>Nothing here yet.</p>;
  if (tab === 4) notes.sort((a,b) => Number(a.kind === "thread" && a.status === "done")
    - Number(b.kind === "thread" && b.status === "done"));
  return notes.map(n => (
    <Card key={n.id} title={n.name} text={n.text} locked={n.locked}
      status={n.kind === "thread" ? n.status : undefined}
      onClick={() => open(n.kind === "person" ? { person: n.id } : { edit: n.id })} />
  ));
}

export default function Notes() {
  const { story, progress, update } = useStory();
  const params = useSearchParams();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    const dismiss = () => setDeleting(false);
    window.addEventListener("popstate", dismiss);
    return () => window.removeEventListener("popstate", dismiss);
  }, []);
  const tab = Math.max(0, tabs.indexOf(params.get("tab") ?? ""));
  const kind = kinds[tab - 1];
  const person = progress.notes.find(n => n.id === params.get("person") && n.kind === "person");
  const note = progress.notes.find(n => n.id === params.get("edit"));
  const recap = progress.recaps.find(r => r.chapter === Number(params.get("recap")));
  const index = Number(params.get("line"));
  let editor: Editor | undefined;
  if (kind && params.has("new")) editor = { type: "new", kind };
  if (note) editor = { type: "note", note };
  if (note?.kind === "person" && params.has("line") && note.history[index]) editor = { type: "history", note, index };
  if (recap) editor = { type: "recap", recap };

  const reader = `/story/${story.id}`;
  const fromChapter = recap && params.get("from") === "chapter";
  function show(params: Record<string, string>, replace = false, nextTab = tab) {
    if (fromChapter) return router.replace(reader);
    setDeleting(false);
    const query = new URLSearchParams({ tab: tabs[nextTab], ...params });
    const url = `${reader}/notes?${query}`;
    const history = window.history;
    const returning = !Object.keys(params).length && (editor || person);
    if (returning && history.state?.notesTab === nextTab) {
      history.back();
    } else if (replace) {
      history.replaceState(params.edit ? { notesTab: history.state?.notesTab } : null, "", url);
    } else {
      history.pushState({ notesTab: tab }, "", url);
    }
  }
  function commit(next: SavedStory, added?: Note["kind"]) {
    update({ ...next, updated_at: new Date().toISOString() });
    show({}, true, added ? kinds.indexOf(added) + 1 : tab);
  }
  const confirming = deleting && note && (editor?.type === "note" || editor?.type === "history");
  const title = confirming ? "Notes" : editor ? {
    note: "Edit note", new: "New note", history: "Edit history", recap: "Edit recap",
  }[editor.type] : person?.name ?? "Notes";
  const back = () => show({}, true);
  return (
    <main className="notes-screen">
      <header>
        {editor || person
          ? <button className="back" onClick={back}><NoteIcon name="back" />{fromChapter ? "Story" : "Notes"}</button>
          : <Link className="back" href={reader} replace><NoteIcon name="back" />Story</Link>}
        <h1>{title}</h1>
        <p>{story.title}</p>
      </header>
      {editor && !confirming ? (
        <NoteEditor key={params.toString()} editor={editor} cancel={back} commit={commit} confirmDelete={() => setDeleting(true)} />
      ) : person?.kind === "person" ? (
        <>
          <div className="list">
            <Card title="Now" text={person.text} locked={person.locked} onClick={() => show({ edit: person.id }, true)} />
            <PersonQuotes character={person.character_id} />
            <h2 className="sub">History</h2>
            {!person.history.length && <p>Nothing here yet.</p>}
            {person.history.map((line, i) => (
              <button className="entry" key={i} onClick={() => show({ edit: person.id, line: String(i) }, true)}>
                <span className="when">Chapter {line.chapter}</span>{line.text}
              </button>
            ))}
          </div>
          <p className="hint">Tap a line to correct it, or to unpin a remembered line.</p>
          <button className="btn gold" onClick={() => show({ edit: person.id }, true)}><NoteIcon name="pen" />Edit note</button>
        </>
      ) : (
        <>
          <div className="kinds" role="group" aria-label="Kind of note" inert={!!confirming}>
            {tabs.map((name, i) => (
              <button key={name} aria-pressed={i === tab} onClick={() => show({}, true, i)}>{name}</button>
            ))}
          </div>
          <div className="list" data-tab={tabs[tab]} key={tab} inert={!!confirming}>
            <List tab={tab} open={show} />
          </div>
          {confirming && note ? (
            <section className="confirm" role="alertdialog" aria-labelledby="delete-title">
              <h2 id="delete-title">{editor?.type === "history" ? "Delete this history line?" : `Delete "${note.name}"?`}</h2>
              <p>The storyteller will stop using this {editor?.type === "history" ? "line" : "note"}. This can't be undone.</p>
              <div className="row">
                <button className="btn" onClick={back}>Keep it</button>
                <button className="btn danger" onClick={() => commit(editor?.type === "history"
                  ? editHistory(progress, note.id, index, null) : deleteNote(progress, note.id))}>Delete</button>
              </div>
            </section>
          ) : (
            <>
              <p className="hint">{hints[tab]}</p>
              {kind && <button className="btn gold" onClick={() => show({ new: "yes" })}>
                <NoteIcon name="plus" />{kind === "thread" ? "Add a thread" : "Add a note"}
              </button>}
            </>
          )}
        </>
      )}
    </main>
  );
}
