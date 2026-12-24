import { selectUnit, waitUnitById, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { distance } from "../src/engine/core/combat";
import { faceToward, type Facing } from "../src/engine/core/facing";
import { type GuardChoice, hasWaitChoice, raiseShield } from "../src/engine/core/shield";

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

export function shieldTap(state: BattleState, unit: BattleUnit, chosen: Facing,
  previous: GridTap | null, tap: GridTap, hold: GuardChoice = false) {
  if (distance(unit, tap) > 1) return null;
  const facing = faceToward(unit, tap, chosen);
  if (isDoubleTap(previous, tap, DOUBLE_TAP_MS)) {
    return { state: raiseShield(state, facing, unit.id, hold), focus: null, previousTap: null };
  }
  return { state, focus: { kind: "shield" as const, id: unit.id, facing, ...(hold && { hold }) }, previousTap: tap };
}
