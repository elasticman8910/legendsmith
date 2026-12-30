import { areaResult, AreaHits, BurnRow, HitList, HitRow, type DefeatRule } from "./AreaHits";
import { ShieldNote } from "./Shield";
import { previewArea, areaTiles } from "../src/engine/core/area";
import { groupId } from "../src/engine/core/creatures";
import { isInBattle, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { releasePreview, releasesOnFinish, type channelMarks } from "../src/engine/core/channel";
import type { previewAttack } from "../src/engine/core/combat";
import type { Skill } from "../src/translate/skillRegistry";
import { flightText, label, objectName, attackDamageText, attackText } from "../src/translate/battleWords";
import type { ActionFocus } from "./actionTap";

export function TargetBox({ state, focus, skill, unit, caster, choose, cancel }: {
  state: BattleState; caster: BattleUnit;
  focus: Extract<ActionFocus, {kind:"area"}>; skill: Skill; unit: BattleUnit; choose: (f: ActionFocus) => void; cancel: () => void;
}) {
  const shot = skill.area?.shape === "charged";
  const name = objectName(label(unit.name));
  function forecast(lock?: string) {
    if (!caster.skills.some(s => s.effect.type === "focus")) return null;
    const cast = previewArea(state, caster.id, skill.id, focus.centre!, lock);
    if (!cast) return null;
    const { hits } = cast;
    const result = areaResult(cast);
    return <small>{hits[0]?.focus ?? "No Focus bonus"} · {hits.map(h => label(h.hit.name) + " −" + h.damage + flightText(result, h.hit.id)).join(", ")}</small>;
  }
  return <section className="decision" aria-label="Choose spell target">
    <h2>Aim {skill.name} at…</h2>
    <p>{label(unit.name)} {unit.name === "You" ? "are" : "is"} on this tile.</p>
    <div className="actions">
      <button onClick={() => choose({ ...focus, follow: unit.id })}>Follow {name}
        <small>{shot ? "First unit in the line, within 5." : <>Moves with {name}. Cannot miss.</>}</small>{forecast(unit.id)}
      </button>
      <button onClick={() => choose(focus)}>This area
        <small>{shot ? "Aim here at release." : <>Stays on these {areaTiles(focus.centre!, skill.area!, caster).length} tiles.</>}</small>{forecast()}
      </button>
    </div>
    <div className="actions"><button onClick={cancel}>Cancel</button></div>
  </section>;
}

export function ApproachBox({ user, target, preview, result, attack, back, rule = "fainted" }: {
  result?: BattleState; user: BattleUnit; target: BattleUnit; preview: NonNullable<ReturnType<typeof previewAttack>>;
  attack: () => void; back: () => void; rule?: DefeatRule;
}) {
  return <section className="decision approach">
    <h2>Attack from this position?</h2>
    {preview.hits ? <HitList result={result} hits={preview.hits} rule={rule} /> : <>
      <p>{attackText(label(user.name), label(target.name), label(preview.hit.name), preview.hit !== target)}
        : {attackDamageText(preview)}{flightText(result, preview.hit.id)}<ShieldNote amount={preview.unshieldedDamage} /></p>
      <HitRow preview={preview} rule={rule} />
    </>}
    <BurnRow result={result} hits={preview.hits ?? [preview]} user={user} rule={rule} />
    <div className="actions">
      <button className={preview.hits && preview.friendly ? "caution" : "primary"} onClick={attack}>Attack</button>
      <button onClick={back}>Go back</button>
    </div>
  </section>;
}

export function countdownText(state: BattleState, caster: BattleUnit, turns: number) {
  const name = caster.name;
  if (releasesOnFinish(state, caster)) {
    const side = caster.faction === "ally" ? "your" : "the enemy's";
    return `Lands after ${turns} more of ${side} units' turns, or when ${name} ends its turn.`;
  }
  const standing = new Set(state.units.filter(u => !u.companion?.mountOnly && u.faction !== caster.faction && isInBattle(u)
    && (u.faction !== state.phase || !u.hasActed)).map(groupId)).size;
  const count = turns + (turns === 1 ? " turn" : " turns");
  if (caster.faction === "enemy") {
    if (standing >= turns) return "Your units have " + count + " before impact.";
    const left = standing === 1 ? "1 turn" : standing + " turns";
    return "Your " + left + " will not finish it. It lands in the enemy's turn, at the latest when " + name + " acts.";
  }
  if (standing >= turns) return "Lands after " + turns + (turns === 1 ? " enemy turn." : " enemy turns.");
  return "Lands after " + count + ": " + standing + " enemy, then your own. At the latest when " + name + " ends its next turn.";
}

export function ChannelInfo({ state, mark }: { state: BattleState; mark: ReturnType<typeof channelMarks>[number] }) {
  const { caster, skill, turns, followed } = mark;
  const enemy = caster.faction === "enemy";
  const target = state.units.find(u => u.id === followed);
  const name = label(caster.name);
  const startsThisTurn = state.phase === state.firstMover && caster.faction !== state.phase;
  const turn = state.turn + turns - Number(startsThisTurn);
  const releasing = state.selectedUnitId === caster.id && releasesOnFinish(state, caster);
  const showArea = releasing || skill.effect.type === "prayer" || caster.skills.some(s => s.effect.type === "focus");
  const preview = showArea && releasePreview(state, caster);
  return <>
    <div className={"attack-preview channel-info" + (enemy ? " danger" : "")} aria-live="polite">
      <b>{name} {name === "You" ? "are" : "is"} channeling {skill.name} on {target ? objectName(label(target.name)) : "this area"}</b>
      {caster.channel?.opponentTurns
        ? <div>{countdownText(state, caster, turns)}</div>
        : <div>Goes off at the start of {enemy ? "enemy" : "your"} turn {turn}.</div>}
      <div>{enemy ? "Bring it down or silence it to stop the spell." :
        "Caster takes 50% more damage. Spell lost if downed or silenced."}</div>
      {preview && !preview.hits.length && <div>Hits no one</div>}
      {preview && preview.friendly && <strong className="own-hit">Your units will be hit</strong>}
      {releasing && !preview && <div>Out of range. The spell will fizzle.</div>}
    </div>
    {preview && <AreaHits preview={preview} />}
  </>;
}
