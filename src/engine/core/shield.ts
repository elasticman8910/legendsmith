import { isInBattle, waitUnit, type BattleState, type BattleUnit } from "./battleState";
import { nearestFacing, type Facing } from "./facing";

export function canRaiseShield(unit: BattleUnit) {
  return isInBattle(unit) && !unit.hasActed && !unit.hasAttacked && !unit.silencePhases && !unit.channel &&
    unit.skills.some(s => s.end_turn && !Object.hasOwn(unit.cooldowns, s.id));
}

// Raising is a choice of Wait. It leaves the move and its undo record intact.
export function raiseShield(state: BattleState, facing: Facing, id = state.selectedUnitId): BattleState {
  const unit = state.units.find(u => u.id === id);
  if (!unit || state.outcome || state.phase !== unit.faction || !canRaiseShield(unit)) return state;
  if (state.phase === "ally" && id !== state.selectedUnitId) return state;
  const skill = unit.skills.find(s => s.end_turn);
  if (skill?.effect.type !== "shield") return state;
  const shield = { fraction: skill.effect.fraction, priorFacing: unit.facing };
  const waited = state.phase === "ally" ? waitUnit(state) : state;
  const units = waited.units.map(u => u.id === id ? {
    ...u, facing, shield, hasActed: true, cooldowns: { ...u.cooldowns, [skill.id]: skill.cooldown },
  } : u);
  return { ...waited, units };
}

export function shieldOnEnemyWait(state: BattleState, unit: BattleUnit) {
  if (!canRaiseShield(unit)) return state;
  return raiseShield(state, nearestFacing(unit, state.units), unit.id);
}

export function undoShield(unit: BattleUnit): BattleUnit {
  if (!unit.shield) return unit;
  const cooldowns = { ...unit.cooldowns };
  for (const skill of unit.skills) if (skill.end_turn) delete cooldowns[skill.id];
  return { ...unit, cooldowns, facing: unit.shield.priorFacing, shield: undefined };
}
