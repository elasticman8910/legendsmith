import type { BattleState, BattleUnit } from "./battleState";
import { damagedUnit } from "./combat";
import type { Impact } from "./impact";
import { isInBattle, resolveBattle } from "./resolution";
import { clearOnFall } from "./status";
import { holdsFast } from "./treeCombat";

export function healHp(unit: BattleUnit, hp: number): BattleUnit {
  const next = { ...unit, hp };
  if (hp > unit.hp) delete next.bleed;
  return next;
}

export function rends(unit: BattleUnit) {
  return unit.weapon?.id !== "bow" && unit.skills.some(s => s.effect.type === "rend");
}

export function inflictBleed(hit: Impact, count: number) {
  if (hit.hit.ward) {
    hit.warded = true;
    count--;
  }
  const gain = Math.min(3 - (hit.hit.bleed ?? 0), count);
  if (gain > 0) hit.bleedHits = gain;
}

// HP loss precedes the new phase's recovery effects and bypasses attack reactions.
export function tickBleed(state: BattleState): BattleState {
  const log = [...state.log];
  const units = state.units.map(unit => {
    if (!unit.bleed || unit.faction !== state.phase || !isInBattle(unit)) return unit;
    const remaining = unit.hp - unit.bleed * Math.ceil(unit.maxHp / 20);
    const held = holdsFast(unit, remaining);
    const next = damagedUnit(state, unit, held ? 1 : Math.max(0, remaining));
    if (held) next.holdFastUsed = true;
    log.push({ type: "bleed", unitId: unit.id, turn: state.turn, lost: unit.hp - next.hp, held });
    return next;
  });
  return log.length === state.log.length ? state : resolveBattle(clearOnFall({ ...state, log, units }));
}
