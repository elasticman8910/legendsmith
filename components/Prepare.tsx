"use client";

import Link from "next/link";
import { useState } from "react";
import { statsAtLevel, type BattleUnit } from "../src/engine/core/battleState";
import { type Focus, type PartyFocus } from "../src/engine/core/focus";
import { FocusPicker, growthLabel, statNames, type FocusEditor } from "./FocusPicker";
import { equipped } from "../src/translate/weapons";
import { PromotionPanel, WeaponPanel, type PromotionChoice } from "./PromotionPanel";
import { promotionFor, qualifies } from "../src/translate/promotions";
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

export function UnitSheet({ member, level, mods, editor, choice, back }: {
  editor?: FocusEditor; choice?: PromotionChoice;
  member: Row; level?: number; mods?: BattleUnit["statMods"]; back: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const rule = choice && promotionFor(member.unit);
  const promoted = choice?.active ? rule : undefined;
  const name = promoted ? promoted.name : member.name;
  const role = classes.get(member.unit)!;
  const grown = statsAtLevel(role, level ?? 1, mods, editor?.focus).stats;
  const { move, range, ...stats } = grown;
  const base = choice && role.weapons;
  const weapon = base && equipped(base, promoted?.weapons, choice.weapon);
  const skills = [...role.skills, ...(promoted?.skills ?? []).map(s => s.id)].filter(id => {
    const need = skillsById.get(id)?.weapon;
    return !weapon || !need || weapon.id === need;
  });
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
        const focused = editor?.focus.includes(key);
        return <div key={key} className={focused ? "focused" : undefined}>
          <dt>{key === "resistance" && !editor ? "Resist" : statNames[key]}</dt>
          <dd>{stats[key]}{editor && <small>{growthLabel(key, editor.focus)}</small>}</dd>
        </div>;
      })}</dl>
      <p>Move <b>{move}</b> · Range <b>{weapon?.range ?? range}</b></p>
    </section>
    {editor && role.focus && (rule && !editing
      ? <section className="focus-summary">
        <span>Focus: <b>{editor.focus.map(stat => statNames[stat]).join(" + ")}</b></span>
        <button onClick={() => setEditing(true)}>Change focus</button>
      </section>
      : <FocusPicker {...editor} preset={role.focus} />)}
    {choice && level && <PromotionPanel id={member.unit} stats={grown} level={level} choice={choice} />}
    {base && weapon && <WeaponPanel weapon={weapon} options={[...base, ...(promoted?.weapons ?? [])]}
      grant={skillsById.get(skills[0])?.name} equip={choice.equip} />}
    <section>
      <h2>Skills</h2>
      {skills.map(id => {
        const skill = skillsById.get(id)!;
        if (skill.end_turn && role.skills.includes(id)) return null;
        return <div className="sheet-skill" key={id}><Icon name="skills" />
          <span><b>{skill.name}{promoted && promoted.skills.some(s => s.id === id) && <i className="promotion-tag">New</i>}</b><small>{skill.description}</small></span>
        </div>;
      })}
      {!skills.length && <p>None</p>}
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
    weapons?: Record<string,string>; chooseWeapon?: (id: string, weapon: string) => void;
    promotions: string[]; togglePromotion: (id: string) => void;
    level: number; setLevel: (level: number) => void;
    focus: PartyFocus; chooseFocus: (id: string, focus: Focus) => void;
  };
  screen: ScreenBattle; storyHref?: string; rows: Row[]; bag: SavedStory["bag"];
  guests?: string[]; chosen: string[]; max: number; toggle: (id: string) => void; start: () => void;
};

export function PrepareView({ screen, storyHref, rows, bag, guests, chosen, max, toggle, start, levelChoice }: ViewProps) {
  const [sheet, setSheet] = useState<Row | null>(null);
  const state = screen.initialState!;
  if (sheet) {
    const original = levelChoice && state.units.find(u => u.faction === "ally" && u.rosterRef === sheet.unit);
    const editor = levelChoice && levelChoice.focus[sheet.unit] ? {
      focus: levelChoice.focus[sheet.unit],
      change: (stats: Focus) => levelChoice.chooseFocus(sheet.unit, stats),
    } : undefined;
    const choice = levelChoice && {
      weapon: levelChoice.weapons?.[sheet.id], equip: (id: string) => levelChoice.chooseWeapon?.(sheet.id, id),
      active: levelChoice.promotions.includes(sheet.id), toggle: () => levelChoice.togglePromotion(sheet.id),
    };
    return <UnitSheet choice={choice} member={sheet} level={levelChoice?.level} mods={original?.statMods} editor={editor}
      back={() => setSheet(null)} />;
  }
  let facingText = facing(state);
  if (levelChoice) {
    facingText = state.units.filter(u => u.faction === "enemy").map(enemy => {
      const rule = promotionFor(enemy.rosterRef);
      if (!rule) return enemy.name + " x1";
      const { stats } = statsAtLevel(classes.get(enemy.rosterRef)!, levelChoice.level, enemy.statMods);
      const name = qualifies(rule.needs, levelChoice.level, stats) ? "Enemy " + rule.name : enemy.name;
      return name + " x1";
    }).join(", ");
  }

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
        const { id, locked } = member;
        const promoted = levelChoice?.promotions.includes(id) ? promotionFor(id) : undefined;
        const name = promoted?.name ?? member.name;
        const role = classes.get(member.unit)!;
        const weapon = levelChoice && role.weapons && equipped(role.weapons, promoted?.weapons, levelChoice.weapons?.[id]);
        const checked = chosen.includes(id);
        return <div key={id} className={checked ? "party-row chosen" : "party-row"}>
          <button onClick={() => { setSheet(member); window.scrollTo(0, 0); }}>
            <Badge unit={{ rosterRef: member.unit, promotedLetters: promoted?.letters, name: member.protagonist ? "You" : role.name, faction: "ally" }} />
            <span className="member-name"><b>{name}{promoted && <i className="promotion-tag">Promoted</i>}</b><small>{weapon ? `Move ${role.stats.move} · Range ${weapon.range}` : member.detail}</small></span>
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
