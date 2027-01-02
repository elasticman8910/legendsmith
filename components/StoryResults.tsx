"use client";

import { GoldChange } from "./camp/Gold";
import { RestLabel, Treatment } from "./camp/Recovery";
import { Reward } from "./camp/Reward";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { itemsById } from "../src/translate/itemRegistry";
import { growingStats } from "../src/engine/core/focus";
import { classes, memberChoices } from "../src/translate/storyField";
import { fieldMember, memberName } from "../src/story/lineupBattle";
import { canPromote, levelStats, train, xpNeeded } from "../src/story/progress";
import { FocusPicker, statNames } from "./FocusPicker";
import { Badge, Icon } from "./BattleIcon";
import { useStory } from "./StorySession";
import "./prepare.css";
import "./results.css";

export default function StoryResults() {
  const { story, progress, results, update } = useStory();
  const reader = "/story/" + story.id;
  const router = useRouter();
  const [page, show] = useState(-1);
  const [editing, edit] = useState(false);
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    if (!results) router.replace(reader + (params.has("road") ? "/camp?place" : params.has("quest") ? "/camp?tab=quests" : ""));
  }, [results, reader, router]);
  if (!results) return null;
  const heading = results.outcome === "victory" ? "Victory" : "Defeat";
  const rows = results.paid.map(reward => {
    const { member, after, before } = reward;
    const choices = memberChoices(fieldMember(member, progress.setups, [after]), after.level);
    const role = classes.get(choices.ref)!;
    return { ...reward, choices, role, name: memberName(story, member), eligible: canPromote(choices),
      job: choices.promotion?.name ?? role.name, levels: after.level - before.level };
  });
  const raised = rows.filter(r => r.levels);
  function open(index: number) {
    show(index);
    edit(false);
    window.scrollTo(0, 0);
  }
  if (raised[page]) {
    const { member, before, after, levels, choices, role, job, name, eligible } = raised[page];
    const from = levelStats(member, progress.setups, before);
    const to = levelStats(member, progress.setups, after);
    const focus = choices.focus;
    const trained = progress.progress.find(r => r.character === member.character)!.growth.at(-1)!.focus;
    const last = page === raised.length - 1;
    return <main className="prepare results">
      <header>
        <button onClick={() => open(-1)}><Icon name="back" />{heading}</button>
        <h1>{name}</h1><div className="turn">{page + 1} of {raised.length}</div>
      </header>
      <section className="earned">
        <span aria-hidden="true">☆</span>
        <strong>Level {after.level}</strong>
        {levels > 1 && <b>up {levels} levels</b>}
        <p>{job} · Focus: {trained.map(stat => statNames[stat]).join(" + ")}</p>
      </section>
      {editing ? <FocusPicker preset={role.focus!} focus={trained} trained
        change={value => update({ ...progress, progress: train(progress, member.character, value) })} /> :
        <section className="changes">
          {[...focus, ...growingStats.filter(s => !focus.includes(s))].map(stat => {
            const base = from.exact(stat);
            const gain = base ? 100 * (to.exact(stat) / base - 1) : 0;
            return <div key={stat}>
              <span className={focus.includes(stat) ? "trained" : ""}>{statNames[stat]}</span>
              <b>{from.stats[stat]} → {to.stats[stat]}</b>
              <strong>+{gain.toFixed(1)}%</strong>
            </div>;
          })}
        </section>}
      {eligible && <section className="ready"><b>Can promote.</b> Choose a class in Camp when you are ready.</section>}
      <div className="actions">
        <button onClick={() => edit(!editing)}>{editing ? "See stats" : "Change focus"}</button>
        <button className="primary" onClick={() => open(last ? -1 : page + 1)}>{last ? "Done" : "Next"}</button>
      </div>
    </main>;
  }
  const hurt = rows.filter(r => r.hurt && progress.party.some(m => m.character === r.member.character))
    .map(row => ({ ...row, rest: progress.resting.find(r => r.character === row.member.character) }));
  const amounts = rows.map(r => r.xp);
  const min = Math.min(...amounts);
  const max = Math.max(...amounts);
  return <main className="prepare results">
    <header><h1>{heading}</h1><div className="turn">{results.title}</div></header>
    {(!!rows.length || !!results.gold) && <section className="earned">
      <div className="payout">
        {!!rows.length && <strong>{max ? <>+{min}{min !== max && " to +" + max} XP</> : "No XP"}</strong>}
        <GoldChange amount={results.gold}/>
      </div>
      {!!rows.length && !!max && <p>{min === max ? "for everyone who fought" : "by level"}</p>}
    </section>}
    {!!rows.length && <>
    <section>
      <h2>Who fought</h2>
      {rows.map(({ member, name, choices, before, after, levels, job, eligible, xp }) => {
        const needed = xpNeeded(after.level);
        return <div className="paid" key={member.character}>
          <Badge unit={{ rosterRef: choices.ref, name, faction: "ally", promotedLetters: choices.promotion?.letters }} />
          <div>
            <b>{name}</b>
            <small>{job} · Lv {before.level}{min !== max && ` · +${xp} XP`}{eligible && " · can promote"}</small>
            <progress aria-label={name + " XP"} max={needed || 1} value={needed ? after.xp : 1} />
          </div>
          {levels || !needed ? <strong>Level {after.level}</strong> : <small>{after.xp} / {needed}</small>}
        </div>;
      })}
    </section></>}
    {!!hurt.length && <section className="hurt">
      <h2>Hurt</h2>
      {hurt.map(({ member, name, choices, rest }) =>
        <div className="paid" key={member.character}>
          <Badge unit={{ rosterRef: choices.ref, name, faction: "ally", promotedLetters: choices.promotion?.letters }} />
          <div>
            <b>{name}</b>
            <small>{rest ? <RestLabel rest={rest} /> : <>Ready again <span className="rest-mark treated">Treated</span></>}</small>
          </div>
          {rest && <Treatment id={member.character} />}
        </div>)}
      {hurt.some(r => r.rest) && <p>A day of rest in Camp helps too.</p>}
    </section>}
    {!!results.fallen?.length && <section>
      <h2>Fallen</h2>
      {results.fallen.map(({ character, name, rosterRef, promotedLetters, job, level }) =>
        <div className="paid" key={character}>
          <Badge unit={{ rosterRef, name, faction: "ally", promotedLetters }} />
          <div><b>{name}</b><small>{job} · Lv {level}</small></div>
        </div>)}
    </section>}
    {results.piece && <section><h2>Found</h2><Reward id={results.piece} found /></section>}
    {results.found && <section><h2>Found</h2><b>{itemsById.get(results.found)?.name}</b></section>}
    <div className="actions">
      {!!raised.length && <button onClick={() => open(0)}>See level-ups</button>}
      <button className="primary" onClick={() => router.replace(results.road ? reader + "/camp?place" : results.quest ? reader + "/camp?tab=quests" : reader)}>{results.road ? "Go on" : results.quest ? "Return to Camp" : "Continue story"}</button>
    </div>
  </main>;
}
