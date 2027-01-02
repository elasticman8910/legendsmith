"use client";

import "./map.css";
import Trade, { useTradeGuard } from "./Trade";
import { Coin } from "./Gold";
import { market } from "../../src/story/trade";
import MapTab from "./Map";
import Place from "./Place";
import { Road, TravelSheet } from "./Travel";
import { useOptimize } from "./Optimize";
import { Moon, RestLabel, RestSheet, Settings, Treatment } from "./Recovery";
import Quests from "./Quests";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { itemsById } from "../../src/translate/itemRegistry";
import { Badge, Icon } from "../BattleIcon";
import { UnitSheet } from "../Prepare";
import { pendingRoad } from "../../src/story/road";
import { onMap } from "../../src/story/trips";
import { useStory } from "../StorySession";
import { GearStash, Pictures } from "./Gear";
import { campParty } from "./party";

export default function Camp() {
  const { story, progress, started, update, pick } = useStory();
  const [road, setRoad] = useState(false);
  const [items, setItems] = useState(false);
  const guardTrade = useTradeGuard();
  const params = useSearchParams();
  const router = useRouter();
  const reader = "/story/" + story.id;
  useEffect(() => { if (!params.has("place")) setRoad(false); }, [params]);
  const mapOnly = !!story.places && !progress.party.length;
  const blocked = started || progress.finished || (!progress.party.length && !mapOnly);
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
  const here = story.places?.find(p => p.id === progress.place);
  const map = !!here && (mapOnly || params.get("tab") === "map");
  const trade = !map && params.get("tab") === "trade";
  const party = !map && !quests && !stash && !trade;
  const town = trade && market(story,progress).name;
  const member = rows.find(row => row.id === params.get("unit"));
  function show(query = "") {
    if (!query.includes("quest=")) pick(undefined);
    const path = reader + "/camp" + query;
    if (here && (query.includes("quest=") || params.has("place"))) history.pushState(null,"",path);
    else history.replaceState(null, "", path);
    window.scrollTo(0, 0);
  }
  const canRest = !!progress.battles.length || !!progress.resting.length;
  const tab = trade ? "?tab=trade" : map ? "?tab=map" : stash ? "?tab=stash" : quests ? "?tab=quests" : "";
  if (params.has("settings")) return <Settings back={() => show(tab)} />;

  if (member) return <UnitSheet member={member} upgrades={upgrades} {...member.sheet} backLabel="Camp" back={() => show()} />;

  function badge(row: typeof rows[number]) {
    return <Badge unit={{ rosterRef: row.unit, name: row.name, faction: "ally",
      promotedLetters: row.sheet.choice.promotion?.letters }} />;
  }
  const to = story.places?.find(p => p.id === params.get("travel") && onMap(story, progress, p.id) && p !== here);
  const sheet = to && <TravelSheet to={to} badge={id => badge(rows.find(row => row.id === id)!)} arrive={() => {
    history.replaceState(null, "", "?place");
    setRoad(true);
    window.scrollTo(0,0);
  }} />;
  // Replace the tabs in the same render as the trip, before search params catch up.
  if (here && progress.trips?.length && (road || (params.has("place") && pendingRoad(progress)))) {
    return <Road place={here} show={setRoad} />;
  }
  if (here && params.has("place")) {
    return <Place place={here} show={show} map={() => history.replaceState(null,"","?tab=map")} />;
  }
  const board = <Quests sheet={sheet} id={params.get("quest")} show={show} />;
  if (quests && progress.quests.board.some(o => o.quest === params.get("quest"))) return board;
  return <main className={map ? "camp atlas" : "camp"} onClickCapture={trade ? guardTrade : undefined}>
    <header>
      <Link href={reader} replace><Icon name="back" />Story</Link>
      <button className="settings-link" aria-label="Settings" onClick={() => show(tab ? tab + "&settings" : "?settings")}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <path d="M10 2h4l.7 2.7 2 .9L19 4.3l2.7 3-1.5 2.3.7 1.7 2.1.7-.6 4-2.5.1-1.4 1.8.6 2.3-3.6 1.7-1.7-2H11l-1.6 2L6 20.2l.5-2.3-1.6-1.8-2.6-.1-.8-4 2.4-.7.7-1.7-1.5-2.3 2.7-3 2.3 1.3 1.4-.9Z" />
          <circle cx="12" cy="12" r="3.5"/>
        </svg>
      </button>
      <h1>{map ? story.title : trade ? "Trade" : quests ? "Quests" : "Camp"}</h1>
      {trade || stash ? <div className="turn purse">
        {town && <span>Market of {town}</span>}
        {stash && <span>{rows.length} in the party · Day {progress.day}</span>}
        {(town || stash) && " · "}<Coin amount={progress.gold}/>
      </div> : <div className="turn">{party && rows.length + " in the party · "}Day {progress.day}{quests && here && " · " + here.name}</div>}
    </header>
    {party && upgrades.card}
    {map ? <MapTab look={() => history.pushState(null, "", "?place")} /> : trade ? <Trade/> : quests ? board : stash ? <>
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
          {badge(row)}
          <span>{row.sheet.eligible && <strong className="promotable">Can promote</strong>}
            <b>{row.name}</b><small>{row.className} · Lv {row.sheet.level}{row.rest && <> · <RestLabel rest={row.rest} /></>}</small>
            <Pictures user={row.sheet.equipment.user} />
          </span>
          {upgrades.arrow(id)}
        </button>
        {row.rest && <Treatment id={id} />}</div>;
      })}
    </section>)}
    {party && canRest && <>
      <button className="day-end" aria-haspopup="dialog"
        onClick={() => history.pushState({ restSheet: true }, "", "?rest")}>
        <Moon />Rest for a day
      </button>
      {params.has("rest") && <RestSheet back={() => history.state?.restSheet ? history.back() : show()} />}
    </>}
    {!mapOnly && <nav aria-label="Camp">
      {here && <button aria-pressed={map} onClick={() => show("?tab=map")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 5l7-3 6 3 7-3v17l-7 3-6-3-7 3zM9 2v17m6-14v17"/></svg>Map</button>}
      <button aria-pressed={party} onClick={() => show()}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="7" r="4" />
          <path d="M2 21v-3a7 6 0 0 1 14 0v3M16 3a4 4 0 0 1 0 8m2 2q4 1 4 6" /></svg>Party
      </button>
      <button aria-pressed={stash} onClick={() => show("?tab=stash")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16l2 14H2zM8 7V5a4 4 0 0 1 8 0v2" /></svg>Stash
      </button>
      <button aria-pressed={quests} onClick={() => show("?tab=quests")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5a3 3 0 0 1 3-3h10v15M6 5v13m3 4a3 3 0 0 1-3-3v-2h13v2a3 3 0 0 1-3 3zM10 7h6m-6 5h5" /></svg>Quests
      </button>
      <button aria-pressed={trade} onClick={() => show("?tab=trade")}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 11v10h18V11M2 8l2-5h16l2 5q0 5-5 2-2 3-5 0-3 3-5 0-5 3-5-2ZM8 3 7 9m5-6v6m4-6 1 6M3 15h18M10 15v6"/></svg>Trade
      </button>
    </nav>}
    {sheet}
  </main>;
}
