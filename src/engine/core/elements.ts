import type { BattleState, BattleUnit, ImpactExtras } from "./battleState";
import type { Element } from "./creatures";
import type { Impact } from "./impact";
import { isInBattle } from "./resolution";

export function immune(unit: BattleUnit, element?: Element) {
  return !!element && (unit.creature ?? unit.form)?.element === element;
}

export function reach(unit: Pick<BattleUnit, "dazzled">, range: number) {
  return unit.dazzled ? Math.min(1, range) : range;
}

export function reactions(hit: Impact, element?: Element, spell = false) {
  const landed = hit.damage || hit.secondDamage;
  if (hit.hit.dazzled) {
    if ((element === "fire" && landed) || hit.fireDamage) hit.blinds = true;
    if ((element === "ice" && landed) || hit.iceDamage || hit.chillHits) hit.extendsDazzle = true;
  }
  if (element === "lightning" && spell && landed) hit.dazzles = true;
  return hit;
}

// Read each source's current stacks in strike order, including gains from an
// earlier square of the same bolt. Keep the plan on the preview for replay.
export function conduct(state: BattleState, ordered: Impact[]) {
  const gains = new Map<string, number>();
  const fallen = new Set<string>();
  const stacks = (u: BattleUnit) => (u.chill ?? 0) + (gains.get(u.id) ?? 0);
  for (const impact of ordered) {
    const source = impact.hit;
    const hits = Number(impact.damage > 0) + Number(!!impact.secondDamage);
    for (let i = 0; i < hits && stacks(source); i++) {
      for (const other of state.units) {
        if (Math.abs(other.column - source.column) + Math.abs(other.row - source.row) !== 1 ||
            !isInBattle(other) || fallen.has(other.id) || immune(other, "ice") || stacks(other) >= stacks(source)) continue;
        gains.set(other.id, (gains.get(other.id) ?? 0) + 1);
        const list = impact.conduct ??= [];
        const entry = list.find(g => g.targetId === other.id);
        if (entry) entry.amount++;
        else list.push({ targetId: other.id, name: other.name, amount: 1 });
      }
    }
    if (impact.defeats) fallen.add(source.id);
  }
}

export function applyConduct(state: BattleState, impacts: ImpactExtras[]) {
  const gains = impacts.flatMap(h => h.conduct ?? []);
  if (!gains.length) return state;
  return { ...state, units: state.units.map(unit => {
    const amount = gains.reduce((n, g) => g.targetId === unit.id ? n + g.amount : n, 0);
    return amount && isInBattle(unit) ? { ...unit, chill: Math.min(3, (unit.chill ?? 0) + amount) } : unit;
  }) };
}

export function reactionFields(hit: ImpactExtras) {
  return {
    ...(hit.immune && { immune: true as const }),
    ...(hit.immuneFire && { immuneFire: true as const }),
    ...(hit.immuneIce && { immuneIce: true as const }),
    ...(hit.dazzles && { dazzles: true as const }),
    ...(hit.blinds && { blinds: true as const }),
    ...(hit.burnBlinds && { burnBlinds: true as const }),
    ...(hit.extendsDazzle && { extendsDazzle: true as const }),
    ...(hit.conduct && { conduct: hit.conduct }),
  };
}
