"use client";

import Link from "next/link";
import { Fragment, useContext, useEffect, useRef, useState } from "react";
import { currentScene } from "../src/story/reader";
import { addRequest, requestsLeft, voice } from "../src/story/storytellers";
import { storytellerHelp } from "../src/story/storytellerHelp";
import { goals } from "./battleGoals";
import NoteIcon from "./notes/NoteIcon";
import { OpenEnds } from "./playtest/PlaytestSession";
import { useStory } from "./StorySession";

type Answer = ReturnType<typeof storytellerHelp>;

function Help({ answer }: { answer: Answer }) {
  return <>
    <p className="reply answer">{answer.text}</p>
    {!!answer.rows.length && <section className="note">
      <h2 className="heading">What can help</h2>
      {answer.rows.map(row => (
        <div className="suggestion" key={row.name}>
          <div><b>{row.name}</b><small>{row.detail}</small></div>
          <Link className="btn" prefetch={false} href={row.href}>{row.button}</Link>
        </div>
      ))}
    </section>}
  </>;
}

export default function Storyteller() {
  const { story, progress, update, battle } = useStory();
  const openEnds = useContext(OpenEnds);
  const [help, setHelp] = useState<{ position: number; answer: Answer }>();
  const [text, setText] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const teller = voice(progress.storyteller);
  const { chapter } = currentScene(story, progress);
  const left = requestsLeft(progress, chapter);
  const disabled = !left || progress.finished;
  const { requests } = progress;

  useEffect(() => {
    if (!list.current) return;
    list.current.scrollTop = list.current.scrollHeight;
    if (help?.position === requests.length) {
      list.current.querySelector(".answer")?.scrollIntoView({ block: "nearest" });
    }
  }, [help, requests]);

  function ask() {
    const ahead = battle?.initialState ? {
      title: battle.title, goal: battle.goalText?.win ?? goals(battle.initialState, "win"),
    } : undefined;
    const answer = storytellerHelp({ ...story, ahead }, progress, openEnds ?? []);
    setHelp({ position: requests.length, answer });
  }

  function send() {
    const next = addRequest(progress, chapter, text, new Date().toISOString());
    if (next === progress) return;
    update(next);
    setText("");
  }

  return <main className="notes-screen chat">
    <header>
      <Link className="back" href={`/story/${story.id}/notes`} replace><NoteIcon name="back" />Notes</Link>
      <h1>{teller.name}</h1>
      <p>{teller.title} · private</p>
    </header>
    <button className="btn ask" onClick={ask}>What should I do next?</button>
    <div className="list" role="log" aria-label="Conversation" ref={list}>
      <p className="reply">{teller.greeting}</p>
      {requests.map((request, i) => <Fragment key={i}>
        {help?.position === i && <Help answer={help.answer} />}
        <p className="request">{request.text}</p>
        <p className="reply">{teller.replies[i % teller.replies.length]}</p>
        <small>Changes the story from your next scene.</small>
      </Fragment>)}
      {!left && <p className="reply">{teller.none}</p>}
      {help?.position === requests.length && <Help answer={help.answer} />}
    </div>
    <form onSubmit={event => { event.preventDefault(); send(); }}>
      <div className="row">
        <textarea className="field" rows={2} maxLength={300} value={text} disabled={disabled}
          aria-label={`Ask or tell ${teller.name}`} placeholder={`Ask or tell ${teller.name}…`}
          onChange={event => setText(event.target.value)} />
        <button className="btn gold fit" disabled={disabled || !text.trim()}>Send</button>
      </div>
      {text.length >= 250 && <small className="count">{text.length} / 300</small>}
      <p className="hint">Asking for help is free · {left} of 5 free requests left</p>
    </form>
  </main>;
}
