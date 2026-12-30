import { healHp } from "./bleed";
import type { BattleState, BattleUnit } from "./battleState";
import { distance, effectiveDefense, effectiveResistance } from "./impact";
import { neighbors } from "./reachability";
import { isInBattle, onBoard } from "./resolution";

// Aegis reads personal Defense before temporary bonuses. Sunder still applies.
export function ownDefense(user: BattleUnit) {
  return effectiveDefense({ ...user, fortifyBonus: undefined, aegis: undefined });
}

export function judgmentCap(unit: BattleUnit) {
  return effectiveDefense(unit) + effectiveResistance(unit);
}

export function credit(unit: BattleUnit, amount: number) {
  if (amount <= 0 || unit.judgment === undefined || !isInBattle(unit)) return unit;
  const cap = judgmentCap(unit);
  if (unit.judgment >= cap) return unit;
  return { ...unit, judgment: Math.min(cap, unit.judgment + amount) };
}

function devotionSkill(unit: BattleUnit) {
  return unit.skills.find(s => s.effect.type === "devotion");
}

export function devotionPercent(unit: BattleUnit) {
  const passive = devotionSkill(unit)?.effect;
  return passive?.type === "devotion" ? unit.stats.resistance * passive.fraction : undefined;
}

export function revive(unit: BattleUnit, hp: number): BattleUnit {
  return { ...unit, bleed: undefined, hp, downed: false, hasActed: !!unit.companion?.mountOnly, hasMoved: false, hasAttacked: false,
    movedFrom: null, facingBeforeMove: undefined, stanceAfterAction: undefined, ...(unit.castFortify && { castFortify: undefined }) };
}

export function restored(unit: BattleUnit, percent: number) {
  return Math.min(unit.maxHp - unit.hp, Math.max(1, Math.round(unit.maxHp * percent / 100)));
}

export function devotion(state: BattleState, user: BattleUnit): BattleState {
  const percent = devotionPercent(user);
  if (percent === undefined || !isInBattle(user)) return state;
  let patient: BattleUnit | undefined;
  let fallen: BattleUnit | undefined;
  // Strict comparisons retain the first neighbour on a tie.
  for (const tile of neighbors(user)) {
    const ally = state.units.find(u => onBoard(u) && u.faction === user.faction && distance(tile, u) === 0);
    if (!ally) continue;
    if (ally.downed) {
      if (!fallen || (ally.downCount ?? Infinity) < (fallen.downCount ?? Infinity)) fallen = ally;
    } else if (ally.hp < ally.maxHp) {
      const diff = patient ? ally.hp * patient.maxHp - patient.hp * ally.maxHp : 0;
      if (!patient || diff < 0 || (!diff && ally.hp < patient.hp)) patient = ally;
    }
  }
  if (!patient && !fallen) return state;
  const healed = patient ? restored(patient, percent) : 0;
  const units = state.units.map(u => {
    if (u === patient) return healHp(u, u.hp + healed);
    if (u.id !== user.id) return u;
    return credit(fallen ? { ...u, vigil: fallen.id } : u, healed);
  });
  return { ...state, units, log: [...state.log, {
    type: "devotion", turn: state.turn, unitId: user.id, targetId: patient?.id, healed, vigil: fallen?.id,
  }] };
}

// Break immediately on separation, even if a later push brings the pair back together.
export function checkVigils(state: BattleState): BattleState {
  if (!state.units.some(u => u.vigil)) return state;
  const units = state.units.map(u => {
    if (!u.vigil) return u;
    const target = state.units.find(t => t.id === u.vigil);
    return isInBattle(u) && target?.downed && distance(u, target) === 1 ? u : { ...u, vigil: undefined };
  });
  return { ...state, units };
}

export function resolveVigils(state: BattleState): BattleState {
  state = checkVigils(state);
  for (const paladin of state.units) {
    if (paladin.faction !== state.phase || !paladin.vigil) continue;
    const ally = state.units.find(u => u.id === paladin.vigil)!;
    if (!ally.downed) continue; // Another vigil already revived this ally.
    const hp = restored(ally, devotionPercent(paladin)!);
    const units = state.units.map(u => u === ally
      ? { ...revive(u,hp), downCount: u.downCount === undefined ? undefined : Math.min(3, u.downCount + 1) }
      : u.id === paladin.id ? credit(u, hp) : u);
    state = { ...state, units, log: [...state.log, {
      type: "revive", skill: devotionSkill(paladin)!.name, turn: state.turn, unitId: paladin.id, targetId: ally.id, hpAfter: hp,
    }] };
  }
  return checkVigils(state);
}
