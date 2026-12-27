import type { BattleState, BattleUnit, ImpactExtras } from "./battleState";
import type { Element } from "./creatures";
import type { Impact } from "./impact";
import { blocksStatus } from "./statusEffects";
import { canChill } from "./runes";
import { isInBattle } from "./resolution";

export { immune } from "./runes";

export function reach(unit: Pick<BattleUnit, "dazzled">, range: number) {
  return unit.dazzled ? Math.min(1, range) : range;
}

export function reactions(hit: Impact, element?: Element, spell = false) {
  const landed = hit.imbue && !hit.imbuedStaff ? hit.addedDamage : hit.damage || hit.secondDamage;
  if (hit.hit.dazzled) {
    if (element === "fire" && landed) {
      if (blocksStatus(hit.hit, "blinded")) hit.blockedStatus = "Blinded";
      else hit.blinds = true;
    }
    if ((element === "ice" && landed) || hit.iceDamage || hit.chillHits) hit.extendsDazzle = true;
  }
  if (element === "lightning" && spell && landed) hit.dazzles = true;
  return hit;
}

// Read each source's current stacks in strike order, including gains from an
// earlier square of the same bolt. Keep the plan on the preview for replay.
export function conduct(state: BattleState, ordered: Impact[], user: BattleUnit, lightning: boolean) {
  if (!lightning && !ordered.some(h => h.dazzledBack)) return;
  const gains = new Map<string, number>();
  const fallen = new Set<string>();
  const spent = new Set(ordered.filter(h => h.warded).map(h => h.hit.id));
  const stacks = (u: BattleUnit) => (u.chill ?? 0) + (gains.get(u.id) ?? 0);
  function spread(impact: Impact, source: BattleUnit, hits: number) {
    for (let i = 0; i < hits && stacks(source); i++) {
      for (const other of state.units) {
        if (Math.abs(other.column - source.column) + Math.abs(other.row - source.row) !== 1 ||
            !isInBattle(other) || fallen.has(other.id) || !canChill(other) || stacks(other) >= stacks(source)) continue;
        if (other.ward && !spent.has(other.id)) {
          spent.add(other.id);
          (impact.wardedConduct ??= []).push(other.id);
          continue;
        }
        gains.set(other.id, (gains.get(other.id) ?? 0) + 1);
        const list = impact.conduct ??= [];
        const entry = list.find(g => g.targetId === other.id);
        if (entry) entry.amount++;
        else list.push({ targetId: other.id, name: other.name, amount: 1 });
      }
    }
  }
  for (const impact of ordered) {
    if (lightning) {
      const added = impact.imbue && !impact.imbuedStaff;
      const count = added ? Number(!!impact.addedDamage) + Number(!!impact.secondAddedDamage)
        : Number(impact.damage > 0) + Number(!!impact.secondDamage);
      spread(impact, impact.hit, count);
    }
    if (impact.defeats) fallen.add(impact.hit.id);
    if (impact.dazzledBack) spread(impact, user, 1);
  }
}

export function applyConduct(state: BattleState, impacts: ImpactExtras[]) {
  const gains = impacts.flatMap(h => h.conduct ?? []);
  const spent = impacts.flatMap(h => h.wardedConduct ?? []);
  if (!gains.length && !spent.length) return state;
  return { ...state, units: state.units.map(unit => {
    if (spent.includes(unit.id)) unit = { ...unit, ward: false };
    const amount = gains.reduce((n, g) => g.targetId === unit.id ? n + g.amount : n, 0);
    return amount && isInBattle(unit) ? { ...unit, chill: Math.min(3, (unit.chill ?? 0) + amount) } : unit;
  }) };
}

export function reactionFields(hit: ImpactExtras) {
  return {
    ...(hit.wardedBack && { wardedBack: true as const }),
    ...(hit.immune && { immune: true as const }),
    ...(hit.immuneBonus && { immuneBonus: true as const }),
    ...(hit.imbue && { imbue: hit.imbue }),
    ...(hit.imbuedStaff && { imbuedStaff: true as const }),
    ...(hit.answered && { answered: hit.answered }),
    ...(hit.halved && { halved: hit.halved }),
    ...(hit.chilledBack && { chilledBack: true as const }),
    ...(hit.dazzledBack && { dazzledBack: true as const }),
    ...(hit.immuneBack && { immuneBack: true as const }),
    ...(hit.immuneIce && { immuneIce: true as const }),
    ...(hit.dazzles && { dazzles: true as const }),
    ...(hit.blinds && { blinds: true as const }),
    ...(hit.blockedBack && { blockedBack: hit.blockedBack }),
    ...(hit.blockedStatus && { blockedStatus: hit.blockedStatus }),
    ...(hit.backExtendsDazzle && { backExtendsDazzle: true as const }),
    ...(hit.burnBlinds && { burnBlinds: true as const }),
    ...(hit.extendsDazzle && { extendsDazzle: true as const }),
    ...(hit.conduct && { conduct: hit.conduct }),
  };
}
