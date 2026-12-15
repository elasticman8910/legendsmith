import { resolveBattle } from "./resolution";
import { isInBattle } from "./battleState";
import type { AttackEvent, BattleState, BattleUnit, Tile } from "./battleState";

export function distance(a: Tile, b: Tile) {
  return Math.abs(a.column - b.column) + Math.abs(a.row - b.row);
}

export function attackTargets(state: BattleState, unitId: string): BattleUnit[] {
  const attacker = state.units.find(unit => unit.id === unitId);
  if (state.outcome || !attacker || !isInBattle(attacker)) return [];
  if (attacker.hasAttacked || attacker.hasActed || attacker.faction !== state.phase) {
    return [];
  }

  return state.units.filter(target => {
    if (!isInBattle(target) || target.faction === attacker.faction) return false;
    return distance(target, attacker) <= attacker.stats.range;
  });
}

export function attackUnit(state: BattleState, targetId: string): BattleState {
  if (!state.selectedUnitId) return state;
  return attackUnitById(state, state.selectedUnitId, targetId);
}

export function previewAttack(state: BattleState, attackerId: string, targetId: string) {
  const attacker = state.units.find(unit => unit.id === attackerId);
  if (!attacker) return null;
  const target = attackTargets(state, attackerId).find(unit => unit.id === targetId);
  if (!target) return null;

  const damage = Math.max(1, attacker.stats.attack - target.stats.defense);
  const targetHpAfter = Math.max(0, target.hp - damage);
  return { damage, targetHpAfter, defeats: targetHpAfter === 0 };
}

export function attackUnitById(state: BattleState, attackerId: string, targetId: string): BattleState {
  const preview = previewAttack(state, attackerId, targetId);
  if (!preview) return state;
  const { damage, targetHpAfter, defeats: defeated } = preview;
  const event: AttackEvent = {
    type: "attack", turn: state.turn, attackerId, targetId,
    damage, targetHpAfter, defeated,
  };
  const attacker = state.units.find(unit => unit.id === attackerId)!;
  const finished = attacker.faction === "enemy" || attacker.hasMoved ||
    state.rules.action_order === "move_then_attack";
  const units = state.units.map(unit => {
    if (unit === attacker) return { ...unit, hasAttacked: true, hasActed: finished, movedFrom: null };
    if (unit.id === targetId) return { ...unit, hp: targetHpAfter, defeated };
    return unit;
  });
  const selectedUnitId = finished ? null : state.selectedUnitId;
  return resolveBattle({ ...state, units, selectedUnitId, log: [...state.log, event] });
}
