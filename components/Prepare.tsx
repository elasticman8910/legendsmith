"use client";

import Link from "next/link";
import { useState } from "react";
import { statsAtLevel, trainingPoints, type BattleUnit } from "../src/engine/core/battleState";
import { unspent, type Allocation, type PartyTraining } from "../src/engine/core/training";
import { TrainingPicker, statNames, type TrainingEditor } from "./TrainingPicker";
import { levelChoices } from "../src/translate/standaloneParty";
import type { BattleInstruction, SavedStory, Story } from "../src/story/schema";
import { defaultLineup, mandatory, toggleMember } from "../src/story/party";
import { classes, facing, memberName } from "../src/story/lineupBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { itemsById } from "../src/translate/itemRegistry";
import { Badge, Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import type { ScreenBattle } from "./screenBattle";
import "./prepare.css";

type Row = {
  id: string; name: string; unit: string; detail: string;
  locked?: boolean; protagonist?: boolean; character?: string;
};

export function UnitSheet({ member, level, mods, editor, back }: {
  editor?: TrainingEditor;
  member: Row; level?: number; mods?: BattleUnit["statMods"]; back: () => void;
}) {
  const { name } = member;
  const role = classes.get(member.unit)!;
  const { move, range, ...stats } = statsAtLevel(role, level ?? 1, mods, editor?.points).stats;
  const training = role.training === "hp" ? "HP" : role.training;
  return <main className="prepare">
    <header>
      <button onClick={back}><Icon name="back" />Prepare</button>
      <h1 className={level ? "sheet-level" : undefined}>
        {name}{level && <small> Level {level}</small>}
      </h1>
      {member.character && <div className="turn">{role.name}</div>}
    </header>
    <section>
      <h2>Stats</h2>
      <dl>{(Object.keys(stats) as (keyof typeof stats)[]).map(key => {
        const count = editor?.points[key];
        return <div key={key} className={count ? "trained" : undefined}>
          <dt>{statNames[key]}</dt>
          <dd>{stats[key]}{editor && <small>{count ? `+${count} trained` : ""}</small>}</dd>
        </div>;
      })}</dl>
      <p>Move <b>{move}</b> · Range <b>{range}</b></p>
      {!editor && training && <p>Training: {training[0].toUpperCase() + training.slice(1)} · {trainingPoints(level ?? 1)} points</p>}
    </section>
    {editor && role.training && <TrainingPicker {...editor} level={level!} preset={role.training} bodyHp={role.body_hp!} />}
    <section>
      <h2>Skills</h2>
      {role.skills.map(id => {
        const skill = skillsById.get(id)!;
        if (skill.end_turn) return null;
        return <div className="sheet-skill" key={id}><Icon name="skills" />
          <span><b>{skill.name}</b><small>{skill.description}</small></span>
        </div>;
      })}
      {!role.skills.length && <p>None</p>}
    </section>
  </main>;
}

type Props = {
  story: Story; save: SavedStory; screen: ScreenBattle; battle: BattleInstruction;
  start: (ids: string[]) => void;
};

export default function Prepare({ story, save, screen, battle, start }: Props) {
  const { party, bag } = save;
  const [chosen, setChosen] = useState(() => defaultLineup(party, battle));
  const rows = party.map(member => {
    const locked = mandatory(member, battle);
    const suffix = member.protagonist ? " · always comes" : locked ? " · must come" : "";
    return { ...member, id: member.character, name: memberName(story, member), locked,
      detail: classes.get(member.unit)!.name + suffix };
  });
  return <PrepareView screen={screen} storyHref={`/story/${story.id}`} rows={rows} bag={bag}
    guests={battle.guests} chosen={chosen} max={battle.lineup?.max ?? 4}
    toggle={id => setChosen(toggleMember(party, battle, chosen, id))} start={() => start(chosen)} />;
}

type ViewProps = {
  levelChoice?: {
    level: number; setLevel: (level: number) => void;
    allocations: PartyTraining; train: (id: string, points: Allocation) => void;
  };
  screen: ScreenBattle; storyHref?: string; rows: Row[]; bag: SavedStory["bag"];
  guests?: string[]; chosen: string[]; max: number; toggle: (id: string) => void; start: () => void;
};

export function PrepareView({ screen, storyHref, rows, bag, guests, chosen, max, toggle, start, levelChoice }: ViewProps) {
  const [sheet, setSheet] = useState<Row | null>(null);
  const state = screen.initialState!;
  if (sheet) {
    const original = levelChoice && state.units.find(u => u.faction === "ally" && u.rosterRef === sheet.unit);
    const editor = levelChoice && levelChoice.allocations[sheet.unit] ? {
      points: levelChoice.allocations[sheet.unit],
      change: (points: Allocation) => levelChoice.train(sheet.unit, points),
    } : undefined;
    return <UnitSheet member={sheet} level={levelChoice?.level} mods={original?.statMods} editor={editor}
      back={() => setSheet(null)} />;
  }
  const opponents = facing(state);
  const facingText = storyHref ? opponents : opponents.split(", ").map(group => "Enemy " + group).join(", ");
  return <main className="prepare">
    <header>
      <Link href={storyHref ?? "/battle"} replace={!!storyHref}>
        <Icon name="back" />{storyHref ? "Story" : "Battles"}
      </Link>
      <h1>{screen.title}</h1><div className="turn">Prepare</div>
    </header>
    <section>
      <h2>The battle</h2>
      <div className="goal-tags">
        <span>Win: {screen.goalText?.win ?? goals(state, "win")}</span>
        <span>Lose: {(screen.goalText?.lose ?? goals(state, "lose")) || "all allies are out"}</span>
      </div>
      <p>{screen.ambushId ? "You cannot see the enemy." : "Facing: " + facingText}</p>
      {levelChoice && <div className="level-choice" role="group" aria-label="Level">
        <h2>Level</h2>
        {levelChoices.map(n => <button key={n} aria-pressed={n === levelChoice.level}
          onClick={() => levelChoice.setLevel(n)}>{n}</button>)}
      </div>}
    </section>
    <section>
      <h2>Who comes <small aria-live="polite">{chosen.length} chosen · up to {max}</small></h2>
      {rows.map(member => {
        const { id, name, locked } = member;
        const role = classes.get(member.unit)!;
        const checked = chosen.includes(id);
        const left = levelChoice && levelChoice.allocations[member.unit]
          ? unspent(levelChoice.allocations[member.unit], levelChoice.level) : 0;
        return <div key={id} className={checked ? "party-row chosen" : "party-row"}>
          <button onClick={() => { setSheet(member); window.scrollTo(0, 0); }}>
            <Badge unit={{ rosterRef: member.unit, name: member.protagonist ? "You" : role.name, faction: "ally" }} />
            <span className="member-name"><b>{name}</b><small>{member.detail}
              {left > 0 && <span className="unspent"> · {left} points unspent</span>}
            </small></span>
          </button>
          <button role="checkbox" aria-label={name} aria-checked={checked}
            disabled={locked || (checked ? chosen.length === 1 : chosen.length >= max)}
            onClick={() => toggle(id)}>
            <span aria-hidden="true">{checked && "✓"}</span>
          </button>
        </div>;
      })}
      {state.units.filter(u => guests?.includes(u.id)).map(u => <p key={u.id}>Joining you: {u.name}</p>)}
      <p className="party-hint">Tap a name to open that unit. Tap the box to bring them or leave them.</p>
    </section>
    <section>
      <h2>Party bag</h2>
      <div className="supplies"><Icon name="items" />{bag.map(i => itemsById.get(i.id)!.name + " x" + i.count).join(", ") || "Empty"}</div>
    </section>
    <div className="actions"><button className="primary" onClick={() => { window.scrollTo(0, 0); start(); }}>
      <Icon name="flag" />To formation
    </button></div>
  </main>;
}
