import type { BattleState, BattleUnit } from "./battleState";
import type { Impact } from "./impact";
import { activeEffects } from "./status";
import { cleanse } from "./purify";

// Neither circle deals a hit. Avoid damage reactions, terrain and illusion changes.
export function circleEffects(user: BattleUnit, targets: BattleUnit[], prayer: boolean): Impact[] {
  return targets.filter(t => prayer || t.faction !== user.faction).map(hit => {
    const base = { hit, damage: 0, targetHpAfter: hit.hp, friendly: hit.faction === user.faction, defeats: false };
    if (!prayer) return { ...base, statusOnly: true, ...(hit.ward ? { warded: true } : { challenged: true }) };
    const healed = Math.min(user.stats.magic, hit.maxHp - hit.hp);
    return { ...base, cleansed: true, prayer: true, healed, targetHpAfter: hit.hp + healed,
      cleared: activeEffects(hit, "harmful").map(e => e.name) };
  });
}

export function challengedBy(user: BattleUnit) {
  return user.faction === "enemy" ? user.challenged : undefined;
}

export function clearChallenges(state: BattleState): BattleState {
  if (!state.units.some(u => u.challenged)) return state;
  const units = state.units.map(u => {
    if (!u.challenged || state.units.some(g => g.id === u.challenged && g.hp > 0 && !g.defeated)) return u;
    return { ...u, challenged: undefined };
  });
  return { ...state, units };
}

export function hexTarget(unit: BattleUnit, phase: BattleState["phase"]) {
  const stripped = cleanse(unit, "helpful");
  return unit.ward ? { ...stripped, ward: false } : { ...stripped, hexedUntil: phase };
}
