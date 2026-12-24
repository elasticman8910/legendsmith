import { weaponsById, type Weapon } from "../src/translate/weapons";
import { promotionFor, promotionsFor, qualifies } from "../src/translate/promotions";
import type { BattleUnit } from "../src/engine/core/battleState";
import { statNames } from "./FocusPicker";

export type PromotionChoice = { active: boolean; enemy?: boolean; promotion?: ReturnType<typeof promotionFor>; toggle?: (key?: string) => void; weapon?: string; equip?: (weapon: string) => void };

export function PromotionPanel({ id, stats, level, choice }: {
  id: string; stats: BattleUnit["stats"]; level: number; choice: PromotionChoice;
}) {
  const promotion = choice.promotion ?? promotionFor(id);
  if (!promotion) return null;
  const { name, original } = promotion;
  const options = choice.enemy ? [promotion] : promotionsFor(id);
  const ready = options.filter(option => qualifies(option.needs, level, stats));
  return <section className="promotion">
    <h2>Promotion</h2>
    {choice.active ? <div>
      <span><b>{name}</b><small>{choice.enemy ? "Enemies promote by themselves when they qualify" :
        "Promoted from " + original}</small></span>
      {!choice.enemy && <button onClick={() => choice.toggle?.()}>Undo</button>}
    </div> : options.map(option => <PromotionRow key={option.key} promotion={option}
      level={level} stats={stats} choice={choice} ready={ready.includes(option)} sole={ready.length === 1} />)}
  </section>;
}

function PromotionRow({ promotion, level, stats, choice, ready, sole }: {
  ready: boolean; sole: boolean;
  promotion: ReturnType<typeof promotionsFor>[number]; level: number; stats: BattleUnit["stats"]; choice: PromotionChoice;
}) {
  const { name, skills, needs } = promotion;
  const equipment = promotion.weapons?.map(key => {
    const weapon = weaponsById.get(key)!;
    const grants = skills.filter(s => s.weapon === key).map(s => s.name);
    return weapon.name + (grants.length ? " (" + grants.join(", ") + ")" : "");
  });
  function chip(label: string, value: number, minimum: number) {
    if (!ready && value >= minimum) return null;
    return <span key={label} className={value >= minimum ? "met" : ""}>
      {label} {value} <small>needs {minimum}</small>{value >= minimum && " ✓"}
    </span>;
  }
  return <article>
      <b>{name}</b>
      {skills.map(skill => <p key={skill.id}>Gains <b>{skill.name}</b>{ready && " · " + skill.description}</p>)}
      {(ready || choice.enemy) && equipment && <p>Can carry {equipment.join(" or ")}.</p>}
      <div className="requirements">
        {chip("Level", level, needs.level)}
        {needs.stats.map(({ stat, value }) => chip(statNames[stat], stats[stat], value))}
      </div>
      {!choice.enemy && ready &&
        <button className={sole ? "primary" : undefined} onClick={() => choice.toggle?.(promotion.key)}>Promote to {name}</button>}
  </article>;
}

export function WeaponPanel({ weapon, options, equip, hybrid }: {
  weapon: Weapon; hybrid?: string; options: string[]; equip?: (id: string) => void;
}) {
  return <section>
    <h2>Weapon</h2>
    {options.length === 1 ? <p>{weapon.name}</p> : <>
      <div className="level-choice weapon-choice" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }} role="group" aria-label="Weapon">
        {options.map(id => <button key={id} aria-pressed={weapon.id === id}
          onClick={() => equip?.(id)}>{weaponsById.get(id)!.name}</button>)}
      </div>
      <p aria-live="polite">{hybrid === "trickster" ? weapon.contact === "melee"
        ? "Iced daggers add Magic damage to each hit" : "Iced staff adds 1 Chill per hit"
        : hybrid ? weapon.contact === "melee"
        ? "Spellstrike charges and strikes" : "Spellstrike casts a line of Fire" : weapon.note}</p>
    </>}
  </section>;
}
