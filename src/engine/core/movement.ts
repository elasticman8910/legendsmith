import { canUndoChannel, endChannel } from "./channel";
import { itemOptions, skillOptions } from "./skills";
import { attackTargets } from "./combat";
import { canUndoMove, isInBattle, onBoard, waitUnitById } from "./battleState";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { reachableTiles, routesTo } from "./reachability";
import { canRaiseShield, undoShield } from "./shield";
import { faceToward } from "./facing";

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

  const facing = arrivalFacing(state, unit, { column, row });
  const moved = replaceUnit(state, {
    ...unit, column, row, hasMoved: true, facing, facingBeforeMove: unit.facing,
    movedFrom: { column: unit.column, row: unit.row },
  });
  if (unit.faction !== "ally") return moved;

  const next = { ...moved, selectedUnitId: unit.id, undoableUnitId: null };
  if (unit.hasAttacked || unit.channel) return waitUnitById(next, unit.id, true);
  if (!canRaiseShield(unit) && !attackTargets(next, unit.id).length && !unit.skills.some(skill =>
    (skill.area && !unit.silencePhases && !Object.hasOwn(unit.cooldowns, skill.id)) ||
    skillOptions(next, unit.id, skill.id).some(({ hit }) => skill.effect.type !== "damage" || hit.faction !== unit.faction)
  ) && !next.bag.some(stack => itemOptions(next, unit.id, stack.id).length)) return waitUnitById(next, unit.id, true);
  return next;
}

function arrivalFacing(state: BattleState, unit: BattleUnit, destination: Tile) {
  const preferred = faceToward(unit, destination);
  const routes = routesTo(state, unit, unit, destination);
  const shortest = Math.min(...routes.map(path => path.length));
  const choices = routes.filter(path => path.length === shortest);
  const directions = choices.map(path => faceToward(path.at(-2)!, destination));
  const vertical = (d: BattleUnit["facing"]) => d === "up" || d === "down";
  return directions.includes(preferred) ? preferred :
    directions.find(d => vertical(d) === vertical(preferred)) ?? directions[0];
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
  const lowered = undoShield(unit);
  const restored = replaceUnit(state, {
    ...lowered, ...unit.movedFrom, hasMoved: false, hasActed: false, movedFrom: null,
    facing: unit.facingBeforeMove ?? lowered.facing, facingBeforeMove: undefined, autoWaited: undefined,
  });
  return { ...restored, selectedUnitId: unit.id, undoableUnitId: null };
}

export function arrivalRoutes(state: BattleState) {
  const unit = undoableUnit(state);
  if (!unit?.movedFrom || unit.hasAttacked || (unit.hasActed && !unit.autoWaited)) return null;
  const paths = routesTo(state, unit, unit.movedFrom, unit);
  const route = paths.find(path => faceToward(path.at(-2)!, unit) === unit.facing);
  if (!route) return null;
  const alternatives = paths.filter(path => path !== route).map(path => path.at(-2)!)
    .filter(tile => !state.units.some(u => onBoard(u) && u.column === tile.column && u.row === tile.row));
  return { unit, route, alternatives };
}

export function changeArrival(state: BattleState, tile: Tile): BattleState {
  const arrival = arrivalRoutes(state);
  if (!arrival?.alternatives.some(t => t.column === tile.column && t.row === tile.row)) return state;
  const { unit } = arrival;
  return replaceUnit(state, { ...unit, facing: faceToward(tile, unit) });
}
