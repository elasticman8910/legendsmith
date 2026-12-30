"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { revealStoryBattle } from "../../app/battle/reveal";
import type { BattleInstruction } from "../../src/story/schema";
import type { Notice } from "../../src/story/quests";
import { fieldMember, memberName, revealedStory } from "../../src/story/lineupBattle";
import { memberChoices } from "../../src/translate/storyField";
import { defaultLineup, mandatory, toggleMember } from "../../src/story/party";
import { available, suggest, report, type Account } from "../../src/story/telling";
import { continueBattle } from "../../src/story/reader";
import { Badge, Icon } from "../BattleIcon";
import { useStory } from "../StorySession";
import ReturnReport from "./ReturnReport";

type Props = {
  instruction: BattleInstruction & { optionalHero?: boolean };
  title: string; quest?: Notice; children: React.ReactNode; heading?: React.ReactNode;
  tools?: React.ReactNode; back?: () => void; leaving?: () => void;
};

export default function SendParty({ instruction, title, quest, children, heading, tools, back, leaving }: Props) {
  const { story, progress, battle: screen, finish, finishQuest, pick, setStarted } = useStory();
  const reader = "/story/" + story.id;
  const router = useRouter();
  const { party, resting } = progress;
  const max = instruction.lineup?.max ?? 4;
  const allowed = available(party, instruction, resting);
  const [chosen, select] = useState(() => defaultLineup(available(party,instruction,resting,true), instruction));
  const [editing, edit] = useState(false);
  const [waiting, wait] = useState(false);
  const [error, fail] = useState(false);
  const [returned, show] = useState<ReturnType<typeof suggest> & { battle: BattleInstruction }>();
  const settled = useRef(false);

  // Camp sheets replace one another. Give an unconfirmed return its own Back step.
  useEffect(() => {
    if (!quest || !returned) return;
    const discard = () => show(undefined);
    window.addEventListener("popstate", discard);
    return () => window.removeEventListener("popstate", discard);
  }, [quest, returned]);

  function fight() {
    pick(chosen);
    if (!quest) setStarted(true);
    router.push(reader + (quest ? "/quest?id=" + quest.id : "/battle"));
  }

  async function send() {
    let battle = instruction;
    if (instruction.encounter && !instruction.encounter.cast) {
      wait(true);
      fail(false);
      try {
        const { cast } = await revealStoryBattle(story.id, progress.scene_id);
        if (!cast) throw Error("Missing cast");
        battle = { ...instruction, encounter: { ...instruction.encounter, cast } };
      } catch {
        fail(true);
        return;
      } finally { wait(false); }
    }
    // The report is deliberately transient. Reloading a story report returns to the card.
    if (quest) history.pushState(null, "", location.href);
    else history.replaceState({ ...history.state, unconfirmed: true }, "");
    show({ battle, ...suggest(progress, battle, chosen, quest) });
    window.scrollTo(0,0);
  }

  if (settled.current) return null;
  if (returned) return <ReturnReport {...returned} title={title} lineup={chosen} quest={quest}
    accept={(account: Account) => {
      if (settled.current) return;
      settled.current = true;
      const result = report(progress, chosen, account);
      if (quest) return finishQuest(quest.id, chosen, result);
      const complete = revealedStory(story, progress.scene_id, returned.battle.encounter?.cast);
      const { save, paid } = continueBattle(complete, progress, result, new Date().toISOString(), chosen);
      leaving?.();
      finish(save, paid);
    }} />;

  return <main className="camp notice telling">
    <header>
      {back ? <button className="camp-back" onClick={back}><Icon name="back" />Quests</button>
        : <Link href={reader} replace><Icon name="back" />Story</Link>}
      {heading ?? <><h1>Battle ahead</h1><div className="turn">Level {instruction.level ?? screen?.initialState?.fixedLevel}</div></>}
    </header>
    {children}
    <section className="party-pick">
      <h2>Party <small>{chosen.length} of {max}</small>
        <button disabled={!chosen.length || waiting} onClick={() => edit(!editing)}>{editing ? "Done" : "Change"}</button>
      </h2>
      {party.map(member => {
        const id = member.character;
        const included = chosen.includes(id);
        if (!editing && !included) return null;
        const choices = memberChoices(fieldMember(member, progress.setups, progress.progress), instruction.level ?? 1);
        const name = memberName(story, member);
        const required = mandatory(member, instruction);
        const disabled = required || !allowed.includes(member) || waiting ||
          (included ? chosen.length === 1 : chosen.length >= max && !(quest && max === 1));
        const label = <><Badge unit={{ name, rosterRef: choices.ref, faction: "ally", promotedLetters: choices.promotion?.letters }} />
          <span>{name}{resting.some(r => r.character === id) && <small>Resting</small>}
            {required && editing && <small>Must come</small>}</span></>;
        return editing ? <button key={id} className="pick-row" role="checkbox" aria-checked={included} disabled={disabled}
          onClick={() => select(toggleMember(allowed,instruction,chosen,id))}>{label}<b className="pick-tick" aria-hidden="true">{included && "✓"}</b></button>
          : <div key={id} className="pick-row">{label}</div>;
      })}
      {!chosen.length && <p>Everyone is resting.</p>}
    </section>
    {error && <p role="alert">No word has come back yet.</p>}
    <div className="quest-actions">
      <button disabled={!chosen.length || waiting} onClick={fight}>Fight it yourself</button>
      <button disabled={!chosen.length || waiting} className="gold" onClick={send}>{error ? "Try again" : "Send them"}</button>
    </div>
    {tools}
  </main>;
}
