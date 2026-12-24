import { BurnRow, HitList, HitRow, type DefeatRule } from "./AreaHits";
import { ShieldNote } from "./Shield";
import { areaTiles } from "../src/engine/core/area";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";
import type { channelMarks } from "../src/engine/core/channel";
import type { previewAttack } from "../src/engine/core/combat";
import type { Skill } from "../src/translate/skillRegistry";
import { label, objectName, attackDamageText, attackText } from "../src/translate/battleWords";
import type { ActionFocus } from "./actionTap";

export function TargetBox({ focus, skill, unit, choose, cancel }: {
  focus: Extract<ActionFocus, {kind:"area"}>; skill: Skill; unit: BattleUnit; choose: (f: ActionFocus) => void; cancel: () => void;
}) {
  const name = objectName(label(unit.name));
  return <section className="decision" aria-label="Choose spell target">
    <h2>Aim {skill.name} at…</h2>
    <p>{label(unit.name)} {unit.name === "You" ? "are" : "is"} on this tile.</p>
    <div className="actions">
      <button onClick={() => choose({ ...focus, follow: unit.id })}>Follow {name}
        <small>Moves with {name}. Cannot miss.</small>
      </button>
      <button onClick={() => choose(focus)}>This area
        <small>Stays on these {areaTiles(focus.centre!, skill.area!).length} tiles.</small>
      </button>
    </div>
    <div className="actions"><button onClick={cancel}>Cancel</button></div>
  </section>;
}

export function ApproachBox({ user, target, preview, attack, back, rule = "fainted" }: {
  user: BattleUnit; target: BattleUnit; preview: NonNullable<ReturnType<typeof previewAttack>>;
  attack: () => void; back: () => void; rule?: DefeatRule;
}) {
  return <section className="decision approach">
    <h2>Attack from this position?</h2>
    {preview.hits ? <HitList hits={preview.hits} rule={rule} /> : <>
      <p>{attackText(label(user.name), label(target.name), label(preview.hit.name), preview.hit !== target)}
        : {attackDamageText(preview)}<ShieldNote amount={preview.unshieldedDamage} /></p>
      <HitRow preview={preview} rule={rule} />
    </>}
    <BurnRow hits={preview.hits ?? [preview]} user={user} rule={rule} />
    <div className="actions">
      <button className={preview.hits && preview.friendly ? "caution" : "primary"} onClick={attack}>Attack</button>
      <button onClick={back}>Go back</button>
    </div>
  </section>;
}

export function ChannelInfo({ state, mark }: { state: BattleState; mark: ReturnType<typeof channelMarks>[number] }) {
  const { caster, skill, turns, followed } = mark;
  const enemy = caster.faction === "enemy";
  const target = state.units.find(u => u.id === followed);
  const name = label(caster.name);
  const startsThisTurn = state.phase === state.firstMover && caster.faction !== state.phase;
  const turn = state.turn + turns - Number(startsThisTurn);
  return <div className={"attack-preview channel-info" + (enemy ? " danger" : "")} aria-live="polite">
    <b>{name} {name === "You" ? "are" : "is"} channeling {skill.name} on {target ? objectName(label(target.name)) : "this area"}</b>
    {caster.channel?.opponentTurns
      ? <div>{enemy ? `Your units have ${turns} turn${turns === 1 ? "" : "s"} before impact.`
        : `Lands after ${turns} enemy turn${turns === 1 ? "" : "s"}.`}</div>
      : <div>Goes off at the start of {enemy ? "enemy" : "your"} turn {turn}.</div>}
    <div>{enemy ? "Bring it down or silence it to stop the spell." :
      "Caster takes 50% more damage. Spell lost if downed or silenced."}</div>
  </div>;
}
