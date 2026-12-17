import type { BattleState } from "./battleState";
import { endChannel } from "./channel";

export type StatusEvent =
  | { type: "silenced"; turn: number; unitId: string; sourceId: string; broken?: string }
  | { type: "silence_ended"; turn: number; unitId: string };

export function silence(state: BattleState, sourceId: string, unitId: string): BattleState {
  const target = state.units.find(u => u.id === unitId)!;
  if (target.downed || target.defeated || target.silencePhases) return state;
  const broken = target.skills.find(s => s.id === target.channel?.skillId)?.name;
  if (target.channel) state = endChannel(state, unitId, "interrupted");
  // An interception on the archer's own side must also last through its next phase.
  const silencePhases = target.faction === state.phase ? 2 : 1;
  return { ...state, units: state.units.map(u => u.id === unitId ? { ...u, silencePhases } : u),
    log: [...state.log, { type: "silenced", turn: state.turn, unitId, sourceId, ...(broken && { broken }) }] };
}

function clearSilence(state: BattleState, unitId: string): BattleState {
  const units = state.units.map(unit => {
    if (unit.id !== unitId) return unit;
    const { silencePhases, ...rest } = unit;
    return rest;
  });
  return { ...state, units, log: [...state.log, { type: "silence_ended", unitId, turn: state.turn }] };
}

export function expireSilences(state: BattleState) {
  for (const unit of state.units) {
    const remaining = unit.silencePhases;
    if (!remaining || unit.faction !== state.phase) continue;
    if (remaining === 1) state = clearSilence(state, unit.id);
    else state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, silencePhases: remaining - 1 } : u) };
  }
  return state;
}

export function clearOnFall(state: BattleState) {
  for (const unit of state.units) {
    if (!unit.downed && !unit.defeated) continue;
    if (unit.channel) state = endChannel(state, unit.id, "caster_down");
    if (unit.silencePhases) state = clearSilence(state, unit.id);
  }
  return state;
}
