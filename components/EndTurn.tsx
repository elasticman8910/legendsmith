import { useEffect, useRef } from "react";
import { isInBattle, type BattleState } from "../src/engine/core/battleState";
import { inventory } from "../src/engine/core/carriedItems";
import { attackOptions, canStrikeIllusion } from "../src/engine/core/combat";
import { canUseAction } from "../src/engine/core/ice";
import { reachableTiles } from "../src/engine/core/movement";
import { canMount, dropSquares } from "../src/engine/core/riding";
import { rubbleTargets } from "../src/engine/core/rubbleAttack";
import { hasWaitChoice } from "../src/engine/core/shield";
import { itemOptions, skillStatus } from "../src/engine/core/skills";
import { keepFocus } from "./BattleBack";

// Count bodies, including a companion with its own turn. Merely being able
// to Wait isn't a reason to warn. Check each as if it were selected.
export function unfinishedCount(state: BattleState) {
  if (state.phase !== "ally" || state.outcome) return 0;
  return state.units.filter(unit => {
    if (unit.faction !== "ally" || unit.companion?.mountOnly || !isInBattle(unit) || unit.hasActed) return false;
    const selected = { ...state, selectedUnitId: unit.id };
    return reachableTiles(selected, unit.id).length || hasWaitChoice(unit) ||
      canMount(selected, unit) || dropSquares(selected, unit).length ||
      (unit.form && canUseAction(unit) && !unit.hasAttacked && !unit.channel && !unit.silencePhases) ||
      attackOptions(selected, unit.id).length || rubbleTargets(selected, unit).length ||
      state.units.some(u => u.illusion && canStrikeIllusion(selected, unit, u.illusion)) ||
      unit.skills.some(skill => !skill.end_turn && skillStatus(selected, unit, skill) === "Ready") ||
      inventory(selected, unit).some(item => itemOptions(selected, unit.id, item.id).length);
  }).length;
}

export function EndTurnQuestion({ count, stay, end }: {
  count: number; stay: () => void; end: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="battle-menu" aria-labelledby="end-title" aria-describedby="end-count"
    onKeyDown={keepFocus} onCancel={stay} onClick={event => {
      event.stopPropagation();
      if (event.target === event.currentTarget) stay();
    }}>
    <section>
      <h2 id="end-title">Are you sure?</h2>
      <p id="end-count">{count} {count === 1 ? "unit still has" : "units still have"} actions remaining.</p>
      <div className="actions">
        <button className="primary" autoFocus onClick={stay}>Keep playing</button>
        <button onClick={end}>End turn</button>
      </div>
    </section>
  </dialog>;
}
