"use client";

import { useContext } from "react";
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

export function RestSheet({ back }: { back: () => void }) {
  const { progress, story, update } = useStory();
  const pool = useContext(QuestPool);
  const expiring = progress.quests.board.filter(o => o.days === 1);
  return <main className="camp settings">
    <header><h1>Rest for a day?</h1><div className="turn">Day {progress.day}</div></header>
    <section>
      {progress.resting.map(({character,left}) => {
        const member = progress.party.find(m => m.character === character)!;
        return <p key={character}>{memberName(story, member)} will {left === 1 ? "be ready" : "need 1 more day"}</p>;
      })}
      {!!expiring.length && <><h2 className="urgent">Gone by morning:</h2>
        {expiring.map(o => <p key={o.quest}>{pool.find(q => q.id === o.quest)?.title}</p>)}</>}
      {!expiring.length && !progress.resting.length && <p>Nothing here will change but the day.</p>}
    </section>
    <div className="quest-actions">
      <button onClick={back}>Stay up</button>
      <button className="gold" onClick={() => {
        update(restDay(progress, pool, new Date().toISOString()));
        back();
      }}>Rest</button>
    </div>
  </main>;
}
