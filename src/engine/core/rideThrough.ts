import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, CastEvent, Tile } from "./battleState";
import { afterImpacts, spendAction, struckUnit } from "./combat";
import { faceToward } from "./facing";
import { breakIllusions, chillOnEntry, moveLeft } from "./ice";
import { distance, extras, hitResult, type Impact } from "./impact";
import { splitHits } from "./lifelink";
import { GRID } from "./placeUnits";
import { heldByOpponent, neighbors } from "./reachability";
import { isInBattle, onBoard } from "./resolution";
import { rubbleAt } from "./rubble";
import { clearOnFall } from "./status";

// A direction is identified by the chosen free stop. Occupied tiles can be
// crossed, but can never be stops, even if the rider would defeat the occupant.
function routes(state: BattleState, rider: BattleUnit, skill: Skill) {
  const options: Tile[][] = [];
  // Even the shortest ride needs two squares: one enemy and one free stop.
  if (!isInBattle(rider) || rider.dazzled) return options;
  if (rider.hasMoved && heldByOpponent(state, rider, rider)) return options;
  const spent = (rider.rideRoute?.length ?? 1) - 1;
  for (const first of neighbors(rider)) {
    const dx = first.column - rider.column, dy = first.row - rider.row;
    const route = [{ column: rider.column, row: rider.row }];
    let stacks = rider.chill ?? 0;
    let passed = false;
    for (let n = 1; n + spent <= moveLeft(rider, stacks) && (rider.mounted || n <= skill.range); n++) {
      const column = rider.column + n * dx, row = rider.row + n * dy;
      if (column < 0 || row < 0 || column >= GRID.columns || row >= GRID.rows) break;
      const tile = { column, row };
      const other = state.units.find(u => onBoard(u) && !distance(tile, u));
      if (other?.downed || rubbleAt(state, tile)) break;
      route.push(tile);
      if (other && other.faction !== rider.faction) passed = true;
      if (!other && passed) options.push(route.slice());
      if (heldByOpponent(state, rider, tile)) break;
      stacks = chillOnEntry(state, rider, tile, stacks);
    }
  }
  return options;
}

export function rideStops(state: BattleState, rider: BattleUnit, skill: Skill) {
  return routes(state, rider, skill).map(route => route.at(-1)!);
}

export function rideImpact(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile) {
  const route = routes(state, user, skill).find(path => !distance(path.at(-1)!, aim));
  if (!route || skill.effect.type !== "damage" || !("fraction" in skill.effect)) return null;
  const hits: Impact[] = [];
  const origin = route[0];
  let stop = origin;
  let rider = { ...user, hasMoved: true, facing: faceToward(user, aim) };
  let current = state;
  // Resolve each answer before entering the next tile. A later hit can see
  // chill from an earlier shield or illusion, and a fall ends the ride here.
  for (const tile of route.slice(1)) {
    const other = current.units.find(u => onBoard(u) && u.id !== user.id && !distance(tile, u));
    if (!other) stop = tile;
    if (other && other.faction !== rider.faction) {
      const hit = hitResult(rider, other, false, other, skill.effect.fraction - 1);
      splitHits(current, rider, [hit]);
      hits.push(hit);
      const units = current.units.map(u => u.id === rider.id ? rider :
        u === other ? struckUnit(current, hit, rider.id) : u);
      current = afterImpacts({ ...current, units }, rider.id, [hit]);
      rider = current.units.find(u => u.id === rider.id)!;
      if (!rider.hp) break;
    }
    rider = { ...rider, ...tile, chill: chillOnEntry(current, rider, tile, rider.chill ?? 0) || undefined };
  }

  const targets = hits.map(h => h.hit);
  const travelled = rider.hp ? route : route.slice(0, route.indexOf(stop) + 1);
  const ride = { route: travelled, stop, targets, target: targets[0], push: null };
  return { ride, hits, current, rider };
}

export function previewRideThrough(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile) {
  const impact = rideImpact(state, user, skill, aim);
  if (!impact) return null;
  const { current, rider, ride, hits } = impact;
  const { stop, targets } = ride;
  const tiles = targets.map(({ column, row }) => ({ column, row }));
  const event: CastEvent = {
    type: "cast", casterId: user.id, turn: state.turn, skill: skill.name, followUps: 0,
    origin: ride.route[0], centre: stop, tiles,
    hits: hits.map(hit => {
      const next = current.units.find(u => u.id === hit.hit.id)!;
      return { ...extras(hit), targetId: next.id, damage: hit.damage, targetHpAfter: hit.targetHpAfter,
        defeated: next.defeated, ...(hit.hit.downCount !== next.downCount && { downCount: next.downCount }) };
    }),
  };
  const units = current.units.map(u => {
    if (u.id === user.id) return { ...rider, ...stop };
    if (user.mounted && u.companion?.coveredBy === user.id) return { ...u, ...stop };
    return u;
  });
  const landed = { ...current, units, log: [...state.log, event] };
  const ready = clearOnFall(breakIllusions(landed, tiles));
  const result = spendAction(ready, user.id, aim, skill);
  event.followUps = result.log.length - state.log.length - 1;
  return { user, skill, hits, event, ride, friendly: false, result };
}
