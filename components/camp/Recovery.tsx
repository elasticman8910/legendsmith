"use client";

import { useContext, useEffect, useRef } from "react";
import { closeRoad } from "../../src/story/road";
import { expiring, pinQuest } from "../../src/story/quests";
import { baseAward } from "../../src/story/progress";
import { useSearchParams } from "next/navigation";
import { changeDifficulty, remedy, restDay, treat, type Rest } from "../../src/story/telling";
import { memberName } from "../../src/story/lineupBattle";
import { useStory } from "../StorySession";
import { Icon } from "../BattleIcon";
import { QuestPool } from "./QuestPool";

export function RestLabel({ rest }: { rest: Rest }) {
  if (rest.behind) return <><span className="rest-mark wounded">Catching up</span> {rest.left === 1 ? "Arrives tomorrow" : "Arrives in 2 days"}</>;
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
  const { story, progress, update } = useStory();
  const sheet = useSearchParams().get("confirm");
  const easy = progress.mode === "easy";
  const current = easy ? "Easy" : "Standard";
  const target = easy ? "Standard" : "Easy";
  const allowed = !progress.mode_changed && progress.mode !== "hardcore";
  const open = (what: string) => history.pushState({ confirmation: true }, "", "?settings&confirm=" + what);
  const close = () => history.state?.confirmation ? history.back() : history.replaceState(null, "", "?settings");
  return <main className="camp settings">
    <header><button className="camp-back" onClick={back}><Icon name="back" />Camp</button>
      <h1>Settings</h1><div className="turn">This story</div></header>
    <section><h2>How this story is played</h2>
      {progress.story_mode ? <b>Story mode</b> :
        <button role="switch" aria-checked={false} onClick={() => open("story")}>Story mode<span aria-hidden="true" /></button>}
      <p>Send a party and hear how it went. Change what happened, the enemies' levels and the XP. You can still fight any battle yourself.</p>
      {progress.story_mode && <strong>✓ On for the rest of this story</strong>}
    </section>
    {story.places && <section className="encounters">
      <button role="switch" aria-checked={!!progress.random_encounters} onClick={() => {
        const { random_encounters, ...off } = progress;
        update({ ...(random_encounters ? closeRoad(off) : { ...off, random_encounters:true as const }),
          updated_at:new Date().toISOString() });
      }}>Random encounters<span aria-hidden="true" /></button>
      <p>Now and then something happens on the road. You choose whether to stop.</p>
    </section>}
    <section><h2>Difficulty <small>{current}</small></h2>
      <p>{easy ? "Nobody dies in a fight." : "A unit that is not helped in time dies. A badly hurt unit must rest."}{" "}
        {allowed ? "You can change this once in this story." : "You have already changed this."}</p>
      {allowed && <button className="difficulty-change" onClick={() => open("difficulty")}>Change to {target}</button>}
    </section>
    {sheet === "story" && !progress.story_mode &&
      <Confirm title="Turn on Story mode?" cancel="Not now" action="Turn on" back={close}
        accept={() => update({ ...progress, story_mode: true, updated_at: new Date().toISOString() })}>
        <p>Send a party, or fight any battle yourself</p>
        <p>Choose the enemies' levels and the XP</p>
        <p>It stays on for the rest of this story</p>
      </Confirm>}
    {sheet === "difficulty" && allowed &&
      <Confirm title={"Change to " + target + "?"} cancel={"Keep " + current} action={"Change to " + target}
        back={close} accept={() => update(changeDifficulty(progress, new Date().toISOString()))}>
        <p>{easy ? "A unit that is not helped in time dies" : "Nobody dies in a fight from now on"}</p>
        <p>{easy ? "If you lose a story battle, you must fight it again" : "Those who have died stay dead"}</p>
        <p>This is your one change. It cannot be changed back</p>
      </Confirm>}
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
  const last = expiring(progress.quests);
  return <Confirm title="Rest for a day?" cancel="Stay up" action={<><Moon />Rest</>} back={back}
    accept={() => update(restDay(progress, pool, new Date().toISOString(), story))}>
      {progress.resting.map(rest => {
        const {character,left} = rest;
        const member = progress.party.find(m => m.character === character)!;
        if (rest.behind) return <p key={character}>{memberName(story, member)} · <RestLabel rest={rest} /></p>;
        return <p key={character}>{memberName(story, member)} will {left === 1 ? "be ready" : "need 1 more day"}</p>;
      })}
      <Warnings />
      {!last.length && !progress.resting.length && <p>Nothing here will change but the day.</p>}
  </Confirm>;
}

export function Confirm({ title, cancel, action, disabled, back, accept, children }: {
  title: React.ReactNode; cancel: string; action?: React.ReactNode; disabled?: boolean; back: () => void; accept?: () => void; children: React.ReactNode;
}) {
  const done = useRef(false);
  function close(apply = false) {
    if (done.current) return;
    done.current = true;
    if (apply) accept?.();
    back();
  }
  const sheet = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const confirm = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const dialog = sheet.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={sheet} className="rest-sheet" aria-labelledby="rest-title"
    onCancel={event => { event.preventDefault(); close(); }}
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
    <h2 id="rest-title">{title}</h2>
    <div className="rest-list" tabIndex={0} ref={list}>
      {children}
    </div>
    <div className="quest-actions">
      <button autoFocus ref={!action || disabled ? confirm : undefined} onClick={() => close()}>{cancel}</button>
      {action && <button className="gold" ref={disabled ? undefined : confirm} disabled={disabled} onClick={() => close(true)}>{action}</button>}
    </div>
  </dialog>;
}

export function Warnings({ except, days }: { except?: string; days?: number }) {
  const { progress, update } = useStory();
  const pool = useContext(QuestPool);
  const rows = expiring(progress.quests,except,days);
  if (!rows.length) return null;
  const old = pool.find(q => q.id === progress.quests.pinned);
  const content = <>
    <h3 className="urgent">{days ? "Gone before you arrive" : except ? "Gone when they return" : "Gone by morning"}</h3>
    {old && <p>Pinning this lets go of {old.title}</p>}
    {rows.map(o => {
      const q = pool.find(q => q.id === o.quest)!;
      const difficulty = q.difficulty === "even" ? "Medium" : q.difficulty[0].toUpperCase() + q.difficulty.slice(1);
      return <div className="last-day" key={q.id}><span>{q.title}
        <small>{difficulty} · {days ? o.days + (o.days === 1 ? " day left" : " days left") : baseAward(q.difficulty) + " XP"}</small></span>
        <button onClick={() => update({ ...progress, quests: pinQuest(progress.quests,q.id) })}>Pin</button>
      </div>;
    })}
  </>;
  return except ? <section>{content}</section> : content;
}
