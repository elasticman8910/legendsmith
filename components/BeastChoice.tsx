import { horseStats } from "../src/engine/core/riding";
import { beasts } from "../src/translate/beastChoice";
import { skillsById } from "../src/translate/skillRegistry";
import { statsAtLevel } from "../src/engine/core/battleState";
import type { BeastKind } from "../src/engine/core/beasts";

export type BeastEditor = { selected?: BeastKind; choose: (id: BeastKind) => void };

export function BeastChoice({ level, editor, owner }: {
  level: number; editor: BeastEditor; owner: Parameters<typeof horseStats>[0];
}) {
  const horse = horseStats(owner);
  return <section className="beast-choice">
    <h2>Beast <small>Level {level}</small></h2>
    {beasts.map(b => {
      const s = statsAtLevel(b, level).stats;
      return <button key={b.id} aria-pressed={(editor.selected ?? "wolf") === b.id} onClick={() => editor.choose(b.id)}>
        <b>{b.name}</b> · HP {s.hp} · Move {s.move} · Range {s.range}{b.flies && " · Flies"}
        <small>Atk {s.attack} · Def {s.defense} · Mag {s.magic} · Res {s.resistance} · Spd {s.speed}</small>
        {[b.passive, b.ability].map(id => {
          const skill = skillsById.get(id)!;
          return <small key={id}><b>{skill.name}</b> · {skill.description}</small>;
        })}
      </button>;
    })}
    <button aria-pressed={editor.selected === "horse"} onClick={() => editor.choose("horse")}>
      <b>Horse</b> · HP {horse.hp} · Mounted Move +1
      <small>Def {horse.defense} · Res {horse.resistance} · Spd {horse.speed}</small>
      <small>Starts mounted · Horse cannot act · No borrowed skills</small>
    </button>
  </section>;
}
