import { skillDescription } from "../src/engine/core/area";
import { stepUnits } from "../src/engine/core/focus";
import { grantId, treeSteps, type Grant, type PartySteps } from "../src/translate/classTree";
import type { promotionFor } from "../src/translate/promotions";
import type { BattleUnit } from "../src/engine/core/battleState";
import { skillsById } from "../src/translate/skillRegistry";
import { EnemySkillCaption } from "./UnitDetails";
import { statNames } from "./FocusPicker";
import "./tree.css";

export type TreeEditor = { steps: PartySteps; change: (next: PartySteps) => void };

export function ClassTree({ rule, level, base, editor, weapon, enemy }: {
  enemy?: boolean;
  weapon?: BattleUnit["weapon"];
  rule: NonNullable<ReturnType<typeof promotionFor>>; level: number;
  base: BattleUnit["stats"]; editor?: TreeEditor;
}) {
  const picks = editor?.steps[rule.key];
  function name(g: Grant) {
    if ("creature_skills" in g) return "Creature skills";
    if ("skill" in g) return skillsById.get(g.skill)!.name;
    const amount = stepUnits(base, g.stat, rule.needs.stats.map(n => n.stat)) / 60;
    return statNames[g.stat] + " +" + (Number.isInteger(amount) ? amount : amount.toFixed(1));
  }
  return <section className="class-tree">
    <h2>Tree <small>{rule.name}</small></h2>
    {enemy && level >= 16 && <EnemySkillCaption />}
    <div><b>10 · Reached</b><span>{rule.skills.map(s => s.name).join(", ")}</span></div>
    {treeSteps(rule, level, picks).map(({ key, reached, grants, selected }) => {
      const skill = selected && "skill" in selected && skillsById.get(selected.skill);
      return <div key={key} className={reached && selected ? undefined : "locked"}>
        <b>{key} · {reached && selected ? "Reached" : "Locked"}</b>
        {!selected ? <span>Not yet available</span> : reached && grants.length > 1 && editor ?
          <div className="tree-choices">
            {grants.map(grant => <button key={grantId(grant)} aria-pressed={grant === selected}
              onClick={() => editor.change({ ...editor.steps, [rule.key]: { ...picks, [key]: grantId(grant) } })}>
              {name(grant)}
            </button>)}
          </div> : <span>{skill || grants.length === 1 ? name(selected) : "Stat choice"}</span>}
        {reached && selected && "creature_skills" in selected && selected.creature_skills.map(id => {
          const spell = skillsById.get(id)!;
          return <small key={id}><b>{spell.name}</b> · {spell.description}</small>;
        })}
        {reached && skill && <small>{skillDescription(skill, weapon)}</small>}
      </div>;
    })}
    <div className="locked"><b>25 · Locked</b><span>Final form</span></div>
  </section>;
}
