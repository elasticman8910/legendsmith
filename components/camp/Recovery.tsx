"use client";

import { useContext, useEffect, useRef } from "react";
import { remedy, restDay, treat, type Rest } from "../../src/story/telling";
import { memberName } from "../../src/story/lineupBattle";
import { useStory } from "../StorySession";
import { Icon } from "../BattleIcon";
import { QuestPool } from "./QuestPool";

export function RestLabel({ rest }: { rest: Rest }) {
  return <>Misses {rest.left} {rest.left === 1 ? "battle" : "battles"} <span className={"rest-mark " + rest.fate}>
    {rest.fate === "wounded" ? "Wounded" : "Downed"}</span></>;
}

export function Treatment({ id }: { id: string }) {
  const { progress, update } = useStory();
  const item = remedy(progress, id);
  if (!item) return null;
  return <button className="treat" onClick={() => update(treat(progress, id, new Date().toISOString()))}>
    Use {item.name}<small>{item.count} left</small>
  </button>;
}

export function Settings({ back }: { back: () => void }) {
  const { progress, update } = useStory();
  return <main className="camp settings">
    <header><button className="camp-back" onClick={back}><Icon name="back" />Camp</button>
      <h1>Settings</h1><div className="turn">This story</div></header>
    <section><h2>How this story is played</h2>
      <button role="switch" aria-checked={progress.story_mode} onClick={() =>
        update({ ...progress, story_mode: !progress.story_mode, updated_at: new Date().toISOString() })}>
        Story mode<span aria-hidden="true" />
      </button>
      <p>Send a party on a quest or into battle and hear how it went. You can change what happened. You can still fight any battle yourself.</p>
    </section>
    <section><h2>When a unit goes down</h2>
      <b>{progress.mode === "easy" ? "Easy" : "Standard"}</b>
      <p>Chosen at the start of the story.</p>
    </section>
  </main>;
}

export function Moon() {
  return <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
    <path d="M20 16A10 10 0 0 1 8 3a10 10 0 1 0 12 13Z" />
  </svg>;
}

export function RestSheet({ back }: { back: () => void }) {
  const { progress, story, update } = useStory();
  const pool = useContext(QuestPool);
  const expiring = progress.quests.board.filter(o => o.days === 1);
  const sheet = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={sheet} className="rest-sheet" aria-labelledby="rest-title"
    onCancel={event => { event.preventDefault(); back(); }}
    onKeyDown={event => {
      if (event.key !== "Tab") return;
      // Keep Tab inside the sheet even when the browser would focus its toolbar.
      const first = list.current!;
      const last = confirm.current!;
      if (event.target === (event.shiftKey ? first : last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    }}>
    <h2 id="rest-title">Rest for a day?</h2>
    <div className="rest-list" tabIndex={0} ref={list}>
      {progress.resting.map(({character,left}) => {
        const member = progress.party.find(m => m.character === character)!;
        return <p key={character}>{memberName(story, member)} will {left === 1 ? "be ready" : "need 1 more day"}</p>;
      })}
      {!!expiring.length && <><h3 className="urgent">Gone by morning:</h3>
        {expiring.map(o => <p key={o.quest}>{pool.find(q => q.id === o.quest)?.title}</p>)}</>}
      {!expiring.length && !progress.resting.length && <p>Nothing here will change but the day.</p>}
    </div>
    <div className="quest-actions">
      <button autoFocus onClick={back}>Stay up</button>
      <button className="gold" ref={confirm} onClick={() => {
        update(restDay(progress, pool, new Date().toISOString()));
        back();
      }}><Moon />Rest</button>
    </div>
  </dialog>;
}
