import type { BattleUnit } from "./battleState";

function passive(unit: BattleUnit) {
  const effect = unit.skills.find(s => s.effect.type === "steady_aim")?.effect;
  return effect?.type === "steady_aim" ? effect : undefined;
}

export function steadyAim(unit: BattleUnit) {
  const effect = passive(unit);
  if (!effect) return;
  return unit.channel?.aimBonus ?? (unit.hasMoved ? 0 : unit.aimBonus ?? effect.bonus);
}

// Settle after all movement, including a move made after the attack.
export function finishAim(unit: BattleUnit) {
  const effect = passive(unit);
  if (!effect) return unit;
  const prior = unit.aimBonus ?? effect.bonus;
  const next = unit.fired ? Math.min(effect.cap, prior + effect.bonus) : unit.waitingForShot ? prior : effect.bonus;
  return { ...unit, aimBonus: unit.hasMoved ? effect.bonus : next, fired: undefined, waitingForShot: undefined };
}
