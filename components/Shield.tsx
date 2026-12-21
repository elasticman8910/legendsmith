import type { BattleUnit } from "../src/engine/core/battleState";
import { shieldSkill } from "../src/engine/core/shield";
import type { Facing } from "../src/engine/core/facing";
import { label } from "../src/translate/battleWords";
import { Badge, Icon } from "./BattleIcon";

export function ShieldChoice({ unit, wait, aim, cancel }: {
  unit: BattleUnit; wait: () => void; aim: (hold: boolean) => void; cancel: () => void;
}) {
  const who = unit.name === "You" ? "your" : "the " + label(unit.name) + "’s";
  const hold = shieldSkill(unit, true);
  return <section className="decision shield-choice" role="dialog" aria-label="End turn choice"
    onKeyDown={e => { if (e.key === "Escape") cancel(); }}>
    <h2>End {who} turn</h2>
    <button aria-label="Cancel" onClick={cancel}><Icon name="cancel" /></button>
    <p>{hold ? "Both halve front physical hits. Hold also stops enemies." :
      "Raise Shield halves physical attacks through the front three squares until the next turn and prevents pushes."}</p>
    <div className={hold ? "actions guardian-options" : "actions"}>
      <button className="primary" onClick={() => aim(false)}><Icon name="crest" />Raise Shield</button>
      {hold && <button onClick={() => aim(true)}><Icon name="crest" />{hold.name}</button>}
      <button onClick={wait}><Icon name="wait" />Wait</button>
    </div>
  </section>;
}

export function ShieldAim({ unit, facing, hold }: { unit: BattleUnit; facing: Facing; hold?: boolean }) {
  return <div className="unit-info" aria-live="polite">
    <Badge unit={unit} />
    <div className="unit-details">
      <b>{hold ? "Hold the Line" : "Raise Shield"}, facing {facing}</b>
      <div>Halves physical attacks through the three blue squares</div>
      <div className="unit-stats">{hold ? "Enemies stop on the striped squares." : "Lasts until the next turn. Magic is not reduced."}</div>
    </div>
  </div>;
}

export function ShieldNote({ amount }: { amount?: number }) {
  if (!amount) return null;
  return <> · halved by its shield<br />From its side or rear the same hit would deal {amount}.</>;
}
