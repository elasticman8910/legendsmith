import { canUseAction } from "./ice";
import { isInBattle, waitUnit, type BattleState, type BattleUnit } from "./battleState";
import { finishUnitTurn } from "./channel";
import { nearestFacing, type Facing } from "./facing";

export function shieldSkill(unit: BattleUnit, hold: boolean) {
  return unit.skills.find(s => s.effect.type === "shield" && !!s.effect.hold === hold
    && !Object.hasOwn(unit.cooldowns, s.id));
}

export type GuardChoice = boolean | "confront";

export function hasWaitChoice(unit: BattleUnit) {
  return isInBattle(unit) && canUseAction(unit) && !unit.hasActed && (!unit.hasAttacked || !!unit.castFortify) && !unit.silencePhases && !unit.channel &&
    unit.skills.some(s => s.end_turn && !Object.hasOwn(unit.cooldowns, s.id));
}

export function canRaiseShield(unit: BattleUnit) {
  return hasWaitChoice(unit) && !!shieldSkill(unit, false);
}

// Raising is a choice of Wait. It leaves the move and its undo record intact.
export function raiseShield(state: BattleState, facing: Facing, id = state.selectedUnitId, hold: GuardChoice = false): BattleState {
  const unit = state.units.find(u => u.id === id);
  if (!unit || state.outcome || state.phase !== unit.faction || !hasWaitChoice(unit)) return state;
  if (state.phase === "ally" && id !== state.selectedUnitId) return state;
  const skill = hold === "confront" ? unit.skills.find(s => s.effect.type === "confront") : shieldSkill(unit, hold);
  if (!skill?.end_turn || skill.cooldown === undefined || Object.hasOwn(unit.cooldowns, skill.id)) return state;
  const cooldown = skill.cooldown;
  const priorFacing = unit.facing;
  const stance = skill.effect.type === "shield"
    ? { shield: { ...(hold && { holding: true }), fraction: skill.effect.fraction, priorFacing } }
    : { confronting: { priorFacing } };
  const units = state.units.map(u => u.id === id ? {
    ...u, facing, ...stance, hasActed: state.phase === "enemy", cooldowns: { ...u.cooldowns, [skill.id]: cooldown },
  } : u);
  const raised = { ...state, units };
  return state.phase === "ally" ? waitUnit(raised) : finishUnitTurn(raised, unit.id);
}

export function shieldOnEnemyWait(state: BattleState, unit: BattleUnit) {
  if (!canRaiseShield(unit)) return state;
  return raiseShield(state, nearestFacing(unit, state.units), unit.id, !!shieldSkill(unit, true));
}

export function undoShield(unit: BattleUnit): BattleUnit {
  const stance = unit.shield ?? unit.confronting;
  if (!stance) return unit;
  const cooldowns = { ...unit.cooldowns };
  for (const skill of unit.skills) if (skill.end_turn) delete cooldowns[skill.id];
  return { ...unit, cooldowns, facing: stance.priorFacing, shield: undefined, confronting: undefined };
}
