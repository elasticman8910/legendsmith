import { revealHidden, undoReveal } from "./beasts";
import { syncHorses, canMount } from "./riding";
import { rubbleAt } from "./rubble";
import { rubbleTargets } from "./rubbleAttack";
import { chillCrossings, chillStepActive, iceOnRoute, moveLeft, undoCrossings } from "./ice";
import { inventory } from "./carriedItems";
import { canUndoChannel, endChannel } from "./channel";
import { dispelTargets, itemOptions, skillOptions, skillStatus } from "./skills";
import { attackTargets, distance } from "./combat";
import { canUndoMove, onBoard, isInBattle, waitUnitById } from "./battleState";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { pathTargets } from "./spellstrike";
import { heldByOpponent, reachableTiles, routeMap, movementOptions, shortestRoute, stepAccess } from "./reachability";
import { hasWaitChoice, undoShield } from "./shield";
import { faceToward, facingAfterMove, type Facing } from "./facing";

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
  if (state.outcome || unit.faction !== state.phase || !isInBattle(unit) || unit.hasMoved || unit.hasActed) return state;
  const end = { column, row };
  const route = shortestRoute(state, unit, end);
  if (route.length < 2) return state;
  const facing = facingAfterMove(unit, end, state.units) ?? faceToward(route.at(-2)!, end);
  return applyMove(state, unit, route, facing);
}

// The scored chooser asks for every endpoint. Reuse both shortest-path searches.
export function* possibleMoves(state: BattleState, unit: BattleUnit) {
  const stops = movementOptions(state, unit.id);
  if (!stops.length) return;
  const routes = [routeMap(state, unit, false), routeMap(state, unit, true)];
  for (const end of stops) {
    const vertical = Math.abs(end.row - unit.row) >= Math.abs(end.column - unit.column);
    const path = routes[Number(vertical)](end);
    const facing = facingAfterMove(unit, end, state.units) ?? faceToward(path.at(-2)!, end);
    yield applyMove(state, unit, path, facing);
  }
}

function applyMove(state: BattleState, unit: BattleUnit, route: Tile[], facing: Facing) {
  const { column, row } = route.at(-1)!;
  const walker = {
    ...unit, ...(unit.canRide && { rideRoute: route.map(({ column, row }) => ({ column, row })) }),
    ...iceOnRoute(state, unit, route), column, row, hasMoved: true, facing, facingBeforeMove: unit.facing,
    movedFrom: { column: unit.column, row: unit.row },
  };
  const moved = revealHidden(syncHorses(chillCrossings(replaceUnit(state, walker), unit, route)), unit.id, route);
  if (unit.faction !== "ally") return moved;

  const next = { ...moved, selectedUnitId: unit.id, undoableUnitId: null };
  if ((unit.hasAttacked && !hasWaitChoice(unit)) || unit.channel) return waitUnitById(next, unit.id);
  if (!hasWaitChoice(unit) && !hasActionAfterMove(next, walker, unit)) return waitUnitById(next, unit.id);
  return next;
}

export function hasActionAfterMove(next: BattleState, walker: BattleUnit, unit = walker) {
  return walker.mounted || canMount(next, walker) || (unit.form && !unit.silencePhases) || attackTargets(next, unit.id).length > 0 ||
    rubbleTargets(next, walker).length > 0 || unit.skills.some(skill =>
    (skill.effect.type === "summon" && skillStatus(next, walker, skill) === "Ready") ||
    (skill.effect.type === "dispel" && dispelTargets(next, walker, skill).length) ||
    (!unit.recklessAgain && skill.area && (!skill.summoner_cost || skillStatus(next, walker, skill) === "Ready") && unit.iceMove === undefined && !unit.silencePhases && !Object.hasOwn(unit.cooldowns, skill.id) &&
      (skill.area.shape !== "path" || pathTargets(next, unit, skill).length)) ||
    skillOptions(next, unit.id, skill.id).some(({ hit }) => skill.effect.type !== "damage" || hit.faction !== unit.faction)
  ) || inventory(next, unit).some(stack => itemOptions(next, unit.id, stack.id).length);
}

export function undoableUnit(state: BattleState) {
  if (state.outcome || state.phase !== "ally") return null;
  const id = state.selectedUnitId ?? state.undoableUnitId;
  const unit = id ? state.units.find(unit => unit.id === id) :
    state.units.filter(u => canUndoChannel(state, u)).sort((a,b) => b.channel!.order - a.channel!.order)[0];
  if (id && !state.selectedUnitId && state.beforeWaitTick) {
    return state.beforeWaitTick.units.find(u => u.id === id) ?? null;
  }
  if (!unit || !isInBattle(unit) || unit.faction !== "ally") return null;
  if (canUndoChannel(state, unit)) return unit;
  // A partner can occupy a moved body's old square during a shared turn.
  if (unit.movedFrom && (rubbleAt(state, unit.movedFrom) ||
      state.units.some(u => u.id !== unit.id && onBoard(u) && sameTile(u, unit.movedFrom!) && !(unit.canRide && u.companion?.kind === "horse")))) return null;
  if (state.selectedUnitId !== null) return canUndoMove(unit) ? unit : null;
  return unit.hasActed ? unit : null;
}

export function undoMove(state: BattleState): BattleState {
  const unit = undoableUnit(state);
  if (!unit) return state;
  if (!state.selectedUnitId && state.beforeWaitTick) {
    state = { ...state, ...state.beforeWaitTick, beforeWaitTick: undefined };
  }
  // A wait or move made after casting comes back first. A move before casting stays pending.
  if (canUndoChannel(state, unit) && state.undoableUnitId !== unit.id) {
    return endChannel(state, unit.id, "undone");
  }
  state = undoCrossings(undoReveal(state, unit), unit);
  const lowered = undoShield(unit);
  // Undoing Wait after a drop-off cannot refund the ride that placed the horse.
  if ((unit.stanceAfterAction || unit.castFortify || (unit.rune && unit.hasAttacked) || unit.rideRoute) && !unit.movedFrom) {
    const restored = replaceUnit(state, { ...lowered, hasActed: false });
    return { ...restored, selectedUnitId: unit.id, undoableUnitId: null };
  }
  const restored = replaceUnit(state, {
    ...lowered, ...unit.movedFrom, ...(unit.canRide && { rideRoute: undefined }),
    ...(unit.movedFrom && unit.beforeIceMove && { ...unit.beforeIceMove, beforeIceMove: undefined }),
    hasMoved: false, hasActed: false, movedFrom: null,
    facing: unit.facingBeforeMove ?? lowered.facing, facingBeforeMove: undefined,
  });
  return syncHorses({ ...restored, selectedUnitId: unit.id, undoableUnitId: null });
}

export function sameTile(a: Tile, b: Tile) {
  return a.column === b.column && a.row === b.row;
}

// The first tile is the origin. Only Chill Step spends another step when backtracking.
export function extendRoute(state: BattleState, unit: BattleUnit, route: Tile[], tile: Tile) {
  const last = route.at(-1);
  if (!last) return route;
  if (sameTile(last, tile)) return route;
  const earlier = route.findIndex(step => sameTile(step, tile));
  if (earlier >= 0 && !chillStepActive(unit)) return route.slice(0, earlier + 1);
  if (route.length > 1 && heldByOpponent(state, unit, last)) return route;
  if (route.length > moveLeft(unit, iceOnRoute(state, unit, route).chill) || distance(last, tile) !== 1 ||
      stepAccess(state, unit, tile) === "blocked") return route;
  return [...route, tile];
}

export function dragMove(state: BattleState, route: Tile[], release: Tile): BattleState {
  const unit = state.units.find(u => u.id === state.selectedUnitId);
  if (!unit || state.phase !== "ally" || unit.faction !== "ally" || state.outcome || !isInBattle(unit) ||
      unit.hasMoved || unit.hasActed || route.length < 2 || !sameTile(unit, route[0]) ||
      !sameTile(release, route.at(-1)!) || stepAccess(state, unit, release) !== "stop") return state;

  // Check the whole submitted route, not just the destination's reachability.
  let path = [route[0]];
  for (const tile of route.slice(1)) {
    const next = extendRoute(state, unit, path, tile);
    if (next.length !== path.length + 1) return state;
    path = next;
  }
  return applyMove(state, unit, route, faceToward(route.at(-2)!, release));
}
