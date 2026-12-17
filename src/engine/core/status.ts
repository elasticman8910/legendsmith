import type { BattleState } from "./battleState";
import { endChannel } from "./channel";

export type StatusEvent =
  | { type: "silenced"; turn: number; unitId: string; sourceId: string; broken?: string }
  | { type: "silence_ended"; turn: number; unitId: string };

export function silence(state: BattleState, sourceId: string, unitId: string): BattleState {
  const target = state.units.find(u => u.id === unitId)!;
  if (target.downed || target.defeated || target.silencedUntil) return state;
  const broken = target.skills.find(s => s.id === target.channel?.skillId)?.name;
  if (target.channel) state = endChannel(state, unitId, "interrupted");
  // An interception on the archer's own side must also last through its next phase.
  const silencedUntil = state.turn + (state.phase === "ally" && target.faction === "enemy" ? 0 : 1);
  return { ...state, units: state.units.map(u => u.id === unitId ? { ...u, silencedUntil } : u),
    log: [...state.log, { type: "silenced", turn: state.turn, unitId, sourceId, ...(broken && { broken }) }] };
}

function clearSilence(state: BattleState, unitId: string): BattleState {
  const units = state.units.map(unit => {
    if (unit.id !== unitId) return unit;
    const { silencedUntil, ...rest } = unit;
    return rest;
  });
  return { ...state, units, log: [...state.log, { type: "silence_ended", unitId, turn: state.turn }] };
}

export function expireSilences(state: BattleState) {
  for (const unit of state.units) {
    if (unit.silencedUntil && unit.faction === state.phase && unit.silencedUntil <= state.turn) {
      state = clearSilence(state, unit.id);
    }
  }
  return state;
}

export function clearOnFall(state: BattleState) {
  for (const unit of state.units) {
    if (!unit.downed && !unit.defeated) continue;
    if (unit.channel) state = endChannel(state, unit.id, "caster_down");
    if (unit.silencedUntil) state = clearSilence(state, unit.id);
  }
  return state;
}
