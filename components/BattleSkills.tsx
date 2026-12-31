import { AidPanel } from "./AidPanel";
import { breaks } from "../src/engine/core/treeCombat";
import { useState } from "react";
import type { ActionFocus } from "./actionTap";
import { ElementChoice, FormConfirmation } from "./Summon";
import type { Element } from "../src/engine/core/creatures";
import { leaveForm, previewForm, summonOptions } from "../src/engine/core/summon";
import { gearReason, isPassive } from "../src/translate/skillRegistry";
import { skillDescription } from "../src/engine/core/area";
import { inventory } from "../src/engine/core/carriedItems";
import { CarriedItems } from "./UnitDetails";
import { effectiveDefense, effectiveResistance } from "../src/engine/core/combat";
import { BurnRow, HitRow } from "./AreaHits";
import { castingMoves } from "../src/engine/core/actionReach";
import { effectCount, strikeCost } from "../src/engine/core/hybridStrikes";
import { attackDamageText, mendText, pushText, label, objectName, skillsTitle, skillText, recovery, deathText } from "../src/translate/battleWords";
import { recoveryAmount } from "../src/engine/core/status";
import Link from "next/link";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { itemsById } from "../src/translate/itemRegistry";
import { useSkill, itemStatus, previewDispel, previewSkill, skillStatus, fortifyBonus, fortifyGroup } from "../src/engine/core/skills";
import { WardChoice, ShieldNote } from "./Shield";
import { Icon } from "./BattleIcon";

type ListProps = {
  state: BattleState; user: BattleUnit; choose: (id: string) => void; cancel: () => void;
};

export function ActionSheet({ state, user, items, setFocus, apply }: Pick<ListProps, "user" | "state"> & {
  items: boolean; apply: (state: BattleState) => void; setFocus: (focus: ActionFocus | null) => void;
}) {
  const [summonId, setSummonId] = useState<string | null>(null);
  const [form, setForm] = useState<Element | "leave" | null>(null);
  const [ward, setWard] = useState<string | null>(null);
  if (ward) return <WardChoice cancel={() => setWard(null)}
    choose={element => apply(useSkill(state, ward, user.id, element))} />;
  if (form === "leave") return <FormConfirmation cancel={() => setForm(null)}
    confirm={() => apply(leaveForm(state))} />;
  const offer = form && previewForm(state, form);
  if (offer) return <FormConfirmation offer={offer} cancel={() => setForm(null)} confirm={() => apply(offer.result)} />;
  const summon = user.skills.find(s => s.id === summonId);
  if (summon) {
    const options = summonOptions(state, user, summon)!;
    return <ElementChoice elements={options.elements} form={options.form}
      cancel={() => setSummonId(null)}
      choose={element => options.form ? setForm(element) : setFocus({ kind: "skill", element, actionId: summon.id, id: null })} />;
  }

  function choose(actionId: string) {
    if (items) return setFocus({ kind: "item", id: null, actionId });
    const skill = user.skills.find(s => s.id === actionId);
    if (skill?.effect.type === "summon") return setSummonId(actionId);
    if (skill?.effect.type === "elemental_shield") {
      if (user.rune) return setWard(actionId);
      return apply(useSkill(state, actionId, user.id));
    }
    if (skill?.area) {
      const centre = skill.range === 0 ? { column: user.column, row: user.row } : null;
      return setFocus({ kind: "area", id: null, actionId, centre });
    }
    const self = skill && ["howl", "brood", "sacrifice", "ice_illusion", "fortify", "recovery", "stealth"].includes(skill.effect.type);
    setFocus({ kind: "skill", id: self ? user.id : null, actionId });
  }
  const List = items ? ItemList : SkillList;
  return <List leave={() => setForm("leave")} user={user} state={state} cancel={() => setFocus(null)} choose={choose} />;
}

export function ItemList({ state, user, choose, cancel }: ListProps) {
  const title = user.slots ? "Items" : "Party bag";
  return (
    <section className="skill-list item-list" aria-label={title}>
      <h2>{title} <small>One action each turn</small></h2>
      {inventory(state, user).map(({ id, count }) => {
        const item = itemsById.get(id)!;
        const status = castingMoves(state, id, true).length ? "Ready" : itemStatus(state, user, item);
        return (
          <button key={id} disabled={status !== "Ready"} onClick={() => choose(id)}>
            <Icon name={item.effect.type === "revive" ? "revive" : id === "bandage" ? "heal" : "items"} />
            <span><b>{item.name}</b><small>{item.description}</small></span>
            <strong>x{count}{status !== "Ready" && <small>{status}</small>}</strong>
          </button>
        );
      })}
      <button className="close" onClick={cancel}><Icon name="cancel" />Cancel</button>
    </section>
  );
}

export function SkillList({ state, user, choose, cancel, leave }: ListProps & { leave?: () => void }) {
  return (
    <section className="skill-list" aria-label="Skills">
      <h2><span>{skillsTitle(user.name)}</span> <small>One action each turn</small></h2>
      {user.borrowed?.skills.filter(s => !user.skills.some(k => k.id === s.id)).map(s =>
        <button key={s.id} disabled><Icon name="skills" /><span>{s.name} · from {user.borrowed!.name}</span>
          <strong>{user.borrowed!.name} is down</strong></button>)}
      {user.unavailableSkills?.map(skill => <button key={skill.id} disabled>
        <Icon name="skills" /><b>{skill.name}</b>
        <strong>{gearReason(skill, user.weapon, user.equipment)}</strong>
      </button>)}
      {user.skills.filter(s => !s.end_turn && (!user.recklessAgain || s.reckless)).map(skill => {
        const title = user.borrowed?.skills.some(s => s.id === skill.id)
          ? skill.name + " · from " + user.borrowed.name : skill.name;
        if (isPassive(skill.effect.type)) return <div className="passive" key={skill.id}>
          <b>{title}</b><small>{skillDescription(skill, user.weapon, user.dazzled, !user.mounted)}</small>
        </div>;
        const formOffer = skill.effect.type === "summon" && summonOptions(state, user, skill)?.form;
        const current = skillStatus(state, user, skill);
        const canApproach = !skill.area || (skill.area.shape === "wall" && current === "No target in range");
        const status = canApproach && castingMoves(state, skill.id).length ? "Ready" : current;
        return (
          <button key={skill.id} disabled={status !== "Ready"} onClick={() => choose(skill.id)}>
            <Icon name="skills" />
            <span><b>{title}</b><small>{user.recklessAgain && skill.reckless ? "Second strike · costs " + strikeCost(skill, user) + " HP" : formOffer ? "Take creature form with your remaining HP" : skillDescription(skill, user.weapon, user.dazzled, !user.mounted)}
              {skill.area?.shape === "cross" && " · cross"}
              {skill.area?.shape === "radius" && !skill.sacrifice && " · " + skill.area.size + " tiles around"}
            </small></span>
            <strong>{status}</strong>
          </button>
        );
      })}
      {user.form && <button onClick={leave} disabled={user.hasAttacked || user.hasActed}>
        <Icon name="warning" /><b>Leave creature form</b>
      </button>}
      <button className="close" onClick={cancel}><Icon name="cancel" />Cancel</button>
    </section>
  );
}

export function cooldownText(turns: number | undefined) {
  if (turns === undefined) return "";
  if (turns === 0) return "Ready again next turn.";
  return `Unavailable for ${turns} ${turns === 1 ? "turn" : "turns"} after this.`;
}

export function DispelPanel({ preview }: { preview: NonNullable<ReturnType<typeof previewDispel>> }) {
  const { target, square, removed, skill } = preview;
  return <div className="attack-preview help" aria-live="polite">
    <b>{skill.name} · {target?.name ?? `Square (${square.column + 1}, ${square.row + 1})`}</b>
    <div>{removed.length ? "Removes: " + removed.join(", ") : "Nothing to remove"}
      {preview.healed > 0 && <strong className="gain"> · +{preview.healed} HP</strong>}
    </div>
    <div>{cooldownText(skill.cooldown)}</div>
  </div>;
}

type SkillPanelProps = {
  state: BattleState; user: BattleUnit; actionId: string; item: boolean; preview: ReturnType<typeof previewSkill>;
};

export function SkillPanel(props: SkillPanelProps) {
  if (!props.preview) return <SkillDetails {...props} />;
  const { preview } = props;
  if ("support" in preview) return <AidPanel preview={preview} />;
  const cost = "reckless" in preview.skill ? strikeCost(preview.skill, props.user) : 0;
  const after = preview.result.units.find(u => u.id === props.user.id)!;
  const condemn = "condemn" in preview.skill && preview.skill.condemn;
  const count = condemn ? effectCount(preview.hit, condemn.limit) : 0;
  const removed = "break_guard" in preview.skill && preview.skill.break_guard && breaks(preview.hit);
  return <div className={`attack-preview single-preview skill-preview${preview.friendly ? " warning" : preview.damage ? "" : " help"}`} aria-live="polite">
    <SkillDetails {...props} />
    {condemn && <div>×{(1 + count * condemn.bonus).toFixed(1)} · {count} {count === 1 ? "effect" : "effects"}</div>}
    {cost > 0 && <div>Costs {cost} HP · {props.user.hp} → {after.hp}
      {!after.hp && <strong> · This will down you</strong>}
      {after.recklessAgain && <div>Move restored · One more Reckless Strike</div>}
    </div>}
    {"drain" in preview.skill && preview.skill.drain && <div className="gain">
      Bloodthirst · HP {props.user.hp} → {after.hp}
    </div>}
    {"judgment" in preview.skill && preview.skill.judgment && <div>Store {props.user.judgment}</div>}
    {removed && <div>{removed.length ? "Breaks: " + removed.join(", ") : "Nothing to break"}</div>}
    {"pin" in preview.skill && preview.skill.pin && !("warded" in preview && preview.warded) && !("blockedStatus" in preview && (preview.blockedStatus === "Pinned" || preview.blockedStatus === "Thick Skull")) && <div>Pins the target</div>}
    <BurnRow result={preview.result} hits={[preview]} user={props.user} rule={props.state.rules.defeat_rule} />
    {!["ice_illusion", "aegis", "elemental_shield", "fortify"].includes(preview.skill.effect.type) && <HitRow result={preview.result} preview={preview} rule={props.state.rules.defeat_rule} />}
  </div>;
}

function SkillDetails({ state, user, actionId, item, preview }: SkillPanelProps) {
  const skill = item ? itemsById.get(actionId)! : user.skills.find(s => s.id === actionId)!;
  if (!preview) return <div className="attack-preview help">{skill.name}<br />Choose a marked target.</div>;
  const { hit, aimed, friendly, damage, targetHpAfter, result } = preview;
  if ("cooldown" in skill && skill.effect.type === "ice_illusion") {
    return <div><b>Ice Illusion</b><div>{skill.description}. Only an ordinary attack remains.</div>
      <div>{cooldownText(skill.cooldown)}</div></div>;
  }
  if ("cooldown" in skill && (skill.effect.type === "recovery" || skill.effect.type === "stealth")) {
    return <div>
      <b>{skill.name}</b>
      <div>{skill.effect.type === "recovery"
        ? `Heal ${recoveryAmount(user.maxHp, skill.effect.fraction)} HP next turn, then half as much each turn.`
        : `Hide until next turn, then move through enemies and deal ${skill.effect.bonus * 100}% more on each ordinary hit.`}</div>
      <div>{cooldownText(skill.cooldown)}</div>
    </div>;
  }
  if ("cooldown" in skill && skill.effect.type === "aegis") {
    return <div>
      <b>Aegis · Until your next turn</b>
      {(user === hit ? [user] : [user, hit]).map(member => {
        const after = result.units.find(u => u.id === member.id)!;
        return <div key={member.id}>{member.name} · Def {effectiveDefense(member)} → {effectiveDefense(after)}
          {" · Res "}{effectiveResistance(member)} → {effectiveResistance(after)}</div>;
      })}
      <div>{cooldownText(skill.cooldown)}</div>
    </div>;
  }
  if ("cooldown" in skill && skill.effect.type === "elemental_shield") {
    return <div><b>{skill.name}</b><div>{skill.description}</div><div>{cooldownText(skill.cooldown)}</div></div>;
  }
  if ("cooldown" in skill && skill.effect.type === "fortify") {
    return <div>
      <b>{skill.name} · +{fortifyBonus(user, skill.effect.fraction, skill.effect.stat)} {skill.effect.stat ? "Resistance" : "Defense"} until your next turn</b>
      <div>{fortifyGroup(state, user).map(u => u.name).join(", ")}</div>
      <div>{cooldownText(skill.cooldown)}</div>
    </div>;
  }
  const shield = <ShieldNote amount={"unshieldedDamage" in preview && typeof preview.unshieldedDamage === "number" ? preview.unshieldedDamage : undefined} />;
  const after = result.units.find(unit => unit.id === hit.id)!;
  let consequence = "";
  if (after.downed) consequence = after.downCount === undefined ? " · goes down" : ` · down count ${after.downCount}`;
  if (after.defeated) consequence = state.rules.defeat_rule === "fainted" ? " · defeated" : " · dead";
  if (after.defeated && hit.downCount === 1) consequence = " · dies immediately";
  if ("silence" in skill && skill.silence && !("warded" in preview && preview.warded) && !("blockedStatus" in preview && preview.blockedStatus === "Silence")) {
    const broken = hit.skills.find(s => s.id === hit.channel?.skillId);
    return <div>
      <b>{skillText(label(user.name), skill.name, label(aimed.name), false)}: −{damage}{shield}</b>
      <div>{hit !== aimed && "Hits " + objectName(label(hit.name)) + " instead · "}
        {consequence ? consequence.slice(3) : "Silenced next turn"}{broken && " · Breaks " + broken.name}</div>
    </div>;
  }
  if ("cooldown" in skill && (skill.push || "scale" in skill.effect)) {
    const moved = after.column !== hit.column || after.row !== hit.row;
    const title = skill.push ? skillText(label(user.name), skill.name, label(aimed.name), false)
      : mendText(label(user.name), skill.name, label(hit.name));
    const detail = skill.push ? pushText(damage, moved) : `Heals ${targetHpAfter - hit.hp}`;
    return <div>
      <b>{title}</b>
      <div>{friendly && "Warning: an ally will be hit! "}{detail}{consequence}{shield}</div>
      <div className="stats">{label(hit.name)} {hit.hp} to {targetHpAfter} HP. {cooldownText(skill.cooldown)}</div>
    </div>;
  }
  const amount = attackDamageText({ damage, secondDamage: "secondDamage" in preview ? preview.secondDamage : undefined });
  const effect = damage
    ? `${amount} · ${targetHpAfter} HP${consequence}`
    : `${recovery(label(hit.name), skill.effect.type === "revive")} with ${targetHpAfter}/${hit.maxHp} HP.`;
  return (
    <div>
      {friendly && <strong>Warning: an ally will be hit!</strong>}
      <b>{skillText(label(user.name), skill.name, label(aimed.name), user === aimed)}</b>
      <div>{hit !== aimed && `Hits ${objectName(label(hit.name))} instead · `}{effect}{shield}</div>
      {"guard" in skill && skill.guard && <div>Shield raised toward the target</div>}
      {result.outcome ? <div>{result.outcome === "victory" ? "Victory" : "Defeat"}</div> :
        <>
          {skill.effect.type === "revive" && <div>{hit.downCount !== undefined && `Keeps down count ${hit.downCount} of 3. `}Can act this turn.</div>}
          {"cooldown" in skill ? <div>{!skill.reckless && cooldownText(skill.cooldown)}</div>
            : user.slots ? <div>Used up after this</div> : <div>{result.bag.find(i => i.id === actionId)?.count ?? 0} left after use.</div>}
        </>}
    </div>
  );
}

export function DownPanel({ unit, state }: { unit: BattleUnit; state: BattleState }) {
  const count = unit.downCount;
  const phasePassed = unit.faction === state.firstMover && state.phase !== state.firstMover;
  const deadline = state.turn + (count ?? 0) - 1 + Number(phasePassed);
  return (
    <div className="attack-preview fallen" aria-live="polite">
      <strong>{label(unit.name)} · Down{count !== undefined && ` · ${count} ${count === 1 ? "turn" : "turns"} left`}</strong>
      {state.units.some(u => u.vigil === unit.id) && <div className="magic-note">Vigil · revives next turn</div>}
      <div>Facing {unit.facing}</div>
      <CarriedItems unit={unit} />
      {count === undefined ? "Can be revived" : unit.faction === "ally"
        ? `Dies when your turn ${deadline} ends unless revived or you win first.`
        : `Dies when the enemy's turn ${deadline} ends.`}
    </div>
  );
}

export function keyDeath(state: BattleState) {
  return state.units.find(unit => unit.id === state.keyDeathId);
}

export function GameOver({ returnToCamp, unit, storyHref, retry }: {
  returnToCamp?: () => void; unit?: BattleUnit; storyHref?: string; retry: () => void;
}) {
  return <section className="game-over">
    <div className="panel">
      <h2>{returnToCamp ? "Defeat" : "Game over"}</h2>
      <p>{unit ? (returnToCamp ? "You have fallen." : deathText(label(unit.name), !!storyHref)) : "The fight is lost."}</p>
      <div className="actions">
        <button className="primary" onClick={retry}>Try again</button>
        {returnToCamp ? <button onClick={returnToCamp}>Return to Camp</button> : <Link href={storyHref ?? "/battle"} replace={!!storyHref}>{storyHref ? "Back to before the battle" : "Battles"}</Link>}
      </div>
    </div>
  </section>;
}
