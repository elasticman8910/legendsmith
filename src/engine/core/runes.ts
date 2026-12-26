import type { BattleUnit, ImpactExtras } from "./battleState";
import type { Element } from "./creatures";
import { holdsFast } from "./treeCombat";

export type Rune = Element | "none";

export function fireDefense(unit: BattleUnit) {
  const passive = unit.skills.find(s => s.effect.type === "rune_mastery")?.effect;
  return passive?.type === "rune_mastery" ? Math.round(unit.stats.magic * passive.fraction) : 0;
}

export function canChooseRune(unit: BattleUnit) {
  return !!unit.rune && !unit.hasActed && unit.chill !== 3 &&
    !unit.skills.some(s => s.effect.type === "elemental_shield" && unit.cooldowns[s.id] > 0);
}

export function immune(unit: BattleUnit, element?: Element) {
  return !!element && (unit.creature ?? unit.form)?.element === element;
}

export function canChill(unit: BattleUnit) {
  return unit.rune !== "ice" && !immune(unit, "ice");
}

export function half(damage: number) {
  return Math.max(1, Math.round(damage / 2));
}

// Contact takes precedence over damage type. Distance never enters this decision.
export function answer(user: BattleUnit, hit: BattleUnit, melee: boolean, magic: boolean,
  magicHit: (source: BattleUnit, target: BattleUnit, bonus: number) => number): ImpactExtras {
  const answered = hit.elementalShield;
  if (!answered) return {};
  if (answered === "fire" && !melee) return magic ? {} : { answered, stopped: true };
  if (answered === "lightning" && melee) return {};
  if (answered === "ice" && !melee && !magic) return {};
  if (immune(user, answered)) return { answered, immuneBack: true };
  if (answered === "ice") return canChill(user) && user.chill !== 3 ? { answered, chilledBack: true } : { answered };

  // Damage back never answers another shield. A matching shield still halves it.
  const burnMelt = answered === "fire" ? (user.chill ?? 0) * 50 : 0;
  const raw = magicHit(hit, user, burnMelt / 100);
  const burn = user.elementalShield === answered ? half(raw) : raw;
  return { answered, burn, ...(burnMelt && { burnMelt }),
    ...(answered === "lightning" && { dazzledBack: true }),
    ...(answered === "fire" && user.dazzled && { burnBlinds: true }),
    ...(holdsFast(user, user.hp - burn) && { burnHeld: true }) };
}
