import type { BattleUnit } from "./battleState";
import { isInBattle } from "./resolution";
import { activeEffects } from "./status";

// Skills and items use the same two directions. Extra healing and clearing
// are results of the original action and never trigger one another.
export function purification(user: BattleUnit, target: BattleUnit, action: "heal" | "dispel") {
  const passive = user.skills.find(s => s.effect.type === "purify")?.effect;
  const share = passive?.type === "purify" ? passive.fraction : 0;
  const ally = user.faction === target.faction;
  const healed = action === "dispel" && ally && user.id !== target.id && isInBattle(target)
    ? Math.min(target.maxHp - target.hp, Math.round(user.stats.magic * share)) : 0;
  const effects = action === "dispel" || share ? activeEffects(target, ally ? "harmful" : "helpful") : [];
  return { healed, cleared: effects.map(e => e.name) };
}

export function endHaste(unit: BattleUnit): BattleUnit {
  if (!unit.haste) return unit;
  const { haste, ...rest } = unit;
  return { ...rest, exactSpeed: haste.base, stats: { ...unit.stats, speed: Math.round(haste.base) } };
}

export function cleanse(unit: BattleUnit, disposition: "harmful" | "helpful") {
  const cleared = { ...(disposition === "helpful" ? endHaste(unit) : unit) };
  for (const effect of activeEffects(unit, disposition)) delete cleared[effect.field];
  if (!cleared.chill) delete cleared.shieldChill;
  if (!cleared.aegis) delete cleared.aegisSources;
  return cleared;
}
