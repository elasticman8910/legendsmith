import type { BattleState, BattleUnit } from "./battleState";
import { neighbors, stepAccess } from "./reachability";
import { isInBattle } from "./resolution";

export type BeastKind = "wolf" | "bear";
export type BeastChoices = Record<string, BeastKind>;
export type Borrowed = Pick<BattleUnit, "name" | "skills">;

export function hasHide(unit: BattleUnit) {
  return !unit.hideSpent && unit.skills.some(s => s.effect.type === "thick_hide");
}

// Preserve the owner's cooldowns and spent guard across a loss and revival.
export function syncBeasts(state: BattleState): BattleState {
  if (!state.units.some(u => u.borrowed)) return state;
  const units = state.units.map(owner => {
    const kit = owner.borrowed;
    if (!kit) return owner;
    const active = state.units.some(u => u.companion?.ownerId === owner.id && isInBattle(u));
    const borrowed = (s: BattleUnit["skills"][number]) => kit.skills.some(k => k.id === s.id);
    if (owner.skills.some(borrowed) === active) return owner;
    return { ...owner, skills: active ? [...owner.skills, ...kit.skills] : owner.skills.filter(s => !borrowed(s)) };
  });
  return { ...state, units };
}

// Use summon order, backtracking only when an earlier choice would strand another beast.
export function placeBeasts(state: BattleState): BattleState | null {
  const beasts = state.units.filter(u => u.companion && u.companion.kind !== "horse");
  if (!beasts.length) return state;
  const units = state.units.filter(u => !beasts.includes(u));
  function assign(index: number): boolean {
    if (index === beasts.length) return true;
    const beast = beasts[index];
    const owner = units.find(u => u.id === beast.companion!.ownerId)!;
    for (const tile of neighbors(owner)) {
      if (stepAccess({ ...state, units }, owner, tile) !== "stop") continue;
      units.push({ ...beast, ...tile, facing: owner.facing });
      if (assign(index + 1)) return true;
      units.pop();
    }
    return false;
  }
  return assign(0) ? { ...state, units } : null;
}
