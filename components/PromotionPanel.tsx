import { weaponsById, type Weapon } from "../src/translate/weapons";
import { promotionFor, qualifies } from "../src/translate/promotions";
import type { BattleUnit } from "../src/engine/core/battleState";
import { statNames } from "./FocusPicker";

export type PromotionChoice = { active: boolean; enemy?: boolean; toggle?: () => void; weapon?: string; equip?: (weapon: string) => void };

export function PromotionPanel({ id, stats, level, choice }: {
  id: string; stats: BattleUnit["stats"]; level: number; choice: PromotionChoice;
}) {
  const promotion = promotionFor(id);
  if (!promotion) return null;
  const { name, skills, needs, original } = promotion;
  const equipment = promotion.weapons?.map(key => {
    const weapon = weaponsById.get(key)!;
    const grants = skills.filter(s => s.weapon === key).map(s => s.name);
    return weapon.name + (grants.length ? " (" + grants.join(", ") + ")" : "");
  });
  function chip(label: string, value: number, minimum: number) {
    return <span className={value >= minimum ? "met" : ""}>
      {label} {value} <small>needs {minimum}</small>{value >= minimum && " ✓"}
    </span>;
  }
  return <section className="promotion">
    <h2>Promotion</h2>
    {choice.active ? <div>
      <span><b>{name}</b><small>{choice.enemy ? "Enemies promote by themselves when they qualify" :
        "Promoted from " + original}</small></span>
      {!choice.enemy && <button onClick={choice.toggle}>Undo</button>}
    </div> : <>
      <b>{name}</b>
      {equipment ? <p>Can carry {equipment.join(" or ")}.</p> : skills.map(skill => <p key={skill.id}>Gains <b>{skill.name}</b> · {skill.description}</p>)}
      <div className="requirements">
        {chip("Level", level, needs.level)}
        {chip(statNames[needs.stat], stats[needs.stat], needs.value)}
      </div>
      {!choice.enemy && <button disabled={!qualifies(needs, level, stats)} onClick={choice.toggle}>Promote to {name}</button>}
    </>}
  </section>;
}

export function WeaponPanel({ weapon, options, equip }: {
  weapon: Weapon; options: string[]; equip?: (id: string) => void;
}) {
  return <section>
    <h2>Weapon</h2>
    {options.length === 1 ? <p>{weapon.name}</p> : <>
      <div className="level-choice weapon-choice" role="group" aria-label="Weapon">
        {options.map(id => <button key={id} aria-pressed={weapon.id === id}
          onClick={() => equip?.(id)}>{weaponsById.get(id)!.name}</button>)}
      </div>
      <p aria-live="polite">{weapon.note}</p>
    </>}
  </section>;
}
