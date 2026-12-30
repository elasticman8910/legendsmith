import type { BattleUnit } from "../src/engine/core/battleState";
import { useState } from "react";
import { canChooseRune, type Rune } from "../src/engine/core/runes";
import { elementNames, type Element } from "../src/engine/core/creatures";
import { runeEffect, shieldNames, shieldRules } from "./runeText";
import { type GuardChoice, canRaiseShield, hasStance, shieldSkill } from "../src/engine/core/shield";
import type { Facing } from "../src/engine/core/facing";
import { label } from "../src/translate/battleWords";
import { Badge, Icon } from "./BattleIcon";

export function WardChoice({ choose, cancel }: { choose: (element: Element) => void; cancel: () => void }) {
  return <section className="decision shield-choice" role="dialog" aria-label="Elemental Shield"
    onKeyDown={e => { if (e.key === "Escape") cancel(); }}>
    <h2>Elemental Shield</h2>
    <button aria-label="Cancel" onClick={cancel}><Icon name="cancel" /></button>
    <div className="actions ward-list">
      {(["fire", "ice", "lightning"] as const).map(element =>
        <button key={element} onClick={() => choose(element)}>
          <b>{shieldNames[element]}</b><small>{shieldRules[element]}</small>
        </button>)}
    </div>
  </section>;
}

export function ShieldChoice({ unit, wait, aim, cancel }: {
  unit: BattleUnit; wait: (rune?: Rune) => void; aim: (hold: GuardChoice, rune?: Rune) => void; cancel: () => void;
}) {
  const who = unit.name === "You" ? "your" : "the " + label(unit.name) + "’s";
  const hold = hasStance(unit) && shieldSkill(unit, true);
  const raise = canRaiseShield(unit);
  const [rune, setRune] = useState(canChooseRune(unit) ? unit.rune : undefined);
  const confront = hasStance(unit) && unit.skills.find(s => s.effect.type === "confront" && !Object.hasOwn(unit.cooldowns, s.id));
  return <section className="decision shield-choice" role="dialog" aria-label="End turn choice"
    onKeyDown={e => { if (e.key === "Escape") cancel(); }}>
    <h2>End {who} turn</h2>
    <button aria-label="Cancel" onClick={cancel}><Icon name="cancel" /></button>
    {rune && <>
      <strong>Rune</strong>
      <div className="actions rune-row" role="group" aria-label="Rune">
        {(["fire", "ice", "lightning", "none"] as const).map(option =>
          <button key={option} aria-pressed={option === rune} onClick={() => setRune(option)}>
            {option === "none" ? "None" : elementNames[option]}
          </button>)}
      </div>
      <p aria-live="polite">{runeEffect(unit, rune)}</p>
    </>}
    {(raise || confront || hold) && <p>{confront ? (raise ? "Raise Shield halves front physical hits. Confront stops enemies beside you."
      : "Confront stops enemies beside you without reducing damage.") : hold ? "Both halve front physical hits. Hold also stops enemies." :
      "Raise Shield halves physical attacks through the front three squares until the next turn and prevents pushes."}</p>}
    <div className={hold || (raise && confront) ? "actions guardian-options" : "actions"}>
      {raise && <button className="primary" onClick={() => aim(false, rune)}><Icon name="crest" />Raise Shield</button>}
      {confront && <button className={raise ? undefined : "primary"} onClick={() => aim("confront")}><Icon name="crest" />Confront</button>}
      {hold && <button onClick={() => aim(true)}><Icon name="crest" />{hold.name}</button>}
      <button onClick={() => wait(rune)}><Icon name="wait" />Wait</button>
    </div>
  </section>;
}

export function ShieldAim({ unit, facing, hold }: { unit: BattleUnit; facing: Facing; hold?: GuardChoice }) {
  return <div className="unit-info" aria-live="polite">
    <Badge unit={unit} />
    <div className="unit-details">
      {hold === "confront" ? <>
        <b>Confront, facing {facing}</b>
        <div>Enemies stop on the four marked squares. Damage is unchanged.</div>
      </> : <>
      <b>{hold ? "Hold the Line" : "Raise Shield"}, facing {facing}</b>
      <div>Halves physical attacks through the three blue squares</div>
      <div className="unit-stats">{hold ? "Enemies stop on the striped squares." : "Lasts until the next turn. Magic is not reduced."}</div>
      </>}
    </div>
  </div>;
}

export function ShieldNote({ amount }: { amount?: number }) {
  if (!amount) return null;
  return <> · halved by its shield<br />From its side or rear the same hit would deal {amount}.</>;
}
