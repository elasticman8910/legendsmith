import type { BattleUnit } from "./battleState";
import type { Impact } from "./impact";

export type Prevention = { source: string; amount: number };

function withoutAegis(unit: BattleUnit, source: string) {
  const others = Object.entries(unit.aegisSources!).filter(([id]) => id !== source);
  return { ...unit, aegis: Math.max(0, ...others.map(([, bonus]) => bonus)) };
}

function damage(hit: Impact) {
  return hit.damage + (hit.secondDamage ?? 0) + (hit.addedDamage ?? 0) + (hit.secondAddedDamage ?? 0)
    + (hit.iceDamage ?? 0) + (hit.secondIceDamage ?? 0);
}

// Re-run the same strike with just one protection removed. Keep all competing
// bonuses and count the same blows, even if an unprotected first hit would kill.
export function withPrevention(user: BattleUnit, target: BattleUnit,
  strike: (user: BattleUnit, target: BattleUnit) => Impact) {
  const result = strike(user, target);
  function record(source: string, amount: number) {
    if (amount > 0) (result.prevented ??= []).push({ source, amount });
  }
  const shield = target.shield && target.judgment !== undefined;
  if (shield || target.aegisSources) {
    const victim = result.secondDamage ? { ...target, hp: Infinity } : target;
    const actual = damage(result);
    if (shield) record(target.id, damage(strike(user, { ...victim, shield: undefined })) - actual);
    for (const id of Object.keys(target.aegisSources ?? {})) {
      record(id, damage(strike(user, withoutAegis(victim, id))) - actual);
    }
  }
  if (result.burn && user.aegisSources) {
    for (const id of Object.keys(user.aegisSources)) {
      record(id, (strike(withoutAegis(user,id), target).burn ?? 0) - result.burn);
    }
  }
  return result;
}
