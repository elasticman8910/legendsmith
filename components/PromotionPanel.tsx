import { promotionFor, qualifies } from "../src/translate/promotions";
import type { BattleUnit } from "../src/engine/core/battleState";
import { statNames } from "./FocusPicker";

export type PromotionChoice = { active: boolean; toggle: () => void };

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
      {skills.map(skill => <p key={skill.id}>Gains <b>{skill.name}</b> · {skill.description}</p>)}
      <div className="requirements">
        {chip("Level", level, needs.level)}
        {chip(statNames[needs.stat], stats[needs.stat], needs.value)}
      </div>
      <button disabled={!qualifies(needs, level, stats)} onClick={choice.toggle}>Promote to {name}</button>
    </>}
  </section>;
}
