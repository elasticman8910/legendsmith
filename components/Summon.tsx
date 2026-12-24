import type { BattleState, BattleUnit, Tile } from "../src/engine/core/battleState";
import { outOfReach, type Element } from "../src/engine/core/creatures";
import type { previewSummon } from "../src/engine/core/summon";
import { Icon } from "./BattleIcon";

export function ElementChoice({ elements, choose, cancel }: {
  elements: Element[]; choose: (element: Element) => void; cancel: () => void;
}) {
  return <section className="decision shield-choice" role="dialog" aria-label="Summon">
    <h2>Choose an element</h2>
    <button aria-label="Cancel" onClick={cancel}><Icon name="cancel" /></button>
    <div className="actions">
      {elements.map(e => <button key={e} onClick={() => choose(e)}>{e === "fire" ? "Fire" : "Ice"}</button>)}
    </div>
  </section>;
}

export function SummonPreview({ preview, element }: {
  preview: ReturnType<typeof previewSummon>; element: Element;
}) {
  return <div className="attack-preview" aria-live="polite">
    <b>Summon {element === "fire" ? "a Fire" : "an Ice"} creature</b>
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
