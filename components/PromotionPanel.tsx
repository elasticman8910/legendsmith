import { requiredGear } from "../src/translate/skillRegistry";
import { equipmentById, weaponsById, type Weapon } from "../src/translate/weapons";
import { promotionWeapon, switchWeapon, promotionFor, promotionsFor, qualifies } from "../src/translate/promotions";
import { classes } from "../src/story/lineupBattle";
import { statsAtLevel, type BattleUnit } from "../src/engine/core/battleState";
import { statNames } from "./FocusPicker";

export type PromotionChoice = { active: boolean; enemy?: boolean; promotion?: ReturnType<typeof promotionFor>; toggle?: (key?: string) => void; weapon?: string; equip?: (weapon: string) => void };

export function PromotionPanel({ id, stats, level, choice }: {
  id: string; stats: BattleUnit["stats"]; level: number; choice: PromotionChoice;
}) {
  const promotion = choice.promotion ?? promotionFor(id);
  if (!promotion) return null;
  const { name, original } = promotion;
  const options = promotionsFor(id).map(rule => {
    const trained = choice.enemy
      ? statsAtLevel(classes.get(id)!, level, undefined, rule.needs.stats.map(n => n.stat)).stats : stats;
    return { rule, trained, ready: qualifies(rule.needs, level, trained) };
  });
  const sole = options.filter(o => o.ready).length === 1;
  return <section className="promotion">
    <h2>Promotion</h2>
    {choice.active && <div>
      <span><b>{name}</b><small>Promoted from {original}</small></span>
      {!choice.enemy && <button onClick={() => choice.toggle?.()}>Undo</button>}
    </div>}
    {choice.enemy && <p>Choosing a class sets its focus automatically.</p>}
    {(!choice.active || choice.enemy) && options.map(({ rule, trained, ready }) =>
      choice.active && rule.key === promotion.key ? null :
        <PromotionRow key={rule.key} promotion={rule}
          level={level} stats={trained} choice={choice} ready={ready} sole={sole} />)}
  </section>;
}

function PromotionRow({ promotion, level, stats, choice, ready, sole }: {
  ready: boolean; sole: boolean;
  promotion: ReturnType<typeof promotionsFor>[number]; level: number; stats: BattleUnit["stats"]; choice: PromotionChoice;
}) {
  const { name, skills, needs } = promotion;
  const id = promotion.key.split(":")[0];
  const current = choice.active ? choice.promotion ?? promotionFor(id) : undefined;
  const held = promotionWeapon(id, current, choice.weapon);
  const next = switchWeapon(id, current, promotion, held.id);
  const equipment = promotion.weapons?.map(key => {
    const weapon = weaponsById.get(key)!;
    const grants = skills.filter(s => requiredGear(s).includes(key)).map(s => s.name);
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
      {skills.map(skill => <p key={skill.id}>Gains <b>{skill.name}</b>{ready && " · " +
        (skill.area?.shape === "charge" ? skill.area["sword"]
          : skill.area && "forms" in skill.area ? skill.description
          : skill.area?.shape === "smite" && next.id === "staff"
          ? skill.area.staff_description : skill.description)}</p>)}
      {(ready || choice.enemy) && equipment && <p>Can carry {equipment.join(" or ")}.</p>}
      {held.id !== next.id && <p>Switches from {held.name.toLowerCase()} to {next.name.toLowerCase()}</p>}
      <div className="requirements">
        {chip("Level", level, needs.level)}
        {needs.stats.map(({ stat, value }) => chip(statNames[stat], stats[stat], value))}
      </div>
      {ready &&
        <button className={sole ? "primary" : undefined} onClick={() => choice.toggle?.(promotion.key)}>Promote to {name}</button>}
  </article>;
}

function modifier(item: { move?: number }) {
  if (!item.move) return "";
  return " · Move " + (item.move > 0 ? "+" : "−") + Math.abs(item.move);
}

export function WeaponPanel({ weapon, equipment, options, equip, hybrid }: {
  weapon: Weapon; equipment?: string[]; hybrid?: string; options: string[]; equip?: (id: string) => void;
}) {
  return <section>
    <h2>Weapon</h2>
    {options.length === 1 ? <p>{weapon.name}{modifier(weapon)}</p> : <>
      <div className="level-choice weapon-choice" style={{ gridTemplateColumns: `repeat(${options.length}, 1fr)` }} role="group" aria-label="Weapon">
        {options.map(id => <button key={id} aria-pressed={weapon.id === id}
          onClick={() => equip?.(id)}>{weaponsById.get(id)!.name}{hybrid === "outrider" && <><br />+ shield</>}</button>)}
      </div>
      <p aria-live="polite">{hybrid === "outrider" ? "Mounted · Move +1"
        : hybrid === "trickster" ? weapon.contact === "melee"
        ? "Iced daggers add half a magic hit" : "Iced staff adds 1 Chill per hit"
        : hybrid === "runeknight" || hybrid === "templar" || hybrid === "chronomancer" ? weapon.contact === "melee"
        ? "Physical · range 1" : "Magic · range 2"
        : hybrid === "battlemage" ? weapon.contact === "melee"
        ? "Spellstrike charges and strikes" : "Spellstrike casts a line of Fire" : weapon.note}{modifier(weapon)}</p>
    </>}
    {equipment?.map(id => {
      const item = equipmentById.get(id)!;
      return <p key={id}>{item.name}{modifier(item)}</p>;
    })}
  </section>;
}
