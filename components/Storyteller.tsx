"use client";

import Link from "next/link";
import { useContext, useEffect, useLayoutEffect, useRef, useState } from "react";
import { readScene } from "../src/story/reader";
import { addRequest, requestsLeft, storytellers, voice } from "../src/story/storytellers";
import { storytellerHelp } from "../src/story/storytellerHelp";
import { goals } from "./battleGoals";
import NoteIcon from "./notes/NoteIcon";
import { OpenEnds } from "./playtest/PlaytestSession";
import { useStory } from "./StorySession";

type Answer = ReturnType<typeof storytellerHelp>;
type Teller = ReturnType<typeof voice>;
type Message =
  | { kind: "reply" | "divider"; text: string }
  | { kind: "request"; text: string; acknowledgement: string }
  | { kind: "help"; answer: Answer };

function Help({ answer }: { answer: Answer }) {
  const { story } = useStory();
  return <>
    <p className="reply answer">{answer.text}</p>
    {answer.trip && <section className="note" style={{ borderColor: "var(--gold-lo)", background: "#211a10" }}>
      <div className="suggestion" style={{ margin: "0 0 10px", flexWrap: "wrap" }}>
        <h2 className="heading" style={{ flex: "0 1 auto", whiteSpace: "normal" }}>★ {answer.trip.place}</h2>
        <small>{answer.trip.description}</small>
      </div>
      <Link className="btn gold" style={{ width: "fit-content" }} href={`/story/${story.id}/camp?tab=map`}>Open the map</Link>
    </section>}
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

function Bubble({ message }: { message: Message }) {
  if (message.kind === "help") return <Help answer={message.answer} />;
  if (message.kind === "request") return <>
    <p className="request">{message.text}</p>
    <p className="reply">{message.acknowledgement}</p>
    <small>Changes the story from your next scene.</small>
  </>;
  return <p className={message.kind}>{message.text}</p>;
}

function requestBubble(teller: Teller, text: string, index: number): Message {
  return { kind: "request", text, acknowledgement: teller.replies[index % teller.replies.length] };
}

function More({ change }: { change: () => void }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <div className="voice-menu" ref={menu} onKeyDown={event => {
    if (event.key === "Escape") {
      setOpen(false);
      trigger.current?.focus();
    }
  }}>
    <button ref={trigger} aria-label="More" aria-expanded={open} onClick={() => setOpen(!open)}>···</button>
    {open && <button className="btn" onClick={change}>Change storyteller</button>}
  </div>;
}

function ChangeCard({ teller, choose }: { teller: Teller; choose: (next: Teller) => void }) {
  return <section className="note change-voice" aria-labelledby="change-title">
    <h2 className="heading" id="change-title">Change storyteller?</h2>
    <p>What is already told stays in {teller.name}&apos;s voice. The rest will sound different. The requests you have used this chapter stay used.</p>
    {storytellers.filter(other => other !== teller).map(other => (
      <button key={other.id} className="voice-option" onClick={() => choose(other)}>
        <span className="voice-ring" aria-hidden="true">{other.name[0]}</span>
        <em><strong>{other.name}</strong> {other.title}</em>
      </button>
    ))}
    <button className="btn" onClick={() => choose(teller)}>Stay with {teller.name}</button>
  </section>;
}

export default function Storyteller() {
  const { story, progress, update, battle } = useStory();
  const openEnds = useContext(OpenEnds);
  const [text, setText] = useState("");
  const [changing, setChanging] = useState(false);
  const list = useRef<HTMLDivElement>(null);
  const teller = voice(progress.storyteller);
  const { chapter } = readScene(story, progress);
  const left = requestsLeft(progress, chapter);
  const disabled = !left || progress.finished;
  const { requests } = progress;

  // Keep earlier words in their original voice for this visit only.
  const [messages, setMessages] = useState<Message[]>(() => {
    const initial: Message[] = [{ kind: "reply", text: teller.greeting }];
    requests.forEach((request, i) => initial.push(requestBubble(teller, request.text, i)));
    if (!left) initial.push({ kind: "reply", text: teller.none });
    return initial;
  });

  useLayoutEffect(() => {
    if (!list.current) return;
    list.current.scrollTop = list.current.scrollHeight;
    if (messages.at(-1)?.kind === "help") {
      list.current.querySelector(".answer")?.scrollIntoView({ block: "nearest" });
    }
  }, [messages]);

  function ask() {
    const ahead = battle?.initialState ? {
      title: battle.title, goal: battle.goalText?.win ?? goals(battle.initialState, "win"),
    } : undefined;
    const answer = storytellerHelp({ ...story, ahead }, progress, openEnds ?? []);
    setMessages([...messages.filter(m => m.kind !== "help"), { kind: "help", answer }]);
  }

  function send() {
    const next = addRequest(progress, chapter, text, new Date().toISOString());
    if (next === progress) return;
    const chat = [...messages, requestBubble(teller, next.requests[requests.length].text, requests.length)];
    if (left === 1) chat.push({ kind: "reply", text: teller.none });
    setMessages(chat);
    update(next);
    setText("");
  }

  function change() {
    setMessages([...messages, { kind: "reply", text: teller.protest }]);
    setChanging(true);
  }

  function choose(next: Teller) {
    setChanging(false);
    if (next === teller) {
      setMessages([...messages, { kind: "reply", text: teller.stay }]);
      return;
    }
    update({ ...progress, storyteller: next.id });
    setMessages([...messages,
      { kind: "reply", text: teller.go },
      { kind: "divider", text: next.name + " now tells your story" },
      { kind: "reply", text: next.greeting },
    ]);
  }

  return <main className="notes-screen chat">
    <header>
      <Link className="back" href={`/story/${story.id}/notes`} replace><NoteIcon name="back" />Notes</Link>
      <h1>{teller.name}</h1>
      <p>{teller.title} · private</p>
      {!progress.finished && !changing && <More change={change} />}
    </header>
    {!changing && <button className="btn ask" onClick={ask}>What should I do next?</button>}
    <div className="list" role="log" aria-label="Conversation" ref={list}>
      {messages.map((message, i) => <Bubble key={i} message={message} />)}
      {changing && <ChangeCard teller={teller} choose={choose} />}
    </div>
    {!changing && <form onSubmit={event => { event.preventDefault(); send(); }}>
      <div className="row">
        <textarea className="field" rows={2} maxLength={300} value={text} disabled={disabled}
          aria-label={`Ask or tell ${teller.name}`} placeholder={`Ask or tell ${teller.name}…`}
          onChange={event => setText(event.target.value)} />
        <button className="btn gold fit" disabled={disabled || !text.trim()}>Send</button>
      </div>
      {text.length >= 250 && <small className="count">{text.length} / 300</small>}
      <p className="hint">Asking for help is free · {left} of 5 free requests left</p>
    </form>}
  </main>;
}
