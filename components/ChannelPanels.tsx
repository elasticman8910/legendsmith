import { areaTiles } from "../src/engine/core/area";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import type { channelMarks } from "../src/engine/core/channel";
import type { previewAttack } from "../src/engine/core/combat";
import type { Skill } from "../src/translate/skillRegistry";
import { label, objectName, attackText } from "../src/translate/battleWords";
import type { ActionFocus } from "./actionTap";

export function TargetBox({ focus, skill, unit, choose }: {
  focus: Extract<ActionFocus, {kind:"area"}>; skill: Skill; unit: BattleUnit; choose: (f: ActionFocus) => void;
}) {
  const name = objectName(label(unit.name));
  const area = { ...focus, ask: undefined };
  return <section className="decision" aria-label="Choose spell target">
    <h2>Aim {skill.name} at…</h2>
    <p>{label(unit.name)} {unit.name === "You" ? "are" : "is"} on this tile.</p>
    <div className="actions">
      <button onClick={() => choose({ ...area, follow: unit.id })}>Follow {name}
        <small>Moves with {name}. Cannot miss.</small>
      </button>
      <button onClick={() => choose(area)}>This area
        <small>Stays on these {areaTiles(focus.centre!, skill.area!).length} tiles.</small>
      </button>
    </div>
    <div className="actions"><button onClick={() => choose({ ...area, centre: null })}>Cancel</button></div>
  </section>;
}

export function ApproachBox({ user, target, preview, attack, back }: {
  user: BattleUnit; target: BattleUnit; preview: NonNullable<ReturnType<typeof previewAttack>>;
  attack: () => void; back: () => void;
}) {
  return <section className="decision">
    <h2>Attack from this position?</h2>
    <p>{attackText(label(user.name), label(target.name), label(preview.hit.name), preview.hit !== target)}
      : {preview.damage} damage ({preview.hit.hp} to {preview.targetHpAfter} HP)</p>
    <div className="actions">
      <button className="primary" onClick={attack}>Attack</button>
      <button onClick={back}>Go back</button>
    </div>
  </section>;
}

export function ChannelInfo({ state, mark, shown }: { state: BattleState; shown?: BattleUnit; mark: ReturnType<typeof channelMarks>[number] }) {
  const { caster, skill, turns, followed } = mark;
  const enemy = caster.faction === "enemy";
  const target = state.units.find(u => u.id === followed);
  const name = label(caster.name);
  const turn = state.turn + turns - Number(enemy && state.phase === "ally");
  return <div className={"attack-preview channel-info" + (enemy ? " danger" : "")} aria-live="polite">
    <b>{name} {name === "You" ? "are" : "is"} channeling {skill.name} on {target ? objectName(label(target.name)) : "this area"}</b>
    {shown && shown !== caster && <div>{label(shown.name)} · HP {shown.hp}/{shown.maxHp}</div>}
    {shown?.silencedUntil && <div>Silenced: no skills {state.phase === shown.faction ? "this" : "next"} turn</div>}
    <div>Goes off at the start of {enemy ? "enemy" : "your"} turn {turn}.</div>
    <div>{enemy ? "Bring it down or silence it to stop the spell." :
      "Caster takes 50% more damage. Spell lost if downed or silenced."}</div>
  </div>;
}
