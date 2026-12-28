import { challengedBy } from "./circleEffects";
import { devotion } from "./paladin";
import { endGroup, groupId, ownerOf } from "./creatures";
import { rubbleAt } from "./rubble";
import { canUseAction } from "./ice";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { faceToward, type Facing } from "./facing";
import { adjacentAim, areaCentres, areaTiles, resolveArea } from "./area";
import { canTarget } from "./status";
import { distance, spendAction } from "./combat";
import { GRID } from "./placeUnits";
import { isInBattle, onBoard } from "./resolution";

export type ChannelTarget = { kind: "area"; centre: Tile } | { kind: "unit"; unitId: string };
export type Channel = {
  skillId: string;
  target: ChannelTarget;
  remaining: number;
  opponentTurns?: true;
  direction?: Facing;
  offset?: Tile;
  started: number;
  order: number;
  priorMove: Tile | null;
  priorFacing: BattleUnit["facing"];
};
type Reason = "resolved" | "fizzled" | "caster_down" | "interrupted" | "undone";
type Source = { casterId: string; skill: string; turn: number };
export type ChannelEvent = Source & (
  | { type: "channel_began"; target: ChannelTarget; tiles: Tile[]; turns: number }
  | { type: "channel_lost" | "interrupted" | "fizzled" }
);

export function channelCentre(state: BattleState, target: ChannelTarget): Tile {
  // Fallen units retain their last position even after leaving the board.
  if (target.kind === "area") return target.centre;
  const { column, row } = state.units.find(u => u.id === target.unitId)!;
  return { column, row };
}

function currentAim(state: BattleState, caster: BattleUnit, channel: Channel) {
  if (!channel.offset) return channelCentre(state, channel.target);
  return { column: caster.column + channel.offset.column, row: caster.row + channel.offset.row };
}

export function channelMarks(state: BattleState) {
  return state.units.flatMap(caster => {
    const channel = caster.channel;
    if (!channel) return [];
    const skill = caster.skills.find(s => s.id === channel.skillId)!;
    const centre = currentAim(state, caster, channel);
    const followed = channel.target.kind === "unit" ? channel.target.unitId : null;
    return [{ caster, skill, centre, followed, turns: channel.remaining, tiles: skill.area?.shape === "charged"
      ? areaTiles(centre, skill.area, caster, undefined, state.units, state.rubble)
      : areaTiles(centre, skill.area!, caster, channel.direction) }];
  });
}

export function opponentTurns(state: BattleState, caster: BattleUnit) {
  const opponents = state.units.filter(u => !u.creature && !u.companion && u.faction !== caster.faction && isInBattle(u));
  // Each Haste can quarter a previous exact bonus. Keep those fractions through the comparison.
  const scale = 60 * 4 ** state.units.filter(u => u.haste).length;
  const speedUnits = (unit: BattleUnit) => Math.round(unit.exactSpeed * scale);
  const total = opponents.reduce((sum, unit) => sum + speedUnits(unit), 0);
  const speed = speedUnits(caster) * opponents.length;
  return speed >= 2 * total ? 2 : speed >= 1.5 * total ? 3 : 4;
}

export function beginChannel(state: BattleState, casterId: string, skillId: string, target: ChannelTarget): BattleState {
  const user = state.units.find(u => u.id === casterId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !canUseAction(user) || !skill?.channel || !skill.area || state.outcome || !isInBattle(user) ||
      user.faction !== state.phase || user.hasActed || user.hasAttacked || user.channel ||
      user.silencePhases || Object.hasOwn(user.cooldowns, skillId) ||
      (user.faction === "ally" && state.selectedUnitId !== casterId)) return state;
  const prayer = skill.effect.type === "prayer";
  if (target.kind === "unit" && user.blinded && !prayer) return state;
  const followed = target.kind === "unit" ? target.unitId : undefined;
  if (target.kind === "unit" && !state.units.some(u => u.id === followed && canTarget(user, u))) return state;
  const centre = channelCentre(state, target);
  const { column, row } = centre;
  if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || column >= GRID.columns ||
    row < 0 || row >= GRID.rows || distance(user, centre) > skill.range) return state;

  if (prayer) target = { kind: "unit", unitId: user.id };
  const guardian = state.units.find(u => u.id === challengedBy(user));
  if (guardian && skill.effect.type === "damage" &&
      !areaTiles(centre, skill.area, user, undefined, state.units, state.rubble).some(t => !distance(t, guardian))) return state;
  if (!prayer && adjacentAim(skill.area, user.weapon, user.dazzled) && distance(user, centre) !== 1) return state;
  let offset: Tile | undefined;
  if (skill.area.shape === "charged") {
    if (!areaCentres(user, skill, state).some(t => !distance(t, centre))) return state;
    if (user.weapon?.id === "daggers" && target.kind !== "unit") return state;
    if (user.weapon?.id === "sword") {
      if (target.kind !== "area") return state;
      offset = { column: column - user.column, row: row - user.row };
    }
  }
  const direction = skill.area.shape === "spike" ? faceToward(user, centre) : undefined;
  const counted = "opponent_turns" in skill.channel;
  const turns = "turns" in skill.channel ? skill.channel.turns : skill.channel.fixed ?? opponentTurns(state, user);
  const event: ChannelEvent = { type: "channel_began", casterId, skill: skill.name, turn: state.turn,
    target, tiles: areaTiles(centre, skill.area, user, direction, state.units, state.rubble), turns };
  const channel = { skillId, target, ...(offset && { offset }), ...(direction && { direction }),
    remaining: turns, ...(counted && { opponentTurns: true as const }), started: state.turn,
    order: state.log.length, priorMove: user.movedFrom, priorFacing: user.facing };
  const units = state.units.map(u => u === user ? { ...user, channel } : u);
  return spendAction({ ...state, units, log: [...state.log, event] }, casterId, centre, skill, false);
}

export function canUndoChannel(state: BattleState, unit: BattleUnit) {
  return !state.outcome && state.phase === "ally" && unit.faction === "ally" &&
    unit.channel?.started === state.turn;
}

export function endChannel(state: BattleState, casterId: string, reason: Reason): BattleState {
  const caster = state.units.find(u => u.id === casterId);
  if (!caster?.channel) return state;
  const { channel, ...released } = caster;
  const skill = caster.skills.find(s => s.id === channel.skillId)!;
  const units = state.units.map(u => u === caster ? released : u);
  if (reason === "resolved") return { ...state, units };
  if (reason === "undone") {
    if (!canUndoChannel(state, caster)) return state;
    const cooldowns = { ...released.cooldowns };
    delete cooldowns[skill.id];
    // Another ally may have occupied the original tile while the spell was pending.
    const origin = channel.priorMove;
    const occupied = origin && (rubbleAt(state, origin) || units.some(u => onBoard(u) && distance(u, origin) === 0));
    const ready = { ...released, facing: channel.priorFacing, cooldowns, hasAttacked: false, hasActed: false, movedFrom: occupied ? null : origin };
    const log = state.log.filter(e => !(e.type === "channel_began" && e.casterId === casterId && e.turn === state.turn));
    return { ...state, selectedUnitId: casterId, undoableUnitId: null, log,
      units: units.map(u => u === released ? ready : u) };
  }
  const event: ChannelEvent = { type: reason === "caster_down" ? "channel_lost" : reason,
    casterId, turn: state.turn, skill: skill.name };
  return { ...state, units, log: [...state.log, event] };
}

export function finishWait(state: BattleState, id: string): BattleState {
  const waited = { ...state, beforeWaitTick: undefined };
  const result = finishUnitTurn(waited, id);
  // Undo must restore the marks and even a release triggered by this Wait.
  if (result !== waited && !result.outcome) {
    return { ...result, beforeWaitTick: { units: waited.units, log: waited.log, ...(waited.rubble && { rubble: waited.rubble }) } };
  }
  return result;
}

// The same side's next phase always has a later turn number, whichever side opens.
export function releasesOnFinish(state: BattleState, caster: BattleUnit) {
  return !!caster.channel?.opponentTurns && caster.faction === state.phase && caster.channel.started < state.turn;
}

function countsCompletion(state: BattleState, caster: BattleUnit) {
  return caster.channel?.opponentTurns && (caster.faction !== state.phase || releasesOnFinish(state, caster));
}

export function finishUnusedTurns(state: BattleState): BattleState {
  // End turn implicitly waits every remaining standing unit in board-list order.
  if (state.units.some(u => u.recklessAgain || u.dazzled || u.chill || u.pinned || u.marks || u.skills.some(s => s.effect.type === "devotion")
    || (u.creature && isInBattle(u)) || countsCompletion(state, u))) {
    for (const { id } of state.units) {
      const unit = state.units.find(u => u.id === id)!;
      if (!unit.companion?.mountOnly && unit.faction === state.phase && !unit.hasActed && isInBattle(unit)) state = finishUnitTurn(state, id);
      if (state.outcome) return state;
    }
  }
  return state;
}

export function finishUnitTurn(state: BattleState, id: string): BattleState {
  const unit = state.units.find(u => u.id === id)!;
  if (!isInBattle(unit)) return state;
  if (unit.recklessAgain) {
    state = { ...state, units: state.units.map(u => u.id === id ? { ...u, recklessAgain: undefined } : u) };
  }
  // A shot released by this completion still has the Ranger's targeting restrictions.
  const checkSight = (unit.dazzled || unit.blinded) && releasesOnFinish(state, unit) &&
    unit.skills.some(s => s.id === unit.channel?.skillId && s.area?.shape === "charged");
  if (!checkSight && (unit.dazzled || unit.blinded)) state = endSightEffects(state, id);
  if (unit.chill || unit.pinned || unit.marks) {
    state = { ...state, units: state.units.map(u => u.id === id ? { ...u, chill: u.shieldChill, shieldChill: undefined, pinned: undefined, marks: undefined } : u) };
  }
  // Explicit waits already set hasActed. End turn must also finish each body in order.
  const owner = ownerOf(state, unit)!;
  if (owner !== unit || state.units.some(u => u !== unit && groupId(u) === id && isInBattle(u))) {
    if (!unit.hasActed) {
      state = { ...state, units: state.units.map(u => u.id === id ? { ...u, hasActed: true } : u) };
    }
    if (state.units.some(u => groupId(u) === owner.id && isInBattle(u) && !u.hasActed)) return state;
    state = endGroup(state, owner);
  }
  if (releasesOnFinish(state, owner)) {
    const units = state.units.map(u => u.id === owner.id ? { ...u, hasAttacked: true, hasActed: true } : u);
    state = { ...state, units };
  }
  const finished = advanceChannels(devotion(state, unit), owner.id);
  return checkSight ? endSightEffects(finished, id) : finished;
}

function endSightEffects(state: BattleState, id: string): BattleState {
  return { ...state, units: state.units.map(u => u.id === id
    ? { ...u, dazzled: u.dazzled === 2 ? 1 as const : undefined, blinded: undefined } : u) };
}

// A sacrificed body is already off the board, so it cannot use the standing-unit finish path.
export function finishSacrifice(state: BattleState, body: BattleUnit) {
  state = { ...state, selectedUnitId: null, undoableUnitId: null, beforeWaitTick: undefined };
  const owner = ownerOf(state, body)!;
  if (state.outcome || state.units.some(u => groupId(u) === owner.id && isInBattle(u) && !u.hasActed)) return state;
  return advanceChannels(endGroup(state, owner), owner.id);
}

export function advanceChannels(state: BattleState, completedId?: string): BattleState {
  const due = state.units.filter(u => u.channel && (completedId !== undefined
    ? countsCompletion(state, u)
    : !u.channel.opponentTurns && u.faction === state.phase))
    .sort((a,b) => a.channel!.order - b.channel!.order);
  for (const { id } of due) {
    if (state.outcome) break;
    const user = state.units.find(u => u.id === id)!;
    const channel = user.channel;
    if (!channel) continue; // An earlier spell may have downed this caster.
    if (channel.remaining > 1 && id !== completedId) {
      const next = { ...channel, remaining: channel.remaining - 1 };
      state = { ...state, units: state.units.map(u => u === user ? { ...u, channel: next } : u) };
      continue;
    }
    state = releasePreview(state, user)?.result ?? endChannel(state, id, "fizzled");
  }
  return state;
}

// Remove vulnerability before computing hits, including when the caster is in the area.
export function releasePreview(state: BattleState, user: BattleUnit) {
  const channel = user.channel;
  if (!channel) return null;
  const skill = user.skills.find(s => s.id === channel.skillId)!;
  const centre = currentAim(state, user, channel);
  if (skill.area?.shape === "charged") {
    if (channel.target.kind === "unit" && user.blinded) return null;
    if (!channel.offset && (distance(user, centre) > skill.range || !distance(user, centre))) return null;
    if (user.dazzled && distance(user, centre) !== 1) return null;
    if (user.weapon?.id === "daggers" && !state.units.some(u => channel.target.kind === "unit" &&
        u.id === channel.target.unitId && isInBattle(u))) return null;
  }
  if (channel.target.kind === "unit" && skill.max_range !== undefined && distance(user, centre) > skill.max_range) {
    return null;
  }
  const released = endChannel(state, user.id, "resolved");
  return resolveArea(released, released.units.find(u => u.id === user.id)!, skill, centre, true, undefined, channel.direction,
    channel.target.kind === "unit" ? channel.target.unitId : undefined);
}
