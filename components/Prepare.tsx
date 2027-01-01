"use client";

import { useOptimize } from "./camp/Optimize";
import { GearPanel } from "./camp/Gear";
import { xpNeeded } from "../src/story/progress";
import { RestLabel } from "./camp/Recovery";
import { UnitDetails, EnemySkillCaption } from "./UnitDetails";
import { BeastChoice, type BeastEditor } from "./BeastChoice";
import { ClassTree, type TreeEditor } from "./ClassTree";
import { earned } from "../src/translate/classTree";
import { ItemSlots, Stash, type Supplies } from "./ItemSlots";
import Link from "next/link";
import { useEffect, useState } from "react";
import { statsAtLevel, type BattleUnit } from "../src/engine/core/battleState";
import { type Focus, type PartyFocus } from "../src/engine/core/focus";
import { FocusPicker, growthLabel, statNames, type FocusEditor } from "./FocusPicker";
import { equippedMove } from "../src/translate/weapons";
import { skillDescription } from "../src/engine/core/area";
import { PromotionPanel, WeaponPanel, type PromotionChoice } from "./PromotionPanel";
import { classMove, classWeapons, loadout, promotionWeapon, promotionFor, promotionsFor, selectedPromotion } from "../src/translate/promotions";
import { LabPanels, type EnemyControls } from "./LabPanels";
import { levelChoices, sizeChoices } from "../src/translate/standaloneParty";
import type { BattleInstruction, SavedStory, Story } from "../src/story/schema";
import { useStoryParty, type StorySheet } from "./useStoryParty";
import { EnemyNames } from "./RoleTag";
import { classes, facing, guestIds } from "../src/story/lineupBattle";
import { classCanLearn, gearReason, masteredSkill, skillsById } from "../src/translate/skillRegistry";
import { Badge, Icon } from "./BattleIcon";
import { goals } from "./battleGoals";
import type { ScreenBattle } from "./screenBattle";
import "./prepare.css";

type Row = {
  id: string; name: string; unit: string; detail: string;
  rest?: SavedStory["resting"][number]; unavailable?: boolean;
  sheet?: StorySheet; locked?: boolean; protagonist?: boolean; character?: string;
};

export function UnitSheet({ member, supplies, level, mods, editor, choice, tree, beast, back, backLabel = "Prepare", upgrades, loadouts }: {
  upgrades?: ReturnType<typeof useOptimize>; backLabel?: string; loadouts?: StorySheet["loadouts"];
  beast?: BeastEditor; tree?: TreeEditor;
  supplies?: Supplies; editor?: FocusEditor; choice?: PromotionChoice;
  member: Row; level?: number; mods?: BattleUnit["statMods"]; back: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const rule = choice && promotionFor(member.unit);
  const promoted = choice?.active ? choice.promotion ?? rule : undefined;
  const name = member.character ? member.name : (choice?.enemy ? "Enemy " : "") + (promoted?.name ?? member.name);
  const role = classes.get(member.unit)!;
  const base = choice && role.weapons && classWeapons(member.unit, promoted);
  const weapon = base && promotionWeapon(member.unit, promoted, choice.weapon);
  const gains = earned(promoted, level ?? 1, promoted && tree?.steps[promoted.key]);
  const equipment = loadout(role.equipment, promoted, weapon?.id);
  const { stats: grown, gearGains } = statsAtLevel({ ...role, stats: { ...role.stats, move: classMove(member.unit, promoted) }, equipment }, level ?? 1, mods, member.sheet?.training ?? editor?.focus, weapon, gains.stats, promoted?.needs.stats.map(n => n.stat), member.sheet?.equipment.gear);
  const mounted = promoted?.mount || (promoted?.hybrid === "beastmaster" && beast?.selected === "horse");
  const { move, range, ...stats } = grown;
  const skills = [...role.skills, ...(promoted?.skills ?? []).map(s => s.id), ...gains.skills.map(s => s.id)];
  return <main className="prepare">
    <header>
      <button onClick={back}><Icon name="back" />{choice?.enemy ? "Enemy" : backLabel}</button>
      <h1 className={choice?.enemy ? "sheet-level enemy-title" : level ? "sheet-level" : undefined}>
        {name}{level && <small> Level {level}</small>}
      </h1>
      {member.character && <div className="turn">{promoted?.name ?? role.name}
        {backLabel === "Camp" && member.sheet && level && level < 40 && ` · ${member.sheet.xp} / ${xpNeeded(level)} XP`}</div>}
    </header>
    {member.rest && <div className="turn"><RestLabel rest={member.rest} /></div>}
    <section>
      <h2>Stats{gearGains && <small className="gear-gain">green is from gear</small>}</h2>
      <dl>{(Object.keys(stats) as (keyof typeof stats)[]).map(key => {
        const focused = editor?.focus.includes(key);
        return <div key={key} className={focused ? "focused" : undefined}>
          <dt>{key === "resistance" && !editor ? "Resist" : statNames[key]}</dt>
          <dd>{stats[key]}{gearGains?.[key] && <small className="gear-gain"> +{gearGains[key]!.toFixed(1)}</small>}{editor && <small>{growthLabel(key, editor.focus)}</small>}</dd>
        </div>;
      })}</dl>
      <p>Move <b>{move + Number(!!mounted)}</b> · Range <b>{mounted && weapon?.id === "daggers" ? 2 : weapon?.range ?? range}</b>{mounted && " · Mounted"}</p>
    </section>
    {member.sheet && loadouts && <GearPanel {...member.sheet.equipment} loadouts={loadouts} upgrades={upgrades} />}
    {editor && role.focus && (rule && !editing
      ? <section className="focus-summary">
        <span>Focus: <b>{editor.focus.map(stat => statNames[stat]).join(" + ")}</b></span>
        {!choice?.enemy && <button onClick={() => setEditing(true)}>Change focus</button>}
      </section>
      : <FocusPicker {...editor} preset={role.focus} />)}
    {choice && level && <PromotionPanel id={member.unit} stats={gearGains ? statsAtLevel(role, level, undefined, member.sheet?.training).stats : grown} level={level} choice={choice} />}
    {promoted && level && <ClassTree enemy={choice?.enemy} rule={promoted} weapon={weapon} level={level} base={role.stats} editor={tree} />}
    {!member.sheet && base && weapon && <WeaponPanel weapon={weapon} equipment={equipment} options={base}
      hybrid={promoted?.hybrid} equip={choice.equip} />}
    {beast && promoted?.hybrid === "beastmaster" && <BeastChoice level={level!} editor={beast} />}
    {supplies && <ItemSlots supplies={supplies} id={member.id} />}
    <section>
      <h2>Skills</h2>
      {choice?.enemy && <EnemySkillCaption />}
      {skills.map(id => {
        const skill = masteredSkill(skillsById.get(id)!, gains.skills.some(s => s.effect.type === "rune_mastery"));
        if (skill.end_turn && role.skills.includes(id)) return null;
        if (base && !classCanLearn(skill, base, equipment)) return null;
        const reason = weapon && gearReason(skill, weapon, equipment);
        return <div className="sheet-skill" aria-disabled={reason ? true : undefined} key={id}><Icon name="skills" />
          <span><b>{skill.name}{promoted && promoted.skills.some(s => s.id === id) && <i className="promotion-tag">New</i>}</b><small>{reason ?? skillDescription(skill, weapon)}</small></span>
        </div>;
      })}
      {!skills.length && <p>None</p>}
    </section>
  </main>;
}

type Props = {
  questBack?: string; picked?: string[];
  story: Story; save: SavedStory; screen: ScreenBattle; battle: BattleInstruction;
  start: (ids: string[], setups:SavedStory["setups"], progress: SavedStory["progress"]) => void;
};

export default function Prepare({ questBack, picked, story, save, screen, battle, start }: Props) {
  const { chosen, rows, toggle, supplies, progress, preferences } = useStoryParty(story,save,battle,screen.initialState!.fixedLevel!,picked);
  return <PrepareView screen={screen} storyHref={questBack ?? `/story/${story.id}`} quest={!!questBack} rows={rows} bag={save.bag}
    guests={guestIds(battle)} chosen={chosen} max={battle.lineup?.max ?? 4} supplies={supplies}
    toggle={toggle} start={() => start(chosen, preferences(), progress)} />;
}

type ViewProps = {
  supplies?: Supplies;
  levelChoice?: {
    opponents?: BattleUnit[];
    mode?: "easy" | "standard"; setMode?: (mode: "easy" | "standard") => void;
    beast?: (id: string) => BeastEditor; enemy: EnemyControls; supplies?: Supplies; tree?: TreeEditor;
    weapons?: Record<string,string>; chooseWeapon?: (id: string, weapon: string) => void;
    promotions: string[]; togglePromotion: (id: string, key?: string) => void;
    setSize?: (size: number) => void;
    level: number; setLevel: (level: number) => void;
    focus: PartyFocus; chooseFocus: (id: string, focus: Focus) => void;
  };
  screen: ScreenBattle; quest?: boolean; storyHref?: string; rows: Row[]; bag: SavedStory["bag"];
  guests?: string[]; chosen: string[]; max: number; toggle: (id: string) => void; start: () => void;
};

export function PrepareView({ quest, screen, storyHref, rows, supplies, guests, chosen, max, toggle, start, levelChoice }: ViewProps) {
  const [picker, setPicker] = useState<"ally" | "enemy" | null>(null);
  const [sheet, setSheet] = useState<Row | null>(null);
  const state = screen.initialState!;
  const [inspected, inspect] = useState<BattleUnit | null>(null);
  const upgrades = useOptimize(rows[0]?.sheet?.equipment, rows.filter(r => chosen.includes(r.id)).map(r => r.id), true);
  useEffect(() => {
    if (upgrades.target && !sheet) {
      const row = rows.find(r => r.sheet && r.id === upgrades.target);
      if (row) setSheet(row);
    }
  },[upgrades.target,rows,sheet]);
  if (upgrades.page) return upgrades.page;
  if (inspected) {
    const promotion = promotionsFor(inspected.rosterRef).find(p => p.letters === inspected.promotedLetters);
    return <main className="prepare">
      <header>
        <button onClick={() => inspect(null)}><Icon name="back" />Prepare</button>
        <h1>Enemy</h1>
        <div className="turn">{promotion?.name ?? classes.get(inspected.rosterRef)?.name}</div>
      </header>
      <section className="unit-info"><UnitDetails unit={inspected} state={state} inspecting /></section>
    </main>;
  }
  const enemy = picker === "enemy" ? levelChoice?.enemy : undefined;
  const side = enemy ?? levelChoice;
  if (enemy) {
    chosen = enemy.chosen;
    max = enemy.max;
    toggle = enemy.toggle;
  }
  if (sheet) {
    const current = rows.find(row => row.id === sheet.id);
    if (current?.sheet) return <UnitSheet upgrades={upgrades} {...current.sheet} member={current} back={() => setSheet(null)} />;
    const original = enemy ? undefined : levelChoice && state.units.find(u => u.faction === "ally" && u.rosterRef === sheet.unit);
    const editor = side && side.focus[sheet.unit] ? {
      focus: side.focus[sheet.unit],
      change: (stats: Focus) => levelChoice?.chooseFocus(sheet.unit, stats),
    } : undefined;
    const promotion = side && selectedPromotion(sheet.id, side.promotions);
    const choice = side && {
      enemy: !!enemy,
      weapon: side.weapons?.[sheet.id], equip: (id: string) => side.chooseWeapon?.(sheet.id, id),
      active: !!promotion, promotion, toggle: (key?: string) => side.togglePromotion(sheet.id, key),
    };
    return <UnitSheet beast={side?.beast?.(sheet.id)} tree={side?.tree} supplies={enemy ? undefined : levelChoice?.supplies} choice={choice} member={sheet} level={side?.level} mods={original?.statMods} editor={editor}
      back={() => setSheet(null)} />;
  }
  function open(next: typeof picker) {
    window.scrollTo(0, 0);
    setPicker(next);
  }
  const list = (
    <section className={enemy ? "enemy-picker" : storyHref ? "story-party" : undefined}>
      <h2>{enemy ? "Who you face" : "Who comes"} <small aria-live="polite">{chosen.length} chosen · up to {max}</small></h2>
      {rows.map(member => {
        const { id, locked } = member;
        const promoted = side && selectedPromotion(id, side.promotions);
        const name = promoted?.name ?? member.name;
        const role = classes.get(member.unit)!;
        const weapon = side && role.weapons && promotionWeapon(id, promoted, side.weapons?.[id]);
        const checked = chosen.includes(id);
        const mounted = promoted?.mount || (promoted?.hybrid === "beastmaster" && side?.beast?.(id).selected === "horse");
        const detail = weapon ? `Move ${equippedMove(classMove(id, promoted), weapon, loadout(role.equipment, promoted, weapon.id)) + Number(!!mounted)} · Range ${mounted && weapon.id === "daggers" ? 2 : weapon.range}` : member.detail;
        const secondary = enemy ? "Focus: " + enemy.focus[id].map(stat => statNames[stat]).join(" + ") : detail;
        return <div key={id} className={checked ? "party-row chosen" : member.unavailable ? "party-row resting" : "party-row"}>
          <button onClick={() => { setSheet(member); window.scrollTo(0, 0); }}>
            <Badge unit={{ rosterRef: member.unit, promotedLetters: promoted?.letters ?? member.sheet?.choice.promotion?.letters, name: member.protagonist ? "You" : role.name, faction: enemy ? "enemy" : "ally" }} />
            <span className="member-name">
              <b>{name}{!enemy && promoted && <i className="promotion-tag">Promoted</i>}</b>
              <small>{member.rest?.behind ? <>{secondary.replace(" · Resting", "")}<br /><RestLabel rest={member.rest} /></> : secondary}</small>
              {member.sheet?.eligible && <strong className="promotable">Can promote</strong>}
            </span>
          </button>
          <button role="checkbox" aria-label={name} aria-checked={checked}
            disabled={locked || (checked ? chosen.length === 1 : chosen.length >= max && !(quest && max === 1))}
            onClick={() => toggle(id)}>
            <span aria-hidden="true">{checked && "✓"}</span>
          </button>
        </div>;
      })}
      {state.units.filter(u => guests?.includes(u.id)).map(u => <p key={u.id}>Joining you: {u.name}</p>)}
      <p className="party-hint">{enemy
        ? "Tap a name to open that unit and choose its class and equipment. Tap the box to add or remove it."
        : "Tap a name to open that unit. Tap the box to bring them or leave them."}</p>
    </section>
  );
  if (picker && levelChoice) return <main className="prepare">
    <header>
      <button onClick={() => open(null)}><Icon name="back" />Prepare</button>
      <h1>{enemy ? "Choose the enemy" : "Your party"}</h1>
      <div className="turn">1 to {max} units · Level {levelChoice.level}</div>
    </header>
    {list}
    <div className="actions picker-actions">
      {enemy && <>
        <button onClick={enemy.reset}>Default five</button>
        <button onClick={enemy.shuffle}>Shuffle</button>
      </>}
      <button className="primary" onClick={() => open(null)}>Done</button>
    </div>
  </main>;

  return <main className="prepare">
    <header>
      <Link href={storyHref ?? "/battle"} replace={!!storyHref}>
        <Icon name="back" />{quest ? "Back" : storyHref ? "Story" : "Battles"}
      </Link>
      <h1>{screen.title}</h1><div className="turn">Prepare</div>
    </header>
    <section>
      <h2>The battle</h2>
      {screen.description && <p>{screen.description}</p>}
      <div className="goal-tags">
        <span>Win: {screen.goalText?.win ?? goals(state, "win")}</span>
        <span>Lose: {(screen.goalText?.lose ?? goals(state, "lose")) || "all allies are out"}</span>
      </div>
      {storyHref && <h2>Level {state.fixedLevel}</h2>}
      {!levelChoice && <p>{screen.ambushId ? "You cannot see the enemy." : "Facing: " + facing(state)}</p>}
      {!levelChoice && !screen.ambushId && <EnemyNames state={state} />}
      {levelChoice?.setSize && <div className="level-choice party-size" role="group" aria-label="Party size">
        <h2>Party size</h2>
        {sizeChoices.map(n => <button key={n} aria-pressed={n === max}
          onClick={() => levelChoice.setSize?.(n)}>{n}</button>)}
      </div>}
      {levelChoice && <div className="level-choice" role="group" aria-label="Level">
        <h2>Level</h2>
        {levelChoices.map(n => <button key={n} aria-pressed={n === levelChoice.level}
          onClick={() => levelChoice.setLevel(n)}>{n}</button>)}
      </div>}
      {levelChoice?.mode && <div className="level-choice mode-choice" role="group" aria-label="Mode">
        <h2>Mode</h2>
        {(["easy", "standard"] as const).map(mode => <button key={mode} aria-pressed={levelChoice.mode === mode}
          onClick={() => levelChoice.setMode?.(mode)}>{mode === "easy" ? "Easy" : "Standard"}</button>)}
      </div>}
    </section>
    {upgrades.card}
    {levelChoice ? <LabPanels chosen={chosen} max={max} promotions={levelChoice.promotions}
      enemy={levelChoice.enemy} open={open} opponents={levelChoice.opponents}
      hidden={!!screen.ambushId} guests={state.units.filter(u => u.guest)}
      fixed={state.fixedLevel ? state.units.filter(u => u.faction === "enemy") : undefined}
      inspect={u => { inspect(u); window.scrollTo(0, 0); }} /> : list}
    <Stash left={supplies?.left ?? levelChoice?.supplies?.left ?? []} />
    <div className="actions"><button className="primary" onClick={() => { window.scrollTo(0, 0); start(); }}>
      <Icon name="flag" />To formation
    </button></div>
  </main>;
}
