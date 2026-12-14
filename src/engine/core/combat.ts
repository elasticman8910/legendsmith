import { resolveBattle } from "./resolution";
import { isInBattle } from "./battleState";
import type { AttackEvent, BattleState, BattleUnit, Tile } from "./battleState";

export function distance(a: Tile, b: Tile) {
  return Math.abs(a.column - b.column) + Math.abs(a.row - b.row);
}

export function attackTargets(state: BattleState, unitId: string): BattleUnit[] {
  const attacker = state.units.find(unit => unit.id === unitId);
  if (state.outcome || !attacker || !isInBattle(attacker) || attacker.hasActed || attacker.faction !== state.phase) {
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

export function attackUnitById(state: BattleState, attackerId: string, targetId: string): BattleState {
  const attacker = state.units.find(unit => unit.id === attackerId);
  if (!attacker) return state;
  const target = attackTargets(state, attacker.id).find(unit => unit.id === targetId);
  if (!target) return state;

  const damage = Math.max(1, attacker.stats.attack - target.stats.defense);
  const targetHpAfter = Math.max(0, target.hp - damage);
  const defeated = targetHpAfter === 0;
  const event: AttackEvent = {
    type: "attack", turn: state.turn, attackerId: attacker.id, targetId,
    damage, targetHpAfter, defeated,
  };
  const units = state.units.map(unit => {
    if (unit === attacker) return { ...unit, hasActed: true, movedFrom: null };
    if (unit === target) return { ...unit, hp: targetHpAfter, defeated };
    return unit;
  });
  return resolveBattle({ ...state, units, selectedUnitId: null, log: [...state.log, event] });
}
