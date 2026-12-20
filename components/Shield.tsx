import type { BattleUnit } from "../src/engine/core/battleState";
import type { Facing } from "../src/engine/core/facing";
import { label } from "../src/translate/battleWords";
import { Badge, Icon } from "./BattleIcon";

export function ShieldChoice({ unit, wait, aim, cancel }: {
  unit: BattleUnit; wait: () => void; aim: () => void; cancel: () => void;
}) {
  const who = unit.name === "You" ? "your" : "the " + label(unit.name) + "’s";
  return <section className="decision shield-choice" role="dialog" aria-label="End turn choice"
    onKeyDown={e => { if (e.key === "Escape") cancel(); }}>
    <h2>End {who} turn</h2>
    <button aria-label="Cancel" onClick={cancel}><Icon name="cancel" /></button>
    <p>Raise Shield halves physical attacks through the front three squares until the next turn and prevents pushes.</p>
    <div className="actions">
      <button className="primary" onClick={aim}><Icon name="crest" />Raise Shield</button>
      <button onClick={wait}><Icon name="wait" />Wait</button>
    </div>
  </section>;
}

export function ShieldAim({ unit, facing }: { unit: BattleUnit; facing: Facing }) {
  return <div className="unit-info" aria-live="polite">
    <Badge unit={unit} />
    <div className="unit-details">
      <b>Raise Shield, facing {facing}</b>
      <div>Halves physical attacks through the three blue squares</div>
      <div className="unit-stats">Lasts until the next turn. Magic is not reduced.</div>
    </div>
  </div>;
}

export function ShieldNote({ amount }: { amount?: number }) {
  if (!amount) return null;
  return <> · halved by its shield<br />From its side or rear the same hit would deal {amount}.</>;
}
