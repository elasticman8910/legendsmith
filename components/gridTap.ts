import { selectUnit, waitUnitById, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { distance } from "../src/engine/core/combat";
import { faceToward, type Facing } from "../src/engine/core/facing";
import { canChooseRune, type Rune } from "../src/engine/core/runes";
import { hasActionAfterMove, reachableTiles } from "../src/engine/core/movement";
import { type GuardChoice, chooseRune, hasWaitChoice, raiseShield } from "../src/engine/core/shield";

export const DOUBLE_TAP_MS = 350;
export type GridTap = { column: number; row: number; time: number };

export function isDoubleTap(previous: GridTap | null, current: GridTap, windowMs: number) {
  if (!previous || previous.column !== current.column || previous.row !== current.row) return false;
  const elapsed = current.time - previous.time;
  return elapsed >= 0 && elapsed < windowMs;
}

export function allyDoubleTap(state: BattleState, unit: BattleUnit) {
  if (hasWaitChoice(unit)) {
    // The first tap can have deselected an already selected Guard.
    const next = state.selectedUnitId === unit.id ? state : selectUnit(state, unit.id);
    if (next.selectedUnitId !== unit.id) return null;
    return { state: next, focus: { kind: "wait" as const, id: unit.id } };
  }
  const waited = waitUnitById(state, unit.id);
  return waited === state ? null : { state: waited, focus: null };
}

// The board shows move tiles for a selection without a targeting focus.
// Only return to that view on the transition that spends the action.
export function moveAfterAction(before: BattleState | null, next: BattleState | null) {
  if (!before?.selectedUnitId || !next || next.phase !== "ally" || next.outcome) return null;
  const id = before.selectedUnitId;
  const actor = next.units.find(u => u.id === id);
  if (!actor?.hasAttacked || actor.hasMoved || before.units.find(u => u.id === id)?.hasAttacked ||
      !reachableTiles(next, id).length) return null;
  const state = next.selectedUnitId === id ? next : selectUnit(next, id);
  return state.selectedUnitId === id ? { state, actor } : null;
}

export function autoRuneChoice(before: BattleState | null, next: BattleState | null) {
  if (!next?.selectedUnitId || next.outcome || next.phase !== "ally") return null;
  const unit = next.units.find(u => u.id === next.selectedUnitId);
  if (!unit || !canChooseRune(unit)) return null;
  const old = before?.units.find(u => u.id === unit.id);
  const moved = unit.hasMoved && !old?.hasMoved;
  const acted = unit.hasAttacked && !old?.hasAttacked;
  if (!moved && !acted) return null;
  if (!unit.hasMoved && reachableTiles(next, unit.id).length) return null;
  if (!unit.hasAttacked && hasActionAfterMove(next, unit)) return null;
  return { kind: "wait" as const, id: unit.id };
}

export function shieldTap(state: BattleState, unit: BattleUnit, chosen: Facing,
  previous: GridTap | null, tap: GridTap, hold: GuardChoice = false, rune?: Rune) {
  if (distance(unit, tap) > 1) return null;
  const facing = faceToward(unit, tap, chosen);
  if (isDoubleTap(previous, tap, DOUBLE_TAP_MS)) {
    return { state: raiseShield(chooseRune(state, rune), facing, unit.id, hold), focus: null, previousTap: null };
  }
  return { state, focus: { kind: "shield" as const, id: unit.id, facing, ...(rune && { rune }), ...(hold && { hold }) }, previousTap: tap };
}
