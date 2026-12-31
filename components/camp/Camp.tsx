"use client";

import { useOptimize } from "./Optimize";
import { Moon, RestLabel, RestSheet, Settings, Treatment } from "./Recovery";
import Quests from "./Quests";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";
import { itemsById } from "../../src/translate/itemRegistry";
import { Badge, Icon } from "../BattleIcon";
import { UnitSheet } from "../Prepare";
import { useStory } from "../StorySession";
import { GearStash, Pictures } from "./Gear";
import { useState } from "react";
import { campParty } from "./party";

export default function Camp() {
  const { story, progress, started, update, pick } = useStory();
  const [items, setItems] = useState(false);
  const params = useSearchParams();
  const router = useRouter();
  const reader = "/story/" + story.id;
  const blocked = started || progress.finished || !progress.party.length;
  useEffect(() => {
    if (blocked) router.replace(reader);
  }, [blocked, reader, router]);

  const { groups, rows, slots } = campParty(story, progress, undefined, update);
  const lineup = progress.battles.at(-1)?.lineup.filter(id => rows.some(r => r.id === id)) ?? rows.map(r => r.id);
  const upgrades = useOptimize(rows[0]?.sheet.equipment,lineup);
  if (blocked) return null;
  if (upgrades.page) return upgrades.page;
  const stash = params.get("tab") === "stash";
  const quests = params.get("tab") === "quests";
  const member = rows.find(row => row.id === params.get("unit"));
  function show(query = "") {
    if (!query.includes("quest=")) pick(undefined);
    history.replaceState(null, "", reader + "/camp" + query);
    window.scrollTo(0, 0);
  }
  const canRest = !!progress.battles.length || !!progress.resting.length;
  if (params.has("settings")) return <Settings back={() => show()} />;

  if (member) return <UnitSheet member={member} upgrades={upgrades} {...member.sheet} backLabel="Camp" back={() => show()} />;

  const board = <Quests id={params.get("quest")} show={show} />;
  if (quests && progress.quests.board.some(o => o.quest === params.get("quest"))) return board;
  return <main className="camp">
    <header>
      <Link href={reader} replace><Icon name="back" />Story</Link>
      {!quests && !stash && <button className="settings-link" aria-label="Settings" onClick={() => show("?settings")}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M10 2h4l.7 2.7 2 .9L19 4.3l2.7 3-1.5 2.3.7 1.7 2.1.7-.6 4-2.5.1-1.4 1.8.6 2.3-3.6 1.7-1.7-2H11l-1.6 2L6 20.2l.5-2.3-1.6-1.8-2.6-.1-.8-4 2.4-.7.7-1.7-1.5-2.3 2.7-3 2.3 1.3 1.4-.9Z" />
          <circle cx="12" cy="12" r="3.5"/>
        </svg>
      </button>}
      <h1>{quests ? "Quests" : "Camp"}</h1>
      <div className="turn">{!quests && rows.length + " in the party · "}Day {progress.day}</div>
    </header>
    {!quests && !stash && upgrades.card}
    {quests ? board : stash ? <>
      <div className="quest-actions stash-tabs">
        <button aria-pressed={!items} onClick={() => setItems(false)}>Gear</button>
        <button aria-pressed={items} onClick={() => setItems(true)}>Items</button>
      </div>
      {!items ? <GearStash {...rows[0].sheet.equipment} /> : <><section>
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
    </>}</> : groups.map(group => <section key={group.title}>
      <h2>{group.title}<small>{group.ids.length}</small></h2>
      {group.ids.map(id => {
        const row = rows.find(member => member.id === id)!;
        return <div className="camp-row" key={id}><button className="camp-member" onClick={() => show("?unit=" + encodeURIComponent(id))}>
          <Badge unit={{ rosterRef: row.unit, name: row.name, faction: "ally",
            promotedLetters: row.sheet.choice.promotion?.letters }} />
          <span>{row.sheet.eligible && <strong className="promotable">Can promote</strong>}
            <b>{row.name}</b><small>{row.className} · Lv {row.sheet.level}{row.rest && <> · <RestLabel rest={row.rest} /></>}</small>
            <Pictures user={row.sheet.equipment.user} />
          </span>
          {upgrades.arrow(id)}
        </button>
        {row.rest && <Treatment id={id} />}</div>;
      })}
    </section>)}
    {!quests && !stash && canRest && <>
      <button className="day-end" aria-haspopup="dialog"
        onClick={() => history.pushState({ restSheet: true }, "", "?rest")}>
        <Moon />Rest for a day
      </button>
      {params.has("rest") && <RestSheet back={() => history.state?.restSheet ? history.back() : show()} />}
    </>}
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
