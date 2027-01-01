"use client";

import { Warnings } from "./Recovery";
import { questBattle } from "../../app/story/questActions";
import { shiftIndexedBattle, shiftStoryBattle } from "../../app/story/shiftBattle";
import { scaledBattle, shiftedLevel } from "../../src/translate/fixedBattle";
import { buildEncounter } from "../../src/translate/encounter";
import { baseAward, type XP } from "../../src/story/progress";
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
  title: string; quest?: Notice; children: React.ReactNode | ((xp: number) => React.ReactNode); heading?: React.ReactNode;
  travel?: React.ReactNode; late?: boolean; backLabel?: string;
  tools?: React.ReactNode; back?: () => void; leaving?: () => void;
};

export default function SendParty({ instruction, title, quest, children, heading, tools, back, leaving, travel, late, backLabel = "Quests" }: Props) {
  const { story, progress, battle: screen, plan, finish, finishQuest, pick, setStarted } = useStory();
  const reader = "/story/" + story.id;
  const router = useRouter();
  const { party, resting } = progress;
  const max = instruction.lineup?.max ?? 4;
  const allowed = available(party, instruction, resting);
  const previous = plan?.quest === quest?.id ? plan : undefined;
  const [shift, setShift] = useState(previous?.shift ?? 0);
  const [xp, setXP] = useState<XP>(previous?.xp ?? "normal");
  const amount = baseAward(quest?.difficulty ?? instruction.encounter?.difficulty ?? "even", xp);
  const level = instruction.level ?? screen!.initialState!.fixedLevel!;
  const [chosen, select] = useState(() => previous?.chosen ?? defaultLineup(available(party,instruction,resting,true), instruction));
  const [editing, edit] = useState(false);
  const [waiting, wait] = useState(false);
  const [error, fail] = useState<"fight" | "send">();
  const [returned, show] = useState<ReturnType<typeof suggest> & { battle: BattleInstruction }>();
  const settled = useRef(false);

  // Camp sheets replace one another. Give an unconfirmed return its own Back step.
  useEffect(() => {
    if (!quest || !returned) return;
    const discard = () => show(undefined);
    window.addEventListener("popstate", discard);
    return () => window.removeEventListener("popstate", discard);
  }, [quest, returned]);

  async function prepare() {
    if (quest) return questBattle({ id: quest.id, size: max, level, shift, storyId: story.id,
      characters: story.characters.map(({ id, name }) => ({ id, name })) });
    if (!shift) return;
    if (story.id !== "playtest") return shiftStoryBattle(story.id, progress.scene_id, shift);

    // Keep the redacted board for an ambush until the local reveal.
    if (screen!.ambushId) return { ...screen!, initialState: { ...screen!.initialState!, enemyShift: shift } };
    const initialState = instruction.encounter
      ? scaledBattle(buildEncounter(instruction.encounter, level, max,
        JSON.stringify([story.id, progress.scene_id]), story.characters), level, max, shift)
      : (await shiftIndexedBattle(instruction.battle!, max, level, shift)).initialState;
    if (!initialState) throw Error("Cannot prepare party");
    // The indexed action cannot reserve names from a pasted story. Keep the card’s identities.
    const base = screen!.initialState!;
    return { ...screen!, initialState: { ...base, enemyShift: shift,
      units: base.units.map(unit => {
        if (unit.faction === "ally") return unit;
        const { level, stats, exactSpeed, hp, maxHp } = initialState.units.find(e => e.id === unit.id)!;
        return { ...unit, level, stats, exactSpeed, hp, maxHp };
      }) } };
  }

  async function fight() {
    wait(true);
    fail(undefined);
    try {
      const prepared = await prepare();
      pick({ chosen, quest: quest?.id, shift, xp, screen: prepared });
      if (!quest) setStarted(true);
      router.push(reader + (quest ? "/quest?id=" + quest.id + "&shift=" + shift + "&xp=" + xp : "/battle"));
    } catch {
      fail("fight");
      wait(false);
    }
  }

  async function send() {
    let battle = instruction;
    if (instruction.encounter && !instruction.encounter.cast) {
      wait(true);
      fail(undefined);
      try {
        const { cast } = await revealStoryBattle(story.id, progress.scene_id, shift);
        if (!cast) throw Error("Missing cast");
        battle = { ...instruction, encounter: { ...instruction.encounter, cast } };
      } catch {
        fail("send");
        return;
      } finally { wait(false); }
    }
    // The report is deliberately transient. Reloading a story report returns to the card.
    if (quest) history.pushState(null, "", location.href);
    else history.replaceState({ ...history.state, unconfirmed: true }, "");
    show({ battle, ...suggest(progress, battle, chosen, quest, shift) });
    window.scrollTo(0,0);
  }

  if (settled.current) return null;
  if (returned) return <ReturnReport {...returned} xpChoice={xp} title={title} lineup={chosen} quest={quest}
    accept={(account: Account) => {
      if (settled.current) return;
      settled.current = true;
      const result = { ...report(progress, chosen, account), enemy_shift: shift, xp };
      if (quest) return finishQuest(quest.id, chosen, result);
      const complete = revealedStory(story, progress.scene_id, returned.battle.encounter?.cast);
      const { save, paid } = continueBattle(complete, progress, result, new Date().toISOString(), chosen);
      leaving?.();
      finish(save, paid);
    }} />;

  return <main className="camp notice telling">
    <header>
      {back ? <button className="camp-back" onClick={back}><Icon name="back" />{backLabel}</button>
        : <Link href={reader} replace><Icon name="back" />Story</Link>}
      {heading ?? <><h1>Battle ahead</h1><div className="turn">Level {instruction.level ?? screen?.initialState?.fixedLevel}</div></>}
    </header>
    {typeof children === "function" ? children(amount) : children}
    <section className="outing">
      <h2>This battle <small>Story mode</small></h2>
      <div>Enemy levels <small>Level {shiftedLevel(level, shift)}</small></div>
      <div className="tell-choices" role="group" aria-label="Enemy levels">
        {[-2,-1,0,1,2].map(n => <button key={n} aria-pressed={shift === n}
          disabled={waiting || level+n < 1 || level+n > 40} onClick={() => setShift(n)}>
          {["−2","−1","Same","+1","+2"][n+2]}</button>)}
      </div>
      <div>XP <small>{amount ? amount + " each" : "No XP"}</small></div>
      <div className="tell-choices" role="group" aria-label="XP">
        {(["none","normal","double"] as const).map(key => <button key={key} aria-pressed={xp === key}
          disabled={waiting} onClick={() => setXP(key)}>{key[0].toUpperCase() + key.slice(1)}</button>)}
      </div>
    </section>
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
    {quest && !travel && <Warnings except={quest.id}/>}
    {late && <p>It will be over before you get there.</p>}
    {error && <p role="alert">No word has come back yet.</p>}
    <div className="quest-actions">
      {travel || <button disabled={!chosen.length || waiting} onClick={fight}>{error === "fight" ? "Try again" : "Fight it yourself"}</button>}
      <button disabled={!chosen.length || waiting || late} className="gold" onClick={send}>{error === "send" ? "Try again" : "Send them"}</button>
    </div>
    {tools}
  </main>;
}
