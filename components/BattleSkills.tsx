import Link from "next/link";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import { previewSkill, skillStatus } from "../src/engine/core/skills";
import { Icon } from "./BattleIcon";

export function SkillList({ state, user, choose, cancel }: {
  state: BattleState; user: BattleUnit; choose: (id: string) => void; cancel: () => void;
}) {
  return (
    <section className="skill-list" aria-label="Skills">
      <h2>{user.name}’s skills <small>One action each turn</small></h2>
      {user.skills.map(skill => {
        const status = skillStatus(state, user, skill);
        return (
          <button key={skill.id} disabled={status !== "Ready"} onClick={() => choose(skill.id)}>
            <Icon name="skills" />
            <span><b>{skill.name}</b><small>{skill.description}</small></span>
            <strong>{status}</strong>
          </button>
        );
      })}
      <button className="close" onClick={cancel}><Icon name="cancel" />Cancel</button>
    </section>
  );
}

export function SkillPanel({ state, user, skillId, preview }: {
  state: BattleState; user: BattleUnit; skillId: string; preview: ReturnType<typeof previewSkill>;
}) {
  const skill = user.skills.find(s => s.id === skillId)!;
  if (!preview) return <div className="attack-preview help">{skill.name}<br />Choose a marked target.</div>;
  const { hit, aimed, friendly, damage, targetHpAfter, result } = preview;
  const after = result.units.find(unit => unit.id === hit.id)!;
  let consequence = "";
  if (after.fled) consequence = " · flees";
  if (after.downed) consequence = " · down";
  if (after.defeated) consequence = state.rules.defeat_rule === "fainted" ? " · defeated" : " · dead";
  const effect = damage
    ? `${damage} damage · ${targetHpAfter} HP${consequence}`
    : `${hit.name} ${skill.effect.type === "revive" ? "gets up" : "heals"} with ${targetHpAfter}/${hit.maxHp} HP.`;
  return (
    <div className={`attack-preview skill-preview ${friendly ? "warning" : damage ? "" : "help"}`} aria-live="polite">
      {friendly && <strong>Warning: an ally will be hit!</strong>}
      <b>{user.name} uses {skill.name} on {aimed.name}</b>
      <div>{hit !== aimed && `Hits ${hit.name} instead · `}{effect}</div>
      {result.outcome ? <div>{result.outcome === "victory" ? "Victory" : "Defeat"}</div> :
        <div>{skill.effect.type === "revive" && "Acts next turn. "}Ready again in {skill.cooldown} turns.</div>}
    </div>
  );
}

export function DownPanel({ unit, turn }: { unit: BattleUnit; turn: number }) {
  const count = unit.downed;
  return (
    <div className="attack-preview fallen" aria-live="polite">
      <strong>{unit.name} · Down · {count} {count === 1 ? "turn" : "turns"} left</strong>
      Dies at the end of enemy turn {turn + count - 1} unless revived{unit.faction === "ally" && " or you win first"}.
    </div>
  );
}

export function keyDeath(state: BattleState) {
  return state.units.find(unit => unit.id === state.keyDeathId);
}

export function GameOver({ unit, storyHref, retry }: {
  unit: BattleUnit; storyHref?: string; retry: () => void;
}) {
  return <section className="game-over">
    <div className="panel">
      <h2>Game over</h2>
      <p>{unit.name} has died. {storyHref && "The story cannot go on without them."}</p>
      <div className="actions">
        <button className="primary" onClick={retry}>Try again</button>
        <Link href={storyHref ?? "/battle"} replace={!!storyHref}>{storyHref ? "Back to before the battle" : "Battles"}</Link>
      </div>
    </div>
  </section>;
}
