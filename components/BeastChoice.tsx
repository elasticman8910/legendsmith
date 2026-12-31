import { beasts } from "../src/translate/beastChoice";
import { skillsById } from "../src/translate/skillRegistry";
import { statsAtLevel } from "../src/engine/core/battleState";
import type { BeastKind } from "../src/engine/core/beasts";

export type BeastEditor = { selected?: BeastKind; choose: (id: BeastKind) => void };

export function BeastChoice({ level, editor }: { level: number; editor: BeastEditor }) {
  return <section className="beast-choice">
    <h2>Beast <small>Level {level}</small></h2>
    {beasts.map(b => {
      const s = statsAtLevel(b, level).stats;
      return <button key={b.id} aria-pressed={(editor.selected ?? "wolf") === b.id} onClick={() => editor.choose(b.id)}>
        <b>{b.name}</b> · HP {s.hp} · Move {s.move} · Range {s.range}{b.flies && " · Flies"}
        <small>Atk {s.attack} · Def {s.defense} · Mag {s.magic} · Res {s.resistance} · Spd {s.speed}</small>
        {b.id === "horse" && <small>Can be ridden · +1 Move mounted</small>}
        {b.steps.flatMap(step => step.skills.map(id => {
          const skill = skillsById.get(id)!;
          return <small key={id}><b>{step.level > level && step.level + ": "}{skill.name}</b> · {skill.description}</small>;
        }))}
      </button>;
    })}
  </section>;
}
