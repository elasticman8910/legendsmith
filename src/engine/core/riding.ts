import type { BattleState, BattleUnit, Tile } from "./battleState";
import { isInBattle, onBoard } from "./resolution";
import { moveLeft } from "./ice";
import { waitUnit } from "./battleState";
import { heldByOpponent, reachableTiles } from "./reachability";
import { rubbleAt } from "./rubble";
import type { Skill } from "../../translate/skillRegistry";
import type { Item } from "../../translate/itemRegistry";

export type Companion = { kind: import("./beasts").BeastKind; ownerId: string; coveredBy?: string };

function same(a: Tile, b: Tile) {
  return a.column === b.column && a.row === b.row;
}

function riding(unit: BattleUnit, mounted: boolean): BattleUnit {
  if (!!unit.mounted === mounted) return unit;
  const stats = { ...unit.stats, move: unit.stats.move + (mounted ? 1 : -1) };
  if (unit.weapon?.id === "daggers") stats.range = mounted ? 2 : unit.weapon.range;
  return { ...unit, mounted: mounted || undefined, stats };
}

export function horseStats(owner: BattleUnit["stats"]) {
  const { defense, resistance, speed } = owner;
  return { hp: Math.ceil(owner.hp / 2), defense, resistance, speed, attack: 0, magic: 0, move: 0, range: 0 };
}

export function withHorses(units: BattleUnit[]) {
  const horses: BattleUnit[] = [];
  const team = units.map(rider => {
    if (!rider.canRide) return rider;
    const stats = horseStats({ ...rider.stats, hp: rider.maxHp });
    const hp = stats.hp;
    horses.push({
      id: rider.id + "_horse", name: "Horse", faction: rider.faction, role: rider.role, rosterRef: rider.rosterRef,
      companion: { kind: "horse", ownerId: rider.id, coveredBy: rider.id },
      column: rider.column, row: rider.row, facing: rider.facing, hp, maxHp: hp, exactSpeed: rider.exactSpeed,
      stats,
      skills: [], attackType: "physical", cooldowns: {}, downCount: 3, downed: false, saved: false,
      defeated: false, fled: false, hasActed: true, hasMoved: true, hasAttacked: true, movedFrom: null,
    });
    return riding(rider, true);
  });
  return horses.length ? [...team, ...horses] : units;
}

// The owner stays fixed. The body sheltering the horse can change, even on a move Undo.
export function syncHorses(state: BattleState): BattleState {
  if (!state.units.some(u => u.companion)) return state;
  const units = state.units.map(horse => {
    if (horse.companion?.kind !== "horse" || horse.defeated || horse.downed) return horse;
    const { coveredBy } = horse.companion;
    const old = state.units.find(u => u.id === coveredBy);
    const position = old?.mounted ? old : horse;
    const rider = state.units.find(u => u.canRide && onBoard(u) && u.faction === horse.faction && same(u, position));
    if (same(horse, position) && coveredBy === rider?.id) return horse;
    return { ...horse, column: position.column, row: position.row,
      companion: { ...horse.companion, coveredBy: rider?.id } };
  });
  return { ...state, units };
}

export function onFoot(unit: BattleUnit) {
  return riding(unit, false);
}

export function afterAction(unit: BattleUnit, action?: Skill | Item) {
  if (!unit.mounted || !action || !("cooldown" in action)) return unit;
  if (action.push || action.area?.shape === "charge" || action.area?.shape === "ride_through") return unit;
  return onFoot(unit);
}

function canRide(state: BattleState, unit: BattleUnit) {
  return !!unit.canRide && !unit.mounted && !state.units.some(u => u.companion?.ownerId === unit.id && u.defeated);
}

export function canBoard(state: BattleState, unit: BattleUnit, horse: BattleUnit) {
  return horse.companion?.kind === "horse" && canRide(state, unit) &&
    isInBattle(horse) && horse.faction === unit.faction;
}

export function horsemanship(unit: BattleUnit) {
  return unit.skills.some(skill => skill.effect.type === "horsemanship");
}

function ready(state: BattleState, unit: BattleUnit, freeMount = false) {
  return !state.outcome && unit.id === state.selectedUnitId && unit.faction === state.phase &&
    isInBattle(unit) && !unit.hasActed && (!unit.hasAttacked || freeMount) && unit.chill !== 3 && !unit.channel;
}

export function dropSquares(state: BattleState, unit: BattleUnit): Tile[] {
  if (!unit.mounted || !ready(state, unit)) return [];
  const route = unit.rideRoute ?? [{ column: unit.column, row: unit.row }];
  const limit = moveLeft(onFoot(unit));
  return route.filter((tile, i) => route.length - 1 - i <= limit && !rubbleAt(state, tile) &&
    !state.units.some(u => u.id !== unit.id && onBoard(u) && same(u, tile)));
}

export function dismount(state: BattleState, tile?: Tile) {
  const rider = state.units.find(u => u.id === state.selectedUnitId);
  if (!rider || (rider.hasMoved && !tile)) return state;
  const drop = dropSquares(state, rider).find(t => same(t, tile ?? rider));
  if (!drop) return state;
  const units = state.units.map(u => {
    if (u === rider) return { ...onFoot(u), movedFrom: null, facingBeforeMove: undefined };
    if (u.companion?.coveredBy !== rider.id) return u;
    return { ...u, column: drop.column, row: drop.row };
  });
  return syncHorses({ ...state, units, undoableUnitId: null });
}

export function canMount(state: BattleState, rider: BattleUnit) {
  return canRide(state, rider) && ready(state, rider, horsemanship(rider)) &&
    state.units.some(u => u.companion?.coveredBy === rider.id && !u.downed && !u.defeated);
}

export function mount(state: BattleState) {
  const rider = state.units.find(u => u.id === state.selectedUnitId);
  if (!rider || !canMount(state, rider)) return state;
  const free = horsemanship(rider);
  // Remounting must never refund the earlier legs of this turn's route.
  const mountedSpent = (rider.mountedSpent ?? 0) + (rider.rideRoute?.length ?? 1) - 1;
  const stopped = free && mountedSpent > 0 && heldByOpponent(state, rider, rider);
  const units = state.units.map(u => u !== rider ? u : { ...riding(u, true), mountedSpent,
    hasAttacked: !free || u.hasAttacked, hasMoved: stopped, movedFrom: null, rideRoute: undefined });
  const next = { ...state, units, undoableUnitId: null };
  if (free && !rider.hasAttacked) return next;
  return reachableTiles(next, rider.id).length ? next : waitUnit(next);
}
