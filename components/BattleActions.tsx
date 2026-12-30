import { canUseAction, frozenSpin } from "../src/engine/core/ice";
import { releasesOnFinish } from "../src/engine/core/channel";
import { inventory } from "../src/engine/core/carriedItems";
import { canRaiseShield, hasWaitChoice, hasStance, shieldSkill } from "../src/engine/core/shield";
import { waitUnit, type BattleUnit, type BattleState } from "../src/engine/core/battleState";
import { reachableTiles, undoableUnit, undoMove } from "../src/engine/core/movement";
import { itemOptions, skillOptions, skillStatus } from "../src/engine/core/skills";
import type { UnitFocus } from "../src/engine/scene/battle";
import { Icon } from "./BattleIcon";

export function remainingActions(state: BattleState, unit: BattleUnit, canAttack: boolean) {
  if (frozenSpin(unit)) return "Whirlwind in place only";
  if (unit.chill === 3) return "Turn passes at End turn";
  if (unit.recklessAgain) return unit.hasMoved ? "Reckless Strike or Wait" : "Move + Reckless Strike or Wait";
  if (unit.iceMove !== undefined && !unit.hasAttacked) {
    return reachableTiles(state, unit.id).length ? "Move + ordinary attack" : canAttack ? "Ordinary attack only" : "Can wait";
  }
  if (releasesOnFinish(state, unit)) {
    const spell = unit.skills.find(skill => skill.id === unit.channel!.skillId)!;
    return "Ending this unit's turn casts " + spell.name + " now";
  }
  if (!canAttack && inventory(state, unit).some(i => itemOptions(state, unit.id, i.id).length)) {
    return unit.hasMoved || !reachableTiles(state, unit.id).length ? "Can use item" : "Move + act";
  }
  const canMove = !unit.hasMoved && reachableTiles(state, unit.id).length > 0;
  if (!canAttack && hasStance(unit) && (unit.hasAttacked || !canMove)) {
    const stance = canRaiseShield(unit) ? "raise shield" : shieldSkill(unit, true) ? "hold the line" : "confront";
    return canMove ? "Can move or " + stance : "Can " + stance;
  }
  if (unit.hasMoved) {
    if (!canAttack && hasWaitChoice(unit)) return "Can choose rune";
    if (unit.castFortify) return "Can wait";
    return canAttack ? "Can act" : "Can use skill";
  }
  if (!canMove) {
    if (canAttack) return "Can attack";
    const available = unit.skills.some(s => s.summoner_cost || s.effect.type === "dispel" || s.effect.type === "summon"
      ? skillStatus(state, unit, s) === "Ready" : skillOptions(state, unit.id, s.id).length);
    return available ? "Can use skill" : "Can wait";
  }
  return unit.hasAttacked ? "Can move" : "Move + act";
}

export function BattleActions({ state, selected, sheet, canAttack, setFocus, apply, requestEnd }: {
  state: BattleState;
  selected?: BattleUnit;
  sheet: boolean;
  requestEnd?: () => void;
  canAttack: boolean;
  setFocus: (next: UnitFocus) => void;
  apply: (next: BattleState) => void;
}) {
  const locked = !selected || !canUseAction(selected);
  const hasSkills = selected?.skills.some(s => !s.end_turn) || selected?.unavailableSkills?.length;
  const waitChoice = selected && hasWaitChoice(selected);
  return (
    <div className="actions battle-actions" inert={sheet}>
      <button className={!sheet && canAttack ? "primary" : ""} disabled={!canAttack || selected?.recklessAgain || selected?.blinded || selected?.chill === 3} onClick={() => setFocus({ kind: "attack", id: null })}>
        <Icon name="attack" />{selected?.blinded ? "Blinded" : "Attack"}
      </button>
      <button disabled={!selected || (locked && !frozenSpin(selected)) || !hasSkills || !!selected.silencePhases || !!selected.channel} onClick={() => setFocus({ kind: "skills", id: null })}>
        <Icon name="skills" />Skills
      </button>
      <button disabled={locked || selected.recklessAgain || !!selected.channel || !inventory(state, selected).length} onClick={() => setFocus({ kind: "items", id: null })}>
        <Icon name="items" />Items
      </button>
      <button disabled={!selected || selected.chill === 3} aria-haspopup={waitChoice ? "dialog" : undefined} onClick={() => waitChoice
        ? setFocus({ kind: "wait", id: selected.id }) : apply(waitUnit(state))}>
        <Icon name="wait" />Wait
      </button>
      <button disabled={!undoableUnit(state)} onClick={() => apply(undoMove(state))}>
        <Icon name="undo" />Undo
      </button>
      <button disabled={state.phase !== "ally"} onClick={requestEnd}>
        <Icon name="flag" />End turn
      </button>
    </div>
  );
}
