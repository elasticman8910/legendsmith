import { canUndoChannel, endChannel } from "./channel";
import { itemOptions, skillOptions } from "./skills";
import { attackTargets } from "./combat";
import { canUndoMove, isInBattle, waitUnit } from "./battleState";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { reachableTiles } from "./reachability";

export { reachableTiles, movementOptions } from "./reachability";

function replaceUnit(state: BattleState, updated: BattleUnit): BattleState {
  return { ...state, units: state.units.map(unit => unit.id === updated.id ? updated : unit) };
}

export function moveUnit(state: BattleState, column: number, row: number): BattleState {
  if (state.phase !== "ally" || !state.selectedUnitId) return state;
  return moveUnitById(state, state.selectedUnitId, { column, row });
}

export function moveUnitById(state: BattleState, unitId: string, { column, row }: Tile): BattleState {
  const unit = state.units.find(unit => unit.id === unitId);
  if (!unit) return state;
  const reachable = reachableTiles(state, unit.id);
  if (!reachable.some(tile => tile.column === column && tile.row === row)) return state;

  const moved = replaceUnit(state, {
    ...unit, column, row, hasMoved: true,
    movedFrom: { column: unit.column, row: unit.row },
  });
  if (unit.faction !== "ally") return moved;

  const next = { ...moved, selectedUnitId: unit.id, undoableUnitId: null };
  if (unit.hasAttacked || unit.channel) return waitUnit(next);
  if (!attackTargets(next, unit.id).length && !unit.skills.some(skill =>
    (skill.area && !unit.silencePhases && !Object.hasOwn(unit.cooldowns, skill.id)) ||
    skillOptions(next, unit.id, skill.id).some(({ hit }) => skill.effect.type !== "damage" || hit.faction !== unit.faction)
  ) && !next.bag.some(stack => itemOptions(next, unit.id, stack.id).length)) return waitUnit(next);
  return next;
}

export function undoableUnit(state: BattleState) {
  if (state.outcome || state.phase !== "ally") return null;
  const id = state.selectedUnitId ?? state.undoableUnitId;
  const unit = id ? state.units.find(unit => unit.id === id) :
    state.units.filter(u => canUndoChannel(state, u)).sort((a,b) => b.channel!.order - a.channel!.order)[0];
  if (!unit || !isInBattle(unit) || unit.faction !== "ally") return null;
  if (canUndoChannel(state, unit)) return unit;
  if (state.selectedUnitId !== null) return canUndoMove(unit) ? unit : null;
  return unit.hasActed ? unit : null;
}

export function undoMove(state: BattleState): BattleState {
  const unit = undoableUnit(state);
  if (!unit) return state;
  // A wait or move made after casting comes back first. A move before casting stays pending.
  if (canUndoChannel(state, unit) && state.undoableUnitId !== unit.id) {
    return endChannel(state, unit.id, "undone");
  }
  const restored = replaceUnit(state, {
    ...unit, ...unit.movedFrom, hasMoved: false, hasActed: false, movedFrom: null,
  });
  return { ...restored, selectedUnitId: unit.id, undoableUnitId: null };
}
