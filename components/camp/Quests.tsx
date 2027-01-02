"use client";

import { useSearchParams } from "next/navigation";
import { pieces } from "../../src/story/gear";
import { askTravel, duration } from "./Travel";
import { pinQuest, questDistance, tooLate } from "../../src/story/quests";
import { Confirm, Warnings } from "./Recovery";
import { Reward } from "./Reward";
import SendParty from "./SendParty";
import Link from "next/link";
import { useContext } from "react";
import { formatGold } from "./Gold";
import { questGold } from "../../src/story/trade";
import { baseAward } from "../../src/story/progress";
import type { Notice } from "../../src/story/quests";
import { TEST_TOOLS } from "../../src/story/testTools";
import { itemsById } from "../../src/translate/itemRegistry";
import { useStory } from "../StorySession";
import { QuestPool } from "./QuestPool";

const labels = { easy: "Easy", even: "Medium", hard: "Hard", horde: "Horde", "mini-boss": "Mini-boss", boss: "Boss" };
const icons = {
  Hunt: "M9 14 19 3h2v3L11 16m-5-5 8 8M9 15l-6 6m0-3 3 3",
  Bounty: "M7 17C0 16 2 3 12 3s12 13 5 14v4H7zm3 1v3m4-3v3M7 11a1 1 0 1 0 2 0 1 1 0 1 0-2 0m8 0a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  Watch: "M12 2 3 6q0 11 9 16 9-5 9-16zM12 3v17",
  Rescue: "M8 7a4 4 0 1 1 8 0 4 4 0 1 1-8 0M4 21a8 8 0 0 1 16 0",
  Ambush: "M2 12Q12-2 22 12 12 26 2 12zm7 0a3 3 0 1 0 6 0 3 3 0 1 0-6 0",
};
export function Kind({ q, iconOnly }: { q: Notice; iconOnly?: boolean }) {
  return <span className="quest-kind">
    <svg viewBox="0 0 24 24" aria-hidden="true">
      {q.paw || q.kind === "Great Hunt" ? <g fill="currentColor" stroke="none">
        {[4,9,15,20].map(x => <ellipse key={x} cx={x} cy={x===4||x===20 ? 10 : 6} rx="2.2" ry="3.4" />)}
        <path d="M5 18q7-15 14 0c1 6-5 2-7 2s-8 4-7-2" /></g> : <path d={icons[q.kind]} />}
    </svg>{!iconOnly && q.kind}
  </span>;
}

export default function Quests({ id, show, local, sheet }: { sheet?: React.ReactNode; local?: boolean; id: string | null; show: (query: string) => void }) {
  const confirm = useSearchParams().has("pin");
  const { story, progress, update, finishQuest } = useStory();
  const pool = useContext(QuestPool);
  const pinned = progress.quests.pinned;
  const board = progress.quests.board.flatMap(o => {
    const q = pool.find(n => n.id === o.quest);
    if (!q) return [];
    const days = pinned === q.id ? <strong>Pinned</strong> : <span className={o.days === 1 ? "urgent" : ""}>{o.days} {o.days === 1 ? "day" : "days"} left</span>;
    const badge = <span className={"difficulty " + q.difficulty}>{labels[q.difficulty]}</span>;
    const site = story.places?.find(p => p.id === o.at);
    const distance = questDistance(story, progress, o);
    return [{ ...o, q, days, badge, site, distance, late: tooLate(story, progress, o), xp: baseAward(q.difficulty), gold: questGold(q,o.level), item: pieces.get(o.piece ?? "")?.name ?? (q.item && itemsById.get(q.item)!.name) }];
  });
  board.sort((a,b) => Number(b.quest === pinned) - Number(a.quest === pinned) || a.distance - b.distance);
  const here = "?tab=quests";
  const nearby = board.filter(o => !o.distance);
  const away = board.filter(o => o.distance);
  const opened = local && nearby.length === 1 ? nearby[0] : board.find(row => row.q.id === id);
  const open = (quest: string) => show(here + "&quest=" + quest);
  if (opened) {
    const { q, badge, days, level, size, xp, gold, item } = opened;
    if (local) return <section className="site-quest">
      <h2>{q.title}{badge}</h2><p>{q.text}</p>
      <p><strong>{xp} XP · {formatGold(gold)} gold</strong>{item && " · " + item} · party of up to {size}</p>
      <div className="quest-actions"><button onClick={() => history.replaceState(null,"","?tab=map")}>Leave it</button>
        {progress.story_mode ? <button className="gold" onClick={() => open(q.id)}>Choose party</button>
          : progress.party.length > progress.resting.length ? <Link href={"/story/" + story.id + "/quest?id=" + q.id}>Choose party</Link>
          : <button disabled>Choose party</button>}
      </div>
    </section>;
    const goal = q.goal.type === "survive" ? "Hold out for " + q.goal.turns + " turns"
      : q.goal.type === "defeat_all" ? "Defeat every enemy"
      : q.kind === "Great Hunt" ? "Bring down the beast" : "Bring down their leader";
    const ready = progress.party.filter(m => !progress.resting.some(r => r.character === m.character));
    function skip(outcome: "victory" | "defeat") {
      finishQuest(q.id, ready.slice(0,size).map(m => m.character), { outcome, unit_fates: {}, items_used: [] });
    }
    const sections = (amount: number) => <>
      {sheet}
      <section><h2>{q.title}</h2>{badge}{opened.site && <small>{opened.site.name} · {opened.distance ? duration(opened.distance) : "you are here"}</small>}<p>{q.text}</p></section>
      <section><h2>Objective</h2><p>{goal}</p>{q.guest && <p>{q.guest} must stay standing</p>}<small>Party of up to {size}</small></section>
      <section><h2>Rewards</h2><p><strong>{amount ? amount + " XP each" : "No XP"} · {formatGold(gold)} gold</strong>{!opened.piece && item && " · " + item}</p>
        {opened.piece && <Reward id={opened.piece}/>}</section>
    </>;
    const travel = opened.distance ? <button className="gold" disabled={opened.late} onClick={() => askTravel(opened.at!)}>Travel there</button> : null;
    const tools = !opened.distance && TEST_TOOLS && <div className="quest-actions">
      <button disabled={!ready.length} onClick={() => skip("victory")}><small>TEST</small> Skip: done</button>
      <button disabled={!ready.length} onClick={() => skip("defeat")}><small>TEST</small> Skip: failed</button>
    </div>;
    const pin = () => update({...progress, quests: pinQuest(progress.quests,q.id)});
    const replacing = pinned && pinned !== q.id && pool.find(n => n.id === pinned);
    const close = () => history.state?.pinSheet ? history.back() : show(here + "&quest=" + id);
    const heading = <>
      <button className="pin-quest" aria-pressed={q.id === pinned}
        onClick={() => replacing ? history.pushState({pinSheet:true},"",location.href + "&pin") : pin()}>
        {q.id === pinned ? "Pinned" : "Pin"}
      </button>
      {confirm && replacing && <Confirm title="Pin this quest?" cancel="Not now" action="Pin it" accept={pin} back={close}>
        <p>This lets go of {replacing.title}</p>
      </Confirm>}
      <h1><Kind q={q} /></h1><div className="turn">Level {level} · {days}</div></>;
    if (progress.story_mode) return <SendParty key={q.id} title={q.title} quest={q} tools={tools} travel={travel} late={opened.late}
      back={() => show(here)} heading={heading}
      instruction={{ type: "battle", optionalHero: true, lineup: { max: size }, level, victory: here, defeat: here }}>
      {sections}
    </SendParty>;
    return <main className="camp notice">
      <header>{heading}</header>
      {sections(xp)}
      {!opened.distance && <Warnings except={q.id}/>}
      {opened.late && <p>It will be over before you get there.</p>}
      {!ready.length && <p>Everyone is resting.</p>}
      <div className="quest-actions">
        <button onClick={() => show(here)}>Leave it</button>
        {travel ?? (ready.length ? <Link href={"/story/" + story.id + "/quest?id=" + q.id}>Choose party</Link>
          : <button disabled>Choose party</button>)}
      </div>
      {tools}
    </main>;
  }
  function group(rows: typeof board, title?: string) {
    if (!rows.length) return null;
    return <>
      {title && <h2>{title}</h2>}
      {rows.map(({ q, badge, days, level, xp, gold, item, site, distance }) =>
        <button className={q.id === pinned ? "quest-pinned" : ""} key={q.id} onClick={() => open(q.id)}>
          <span><Kind q={q} />{badge}</span>
          <b>{q.title}</b><small>{site ? site.name + " · " + (distance ? duration(distance) : "you are here") : q.hook}</small>
          <span className="quest-meta"><strong>{xp} XP · {formatGold(gold)} gold</strong>Level {level}{item && <span>{item}</span>}{days}</span>
        </button>)}
    </>;
  }
  if (local && !nearby.length) return null;
  return <div className="quest-board">
    {!board.length && <p>No word has reached you yet.</p>}
    {group(nearby, !local && progress.place ? "Here" : undefined)}
    {!local && group(away, "A day or more away")}
  </div>;
}
