import { weaponsById, type Weapon } from "../src/translate/weapons";
import { promotionFor, qualifies } from "../src/translate/promotions";
import type { BattleUnit } from "../src/engine/core/battleState";
import { statNames } from "./FocusPicker";

export type PromotionChoice = { active: boolean; toggle: () => void; weapon?: string; equip?: (weapon: string) => void };

export function PromotionPanel({ id, stats, level, choice }: {
  id: string; stats: BattleUnit["stats"]; level: number; choice: PromotionChoice;
}) {
  const promotion = promotionFor(id);
  if (!promotion) return null;
  const { name, skills, needs, original } = promotion;
  function chip(label: string, value: number, minimum: number) {
    return <span className={value >= minimum ? "met" : ""}>
      {label} {value} <small>needs {minimum}</small>{value >= minimum && " ✓"}
    </span>;
  }
  return <section className="promotion">
    <h2>Promotion</h2>
    {choice.active ? <div>
      <span><b>{name}</b><small>Promoted from {original}</small></span>
      <button onClick={choice.toggle}>Undo</button>
    </div> : <>
      <b>{name}</b>
      {promotion.weapons ? <p>Can carry an axe (Sunder) or a lance.</p> : skills.map(skill => <p key={skill.id}>Gains <b>{skill.name}</b> · {skill.description}</p>)}
      <div className="requirements">
        {chip("Level", level, needs.level)}
        {chip(statNames[needs.stat], stats[needs.stat], needs.value)}
      </div>
      <button disabled={!qualifies(needs, level, stats)} onClick={choice.toggle}>Promote to {name}</button>
    </>}
  </section>;
}

export function WeaponPanel({ weapon, options, equip, grant }: {
  weapon: Weapon; options: string[]; grant?: string; equip?: (id: string) => void;
}) {
  const gift = weapon.pattern === "line" ? "Reaches 2 squares in a straight line and hits both"
    : grant;
  return <section>
    <h2>Weapon</h2>
    {options.length === 1 ? <p>{weapon.name}</p> : <>
      <div className="level-choice weapon-choice" role="group" aria-label="Weapon">
        {options.map(id => <button key={id} aria-pressed={weapon.id === id}
          onClick={() => equip?.(id)}>{weaponsById.get(id)!.name}</button>)}
      </div>
      <p aria-live="polite">{gift}</p>
    </>}
  </section>;
}
