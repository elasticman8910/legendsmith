import type { BeastKind } from "../../translate/registries";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { neighbors, stepAccess } from "./reachability";
import { isInBattle } from "./resolution";

export type { BeastKind };
export type BeastChoices = Record<string, BeastKind>;
export type Borrowed = Pick<BattleUnit, "name" | "skills">;

export function fury(unit: BattleUnit) {
  if (unit.hp * 2 > unit.maxHp) return 0;
  const effect = unit.skills.find(s => s.effect.type === "fury")?.effect;
  return effect?.type === "fury" ? effect.bonus : 0;
}

export function hasHide(unit: BattleUnit) {
  return !unit.hideSpent && unit.skills.some(s => s.effect.type === "thick_hide");
}

// Preserve the owner's cooldowns and spent guard across a loss and revival.
export function syncBeasts(state: BattleState): BattleState {
  if (!state.units.some(u => u.borrowed)) return state;
  const units = state.units.map(owner => {
    const kit = owner.borrowed;
    if (!kit) return owner;
    const active = state.units.some(u => u.companion?.ownerId === owner.id &&
      (isInBattle(u) || (u.companion.coveredBy && !u.downed && !u.defeated)));
    const borrowed = (s: BattleUnit["skills"][number]) => kit.skills.some(k => k.id === s.id);
    if (owner.skills.some(borrowed) === active) return owner;
    return { ...owner, skills: active ? [...owner.skills, ...kit.skills] : owner.skills.filter(s => !borrowed(s)) };
  });
  return revealHidden({ ...state, units });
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

export function tamerBonus(user: BattleUnit, target: BattleUnit) {
  if (!target.wild && !target.creature && !target.form && (!target.companion || target.companion.coveredBy)) return 0;
  const effect = user.skills.find(s => s.effect.type === "tamer")?.effect;
  return effect?.type === "tamer" ? effect.bonus : 0;
}

export type Reveal = {
  type: "keen_eyes"; turn: number; unitId: string; targetId: string;
  mover?: string; bonus: number;
};

// A unit can enter and leave detection range during a single move.
export function revealHidden(state: BattleState, mover?: string, route: Tile[] = []): BattleState {
  if (!state.units.some(u => u.stealth?.hidden)) return state;
  const events: Reveal[] = [];
  const units = state.units.map(target => {
    if (!target.stealth?.hidden || !isInBattle(target)) return target;
    const source = state.units.find(u => {
      if (u.faction === target.faction || !isInBattle(u)) return false;
      const eyes = u.skills.find(s => s.effect.type === "keen_eyes")?.effect;
      if (eyes?.type !== "keen_eyes") return false;
      const fixed = mover === target.id ? u : target;
      const path = mover === u.id || mover === target.id ? route : [u];
      return path.some(t => Math.abs(t.row - fixed.row) + Math.abs(t.column - fixed.column) <= eyes.radius);
    });
    if (!source) return target;
    events.push({ type: "keen_eyes", turn: state.turn, unitId: source.id, targetId: target.id, mover, bonus: target.stealth.bonus });
    return { ...target, stealth: undefined };
  });
  return events.length ? { ...state, units, log: [...state.log, ...events] } : state;
}

export function undoReveal(state: BattleState, unit: BattleUnit): BattleState {
  if (!unit.movedFrom) return state;
  for (;;) {
    const event = state.log.at(-1);
    if (event?.type !== "keen_eyes" || event.mover !== unit.id || event.turn !== state.turn) return state;
    const units = state.units.map(u => u.id === event.targetId ? { ...u, stealth: { hidden: true, bonus: event.bonus } } : u);
    state = { ...state, units, log: state.log.slice(0, -1) };
  }
}
