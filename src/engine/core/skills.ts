import { isInBattle, type BattleState, type BattleUnit } from "./battleState";
import { attackOptions, dealDamage, distance, hitResult, spendAction } from "./combat";
import type { Skill } from "../../translate/skillRegistry";

export function skillOptions(state: BattleState, userId: string, skillId: string) {
  const user = state.units.find(unit => unit.id === userId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !skill || state.phase !== "ally" || user.faction !== "ally" || state.outcome ||
    !isInBattle(user) || user.hasActed || user.hasAttacked || user.cooldowns[skillId]) return [];

  if (skill.effect.type === "damage") return attackOptions(state, userId, skill.range);
  return state.units.filter(unit => {
    if (unit.faction !== user.faction || distance(user, unit) > skill.range) return false;
    if (skill.effect.type === "revive") return unit.downed;
    return isInBattle(unit) && unit.hp < unit.maxHp;
  }).map(unit => ({ aimed: unit, hit: unit }));
}

export function skillStatus(state: BattleState, user: BattleUnit, skill: Skill) {
  const turns = user.cooldowns[skill.id];
  if (turns) return turns === 1 ? "1 turn left" : turns + " turns left";
  if (user.hasActed || user.hasAttacked) return "Already acted";
  if (skillOptions(state, user.id, skill.id).length) return "Ready";
  if (skill.effect.type === "heal" && isInBattle(user) && user.hp === user.maxHp) {
    return "Already at full HP";
  }
  return "No target in range";
}

export function previewSkill(state: BattleState, skillId: string, aimedId: string) {
  const user = state.units.find(unit => unit.id === state.selectedUnitId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !skill) return null;
  const option = skillOptions(state, user.id, skillId).find(o => o.aimed.id === aimedId);
  if (!option) return null;
  const { aimed, hit } = option;
  const effect = skill.effect;
  if (effect.type === "damage") {
    const damage = "amount" in effect ? effect.amount : hitResult(user, hit).damage + effect.bonus;
    const targetHpAfter = Math.max(0, hit.hp - damage);
    const impact = { hit, damage, targetHpAfter, defeats: !targetHpAfter, friendly: hit.faction === user.faction };
    // Include resolution so a last defender dying or a target fleeing is visible before Confirm.
    const result = dealDamage(state, user.id, aimedId, impact, skill);
    return { skill, user, aimed, ...impact, result };
  }
  const targetHpAfter = effect.type === "heal"
    ? Math.min(hit.maxHp, hit.hp + effect.amount)
    : Math.max(1, Math.round(hit.maxHp * effect.fraction));
  const type = effect.type;
  const units = state.units.map(unit => unit === hit ? {
    ...unit, hp: targetHpAfter,
    ...(type === "revive" && {
      downed: false, hasActed: false, hasMoved: false, hasAttacked: false, movedFrom: null,
    }),
  } : unit);
  const event = { type, turn: state.turn, unitId: user.id, targetId: hit.id, hpAfter: targetHpAfter, skill: skill.name };
  const result = spendAction({ ...state, units, log: [...state.log, event] }, user.id, skill);
  return { skill, user, aimed, hit, targetHpAfter, damage: 0, defeats: false, friendly: false, result };
}

export function useSkill(state: BattleState, skillId: string, aimedId: string): BattleState {
  return previewSkill(state, skillId, aimedId)?.result ?? state;
}
