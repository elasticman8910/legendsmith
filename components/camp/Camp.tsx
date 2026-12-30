"use client";

import Quests from "./Quests";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { itemsById } from "../../src/translate/itemRegistry";
import { Badge, Icon } from "../BattleIcon";
import { UnitSheet } from "../Prepare";
import { useStory } from "../StorySession";
import { itemName } from "./Loadouts";
import { campParty } from "./party";

export default function Camp() {
  const { story, progress, started, update } = useStory();
  const params = useSearchParams();
  const router = useRouter();
  const reader = "/story/" + story.id;
  const blocked = started || progress.finished || !progress.party.length;
  useEffect(() => {
    if (blocked) router.replace(reader);
  }, [blocked, reader, router]);
  if (blocked) return null;

  const { groups, rows, slots } = campParty(story, progress, undefined, update);
  const stash = params.get("tab") === "stash";
  const quests = params.get("tab") === "quests";
  const member = rows.find(row => row.id === params.get("unit"));
  function show(query = "") {
    history.replaceState(null, "", reader + "/camp" + query);
    window.scrollTo(0, 0);
  }
  if (member) return <UnitSheet member={member} {...member.sheet} backLabel="Camp" back={() => show()} />;

  const board = <Quests id={params.get("quest")} show={show} />;
  if (quests && progress.quests.board.some(o => o.quest === params.get("quest"))) return board;
  return <main className="camp">
    <header>
      <Link href={reader} replace><Icon name="back" />Story</Link>
      <h1>{quests ? "Quests" : "Camp"}</h1>
      <div className="turn">{!quests && rows.length + " in the party · "}Day {progress.day}</div>
    </header>
    {quests ? board : stash ? <>
      <section>
        <h2>Stash</h2>
        {!progress.bag.length && <p>The stash is empty.</p>}
        {progress.bag.map(({ id, count }) => {
          const item = itemsById.get(id)!;
          const names = rows.filter(row => slots[row.id].includes(id)).map(row => row.name);
          return <div className="camp-stack" key={id}>
            <Icon name="items" />
            <div><b>{item.name}</b><small>{item.description.split(" · ")[0]}</small>
              {names.length > 0 && <small>{names.join(", ")}</small>}</div>
            <strong>{count}</strong>
          </div>;
        })}
      </section>
      {!!progress.bag.length && <p>Names show who carries each item.</p>}
    </> : groups.map(group => <section key={group.title}>
      <h2>{group.title}<small>{group.ids.length}</small></h2>
      {group.ids.map(id => {
        const row = rows.find(member => member.id === id)!;
        return <button className="camp-member" key={id} onClick={() => show("?unit=" + encodeURIComponent(id))}>
          <Badge unit={{ rosterRef: row.unit, name: row.name, faction: "ally",
            promotedLetters: row.sheet.choice.promotion?.letters }} />
          <span>{row.sheet.eligible && <strong className="promotable">Can promote</strong>}
            <b>{row.name}</b><small>{row.className} · Lv {row.sheet.level}</small>
            <span className="camp-gear">
              <span><Icon name="attack" />{row.held.name}</span>
              {slots[id].map((item, index) => <span key={index} className={item ? "" : "empty"}>
                <Icon name="items" />{itemName(item)}</span>)}
            </span>
          </span>
          <span aria-hidden="true">›</span>
        </button>;
      })}
    </section>)}
    <nav aria-label="Camp">
      <button aria-pressed={!stash && !quests} onClick={() => show()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="4" />
          <path d="M2 21v-3a7 6 0 0 1 14 0v3M16 3a4 4 0 0 1 0 8m2 2q4 1 4 6" /></svg>Party
      </button>
      <button aria-pressed={stash} onClick={() => show("?tab=stash")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16l2 14H2zM8 7V5a4 4 0 0 1 8 0v2" /></svg>Stash
      </button>
      <button aria-pressed={quests} onClick={() => show("?tab=quests")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5a3 3 0 0 1 3-3h10v15M6 5v13m3 4a3 3 0 0 1-3-3v-2h13v2a3 3 0 0 1-3 3zM10 7h6m-6 5h5" /></svg>Quests
      </button>
    </nav>
  </main>;
}
