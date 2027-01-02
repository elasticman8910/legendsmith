"use client";

import { GoldChange } from "./Gold";
import { balance, goldLost, questGold, storyGold } from "../../src/story/trade";
import { pieces } from "../../src/story/gear";
import { useState } from "react";
import { itemsById } from "../../src/translate/itemRegistry";
import { contradiction, otherFates, others, type Account, type Fate } from "../../src/story/telling";
import type { BattleInstruction } from "../../src/story/schema";
import type { Notice } from "../../src/story/quests";
import { memberName } from "../../src/story/lineupBattle";
import { rewards, type XP } from "../../src/story/progress";
import { useStory } from "../StorySession";

type Props = {
  xpChoice?: XP; title: string; battle: BattleInstruction; quest?: Notice; lineup: string[];
  account: Account; line: string; accept: (account: Account) => void;
};

const labels = { unhurt: "Unhurt", wounded: "Wounded", downed: "Downed", killed: "Killed" };

function Choices<T extends string>({ values, value, change }: {
  values: Record<T,string>; value: T; change: (v: T) => void;
}) {
  return <div className="tell-choices">
    {(Object.keys(values) as T[]).map(key => <button key={key} aria-pressed={key === value}
      onClick={() => change(key)}>{values[key]}</button>)}
  </div>;
}

export default function ReturnReport({ xpChoice, title, battle, quest, lineup, account, line, accept }: Props) {
  const { story, progress } = useStory();
  const [draft, edit] = useState<Account>();
  const names = new Map(story.characters.map(c => [c.id, c.name]));
  const members = lineup.map(id => progress.party.find(m => m.character === id)!);
  const extra = others(battle);
  const name = (id: string) => names.get(id) ?? "Villager";
  function change(next?: Account) {
    edit(next);
    window.scrollTo(0,0);
  }

  if (draft) {
    const problem = contradiction(battle, draft);
    const length = draft.words?.length ?? 0;
    function row(id: string, label: string, other = false, hero = false) {
      const values: Record<string,string> = { ...labels };
      if (other) {
        values.unhurt = "Standing";
        delete values.wounded;
      }
      if (hero) delete values.killed;
      return <div className="tell-row" role="group" aria-label={label} key={id}>
        <b>{label}</b>
        <Choices values={values} value={draft!.fates[id]} change={fate =>
          edit({ ...draft!, fates: { ...draft!.fates, [id]: fate as Fate } })} />
      </div>;
    }
    return <main className="camp notice telling">
      <header><h1>What happened?</h1><div className="turn">{title}</div></header>
      <section><h2>Outcome</h2>
        <Choices values={{victory:"Victory", defeat:"Defeat"}} value={draft.outcome}
          change={outcome => { if (outcome !== draft.outcome)
            edit({ ...draft, outcome, fates: { ...draft.fates, ...otherFates(battle,outcome) } }); }} />
      </section>
      <section><h2>Party</h2>{members.map(m => row(m.character,memberName(story,m),false,m.protagonist))}</section>
      {!!extra.length && <section><h2>Others in this battle</h2>
        {extra.map(o => row(o.character, name(o.character), true))}</section>}
      <section><h2><label htmlFor="words">In your words</label><small>Optional</small></h2>
        <textarea id="words" maxLength={500} rows={3} value={draft.words ?? ""}
          onChange={e => edit({ ...draft, words: e.target.value })} />
        <small>{length >= 400 && <span className="count">{length} / 500</span>}The story will remember this.</small>
      </section>
      {problem && <p role="alert">{name(problem.character)} {problem.enemy ? "must go down." : "must stay standing."}</p>}
      <div className="quest-actions"><button onClick={() => change()}>Cancel</button>
        <button className="gold" disabled={!!problem} onClick={() => accept(draft)}>Confirm</button></div>
    </main>;
  }

  const { outcome, fates } = account;
  const fallen = lineup.filter(id => fates[id] === "downed" || fates[id] === "killed").length;
  const gain = quest ? questGold(quest, battle.level!) : storyGold(battle);
  const loss = quest ? goldLost(progress, fallen, battle.lineup!.max) : 0;
  const gold = balance(progress.gold, outcome === "victory" ? gain : -loss) - progress.gold;
  const fight = quest ? { level: battle.level, encounter: quest } : battle;
  const piece = pieces.get(progress.quests.board.find(o => o.quest === quest?.id)?.piece ?? "");
  const xp = rewards(progress, fight, { lineup, outcome, dead: lineup.filter(id => fates[id] === "killed"), xp: xpChoice }).map(r => r.xp);
  const min = Math.min(...xp), max = Math.max(...xp);
  const healthy = members.filter(m => fates[m.character] === "unhurt");
  const unhurt = healthy.length === members.length ? "Everyone" :
    new Intl.ListFormat("en", {type:"conjunction"}).format(healthy.map(m => memberName(story,m)));
  const plural = unhurt !== "Everyone" && (healthy.length > 1 || healthy[0]?.protagonist);
  return <main className="camp notice telling">
    <header><h1>{quest ? "They have returned" : "It is over"}</h1><div className="turn">{title}</div></header>
    <p className="return-line"><i>{line}</i></p>
    <section>
      <h2>{outcome === "victory" ? "Victory" : "Defeat"}</h2>
      <strong>{xp.length && max ? <>+{min}{min === max ? " XP each" : " to +" + max + " XP"}</> : "No XP"}</strong> <GoldChange amount={gold}/>
      {members.filter(m => !healthy.includes(m)).map(m => <p key={m.character}>
        {memberName(story,m)} {fates[m.character] === "downed" ? "went down" : m.protagonist ? "were wounded" : "was wounded"}</p>)}
      {!!healthy.length && <p>{unhurt} {plural ? "are" : "is"} unhurt</p>}
      {piece && outcome === "victory" && <p>Found · {piece.name}</p>}
      {quest?.item && outcome === "victory" && <p>Found · {itemsById.get(quest.item)?.name}</p>}
    </section>
    <div className="quest-actions">
      <button onClick={() => change(account)}>Change what happened</button>
      <button className="gold" onClick={() => accept(account)}>Continue</button>
    </div>
  </main>;
}
