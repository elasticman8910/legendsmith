import type { BattleUnit, ImpactExtras } from "./battleState";
import type { Element, ShieldElement } from "./creatures";
import { blocksStatus } from "./statusEffects";
import { holdsFast } from "./treeCombat";

export type Rune = ShieldElement | "none";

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
  return !blocksStatus(unit, "chill") && !immune(unit, "ice");
}

export function half(damage: number) {
  return Math.max(1, Math.round(damage / 2));
}

// Only hits can use the temporary shield. Armor keeps working after an answer.
export function guarded(unit: BattleUnit, element: Element | undefined, source: "hit" | "ground" | "status" = "hit"): element is ShieldElement {
  return !!element && (unit.gear?.armor?.element === element ||
    (source === "hit" && unit.elementalShield === element));
}

export function elementDamage(unit: BattleUnit, element: Element, damage: number, source: "hit" | "ground" | "status") {
  return damage && guarded(unit, element, source) ? half(damage) : damage;
}

// Measure from the body striking now, including diagonal neighbours.
export function answer(user: BattleUnit, hit: BattleUnit, magic: boolean,
  magicHit: (source: BattleUnit, target: BattleUnit, bonus: number) => number): ImpactExtras {
  const answered = hit.elementalShield;
  if (!answered) return {};
  const near = Math.max(Math.abs(user.column - hit.column), Math.abs(user.row - hit.row)) === 1;
  if (answered === "fire" && !near) return {};
  if (answered === "ice" && magic) return {};
  if (answered === "lightning" && near) return {};
  if (immune(user, answered)) return { answered, immuneBack: true };

  // Damage back never answers another shield. A matching shield still halves it.
  const fire = answered === "fire";
  const ice = answered === "ice";
  const burnMelt = fire ? (user.chill ?? 0) * 50 : 0;
  const raw = magicHit(hit, user, burnMelt / 100);
  const burn = elementDamage(user, answered, raw, "hit");
  const blocked = ice && blocksStatus(user, "chill") ? "Chill"
    : fire && user.dazzled && blocksStatus(user, "blinded") ? "Blinded" : undefined;
  const ward = user.ward && (ice || answered === "lightning" || user.dazzled) && !blocked;
  return { answered, burn, ...(ward && { wardedBack: true }), ...(burnMelt && { burnMelt }),
    ...(blocked && { blockedBack: blocked }),
    ...(!ward && ice && !blocked && user.chill !== 3 && { chilledBack: true }),
    ...(!ward && ice && user.dazzled && { backExtendsDazzle: true }),
    ...(!ward && answered === "lightning" && { dazzledBack: true }),
    ...(!ward && fire && user.dazzled && !blocked && { burnBlinds: true }),
    ...(holdsFast(user, user.hp - burn) && { burnHeld: true }) };
}
