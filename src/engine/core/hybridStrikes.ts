import type { Skill } from "../../translate/skillRegistry";
import type { BattleUnit } from "./battleState";
import type { Impact } from "./impact";
import { statusEffects } from "./statusEffects";

export function bloodrage(unit: BattleUnit) {
  const rage = unit.skills.find(s => s.effect.type === "bloodrage")?.effect;
  return rage?.type === "bloodrage"
    ? Math.min(rage.cap * 100, Math.floor(100 * (unit.maxHp - unit.hp) / unit.maxHp)) : 0;
}

export function effectCount(target: BattleUnit, limit: number) {
  return Math.min(limit, statusEffects.reduce((count, effect) =>
    effect.disposition !== "harmful" || !target[effect.field] ? count :
      count + (effect.field === "chill" || effect.field === "bleed" ? target[effect.field]! : 1), 0));
}

export function strikeBonus(skill: Skill, target: BattleUnit) {
  if (skill.condemn) return skill.condemn.bonus * effectCount(target, skill.condemn.limit);
  return skill.reckless?.bonus ?? 0;
}

export function strikeCost(skill: Skill, user: BattleUnit) {
  const cost = skill.reckless;
  return cost ? Math.ceil(user.maxHp * (user.recklessAgain ? cost.again : cost.cost)) : 0;
}

// A spell and the statuses carried by that spell meet the same ward.
// Two hits of an ordinary infused weapon are separate attempts.
export function wardStatuses(hit: Impact, ordinary = false) {
  if (!hit.hit.ward || !(hit.dazzles || hit.blinds || hit.extendsDazzle || hit.chillHits || hit.silenced)) return;
  hit.warded = true;
  delete hit.silenced;
  const twice = ordinary && (hit.imbuedStaff ? hit.secondDamage : hit.secondAddedDamage);
  if (!twice) {
    delete hit.dazzles;
    delete hit.blinds;
    if (!ordinary || !(hit.secondIceDamage || hit.chillHits === 2)) delete hit.extendsDazzle;
  }
  if (ordinary && hit.chillHits === 2) hit.chillHits = 1;
  else delete hit.chillHits;
}
