import type { BattleState, BattleUnit, Tile } from "../src/engine/core/battleState";
import { elementNames, outOfReach, type Element } from "../src/engine/core/creatures";
import type { previewForm, previewSummon } from "../src/engine/core/summon";
import { Icon } from "./BattleIcon";

export function ElementChoice({ elements, choose, cancel, form }: {
  form?: boolean;
  elements: Element[]; choose: (element: Element) => void; cancel: () => void;
}) {
  return <section className="decision shield-choice" role="dialog" aria-label="Summon">
    <h2>{form ? "Choose creature form" : "Choose an element"}</h2>
    <button aria-label="Cancel" onClick={cancel}><Icon name="cancel" /></button>
    <div className="actions elements">
      {elements.map(e => <button key={e} onClick={() => choose(e)}>{elementNames[e]}</button>)}
    </div>
  </section>;
}

export function FormConfirmation({ offer, confirm, cancel }: {
  offer?: NonNullable<ReturnType<typeof previewForm>>; confirm: () => void; cancel: () => void;
}) {
  return <section className="decision shield-choice" role="dialog" aria-label="Creature form">
    <h2>{offer ? "Creature form" : "Leave creature form?"}</h2>
    <p>{offer
      ? `Cannot pay ${offer.cost} HP. The Summoner becomes the ${elementNames[offer.element]} creature with its ${offer.user.hp} HP.`
      : "The Summoner will be downed."}</p>
    <div className="actions">
      <button className={offer ? "primary" : "caution"} onClick={confirm}>Confirm</button>
      <button onClick={cancel}>Cancel</button>
    </div>
  </section>;
}

export function SummonPreview({ preview, element }: {
  preview: ReturnType<typeof previewSummon>; element: Element;
}) {
  return <div className="attack-preview" aria-live="polite">
    <b>Summon {element === "ice" || element === "earth" ? "an" : "a"} {elementNames[element]} creature</b>
    {preview ? <>
      <div>Cost {preview.cost} HP · {preview.user.name} {preview.user.hp} → {preview.hpAfter} HP</div>
      <div>{preview.creature.name} · {preview.creature.hp} HP</div>
    </> : <div>Choose a marked square.</div>}
  </div>;
}

export function leashWarnings(state: BattleState, mover: BattleUnit, tile: Tile) {
  return outOfReach(state, mover.id, tile).map(body =>
    body.name + " will be out of reach and vanish at the end of this turn.");
}

export function MoveWarning({ warnings, confirm, cancel }: {
  warnings: string[]; confirm: () => void; cancel: () => void;
}) {
  return <section className="decision" role="dialog" aria-label="Move out of reach">
    {warnings.map(line => <p key={line}>{line}</p>)}
    <div className="actions">
      <button className="caution" onClick={confirm}>Move</button>
      <button onClick={cancel}>Cancel</button>
    </div>
  </section>;
}
