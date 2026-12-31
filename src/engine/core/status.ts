import { finishAim } from "./aim";
import { clearChallenges } from "./circleEffects";
import { syncBeasts, revealHidden, type Reveal } from "./beasts";
import { syncHorses } from "./riding";
import { tickBleed, healHp } from "./bleed";
import { endHaste } from "./purify";
import { quicken } from "./support";
import { effectiveResistance } from "./impact";
import { decayRubble } from "./rubble";
import { checkVigils, resolveVigils, restored } from "./paladin";
import { checkBonds, creatures } from "./creatures";
import { blocksStatus, statusEffects } from "./statusEffects";
import { isInBattle } from "./resolution";
import type { BattleState, BattleUnit } from "./battleState";
import { endChannel } from "./channel";

export function activeEffects(unit: BattleUnit, disposition: "helpful" | "harmful") {
  return statusEffects.filter(effect => effect.disposition === disposition && unit[effect.field])
    .map(({ field, name }) => ({ field, name: typeof name === "string" ? name : name(unit) }));
}

export type StatusEvent = Reveal
  | { type: "bleed"; turn: number; unitId: string; lost: number; held: boolean }
  | { type: "recovery" | "stealth" | "assassin_vanish"; turn: number; unitId: string }
  | { type: "tether" | "wellspring" | "composure"; turn: number; unitId: string; healed: number }
  | { type: "recovered"; turn: number; unitId: string; healed: number }
  | { type: "silenced"; turn: number; unitId: string; sourceId: string; broken?: string }
  | { type: "silence_ended"; turn: number; unitId: string };

export function silence(state: BattleState, sourceId: string, unitId: string): BattleState {
  const target = state.units.find(u => u.id === unitId)!;
  if (target.downed || target.defeated || target.silencePhases || blocksStatus(target, "silencePhases")) return state;
  if (target.ward) return { ...state, units: state.units.map(u => u === target ? { ...u, ward: false } : u) };
  const broken = target.skills.find(s => s.id === target.channel?.skillId)?.name;
  if (target.channel) state = endChannel(state, unitId, "interrupted");
  // An interception on the archer's own side must also last through its next phase.
  const silencePhases = target.faction === state.phase ? 2 : 1;
  return { ...state, units: state.units.map(u => u.id === unitId ? { ...u, silencePhases } : u),
    log: [...state.log, { type: "silenced", turn: state.turn, unitId, sourceId, ...(broken && { broken }) }] };
}

function clearSilence(state: BattleState, unitId: string): BattleState {
  const units = state.units.map(unit => {
    if (unit.id !== unitId) return unit;
    const { silencePhases, ...rest } = unit;
    return rest;
  });
  return { ...state, units, log: [...state.log, { type: "silence_ended", unitId, turn: state.turn }] };
}

function expireSilences(state: BattleState) {
  for (const unit of state.units) {
    const remaining = unit.silencePhases;
    if (!remaining || unit.faction !== state.phase) continue;
    if (remaining === 1) state = clearSilence(state, unit.id);
    else state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, silencePhases: remaining - 1 } : u) };
  }
  return state;
}

function clearIce(unit: BattleUnit) {
  return { ...unit, chill: undefined, illusion: undefined, iced: undefined,
    walked: undefined, iceMove: undefined, beforeIceMove: undefined };
}

export function clearOnFall(state: BattleState) {
  for (const unit of state.units) {
    if (!unit.downed && !unit.defeated) continue;
    if (unit.chill || unit.illusion || unit.iced || unit.iceMove !== undefined || unit.walked) {
      state = { ...state, units: state.units.map(u => u === unit ? clearIce(u) : u) };
    }
    if (unit.recovery || unit.stealth || unit.shield || unit.confronting) {
      state = { ...state, units: state.units.map(u => u.id === unit.id ? { ...u, recovery: undefined, stealth: undefined, shield: undefined, confronting: undefined } : u) };
    }
    if (unit.imbue || unit.elementalShield || unit.shieldChill) state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, imbue: undefined, elementalShield: undefined, shieldChill: undefined } : u) };
    if (unit.dazzled || unit.blinded) state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, dazzled: undefined, blinded: undefined } : u) };
    if (unit.weakened) state = { ...state, units: state.units.map(u => u.id === unit.id ? { ...u, weakened: undefined } : u) };
    if (unit.pinned || unit.marks || unit.edge || unit.recklessAgain) state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, pinned: undefined, marks: undefined, edge: undefined, recklessAgain: undefined } : u) };
    if (unit.judgment || unit.vigil) state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, judgment: 0, vigil: undefined } : u) };
    if (unit.aimBonus || unit.fired || unit.waitingForShot) state = { ...state, units: state.units.map(u => u.id === unit.id
      ? { ...u, aimBonus: undefined, fired: undefined, waitingForShot: undefined } : u) };
    if (unit.channel) state = endChannel(state, unit.id, "caster_down");
    if (unit.silencePhases) state = clearSilence(state, unit.id);
  }
  state = clearChallenges(state);
  state = syncBeasts(syncHorses(checkVigils(checkBonds(state))));
  if (!state.units.some(u => u.lifelink)) return state;
  return { ...state, units: state.units.map(u => u.lifelink &&
    (!isInBattle(u) || !state.units.some(w => w.id === u.lifelink && isInBattle(w)))
    ? { ...u, lifelink: undefined } : u) };
}

export function canTarget(user: BattleUnit, target: BattleUnit) {
  return isInBattle(target) && (user.faction === target.faction || !target.stealth?.hidden);
}

export function recoveryAmount(maxHp: number, fraction: number) {
  return Math.max(1, Math.round(maxHp * fraction));
}

export function tether(unit: BattleUnit) {
  const effect = (unit.form?.skills ?? unit.skills).find(s => s.effect.type === "tether")?.effect;
  return effect?.type === "tether" ? effect.fraction : 0;
}

export function startStatuses(state: BattleState): BattleState {
  state = revealHidden(tickBleed(decayRubble(state)));
  if (state.outcome) return state;
  const log = [...state.log];
  const units = state.units.map(unit => {
    if (unit.challenged && state.units.some(g => g.id === unit.challenged && g.faction === state.phase)) {
      unit = { ...unit, challenged: undefined };
    }
    if (unit.hexedUntil === state.phase) unit = { ...unit, hexedUntil: undefined };
    if (unit.pierced?.until === state.phase) unit = { ...unit, pierced: undefined };
    if (unit.sunderedUntil === state.phase) unit = { ...unit, sunderedUntil: undefined };
    if (unit.faction !== state.phase) return unit;
    if (unit.illusion || unit.iced || unit.iceMove !== undefined || unit.walked || unit.beforeIceMove) {
      unit = { ...clearIce(unit), chill: unit.chill };
    }
    if (unit.channel?.aimBonus !== undefined) unit = { ...unit, waitingForShot: true };
    unit = endHaste(unit);
    if (unit.lifelink) unit = { ...unit, lifelink: undefined };
    // Read Resistance before expiring the previous phase's protection.
    const spring = unit.skills.find(s => s.effect.type === "wellspring")?.effect;
    if (spring?.type === "wellspring" && isInBattle(unit) && unit.hp < unit.maxHp) {
      const percent = effectiveResistance(unit) * spring.fraction;
      const healed = restored(unit, percent);
      log.push({ type: "wellspring", unitId: unit.id, turn: state.turn, healed });
      unit = healHp(unit, unit.hp + healed);
    }
    if (unit.aegis) unit = { ...unit, aegis: undefined, aegisSources: undefined };
    if (unit.elementalShield) unit = { ...unit, elementalShield: undefined, imbue: unit.elementalShield };
    if (unit.sanctuary) unit = { ...unit, sanctuary: undefined };
    if (unit.fortifyBonus || unit.castFortify) unit = { ...unit, fortifyBonus: undefined, castFortify: undefined };
    if (unit.vanished) unit = { ...unit, vanished: undefined };
    const composure = unit.skills.find(s => s.effect.type === "composure")?.effect;
    if (composure?.type === "composure") {
      if (unit.damagedSinceStart) unit = { ...unit, damagedSinceStart: undefined };
      else if (isInBattle(unit) && unit.hp < unit.maxHp) {
        const healed = Math.min(unit.maxHp - unit.hp, Math.round(unit.maxHp * composure.fraction));
        log.push({ type: "composure", turn: state.turn, unitId: unit.id, healed });
        unit = healHp(unit, unit.hp + healed);
      }
    }
    if (unit.hideSpent) unit = { ...unit, hideSpent: undefined };
    if (!isInBattle(unit)) return unit;
    if (unit.ward === false) unit = { ...unit, ward: true };
    if (unit.shield || unit.confronting) unit = { ...unit, shield: undefined, confronting: undefined };
    if (unit.stealth?.hidden) unit = { ...unit, stealth: { ...unit.stealth, hidden: false } };
    const share = tether(unit);
    if (share) {
      const count = creatures(state, unit.id).length + Number(!!unit.form);
      const healed = Math.min(unit.maxHp - unit.hp, Math.round(unit.maxHp * share * count));
      if (healed) {
        log.push({ type: "tether", turn: state.turn, unitId: unit.id, healed });
        unit = healHp(unit, unit.hp + healed);
      }
    }
    if (!unit.recovery) return unit;
    const healed = Math.min(unit.maxHp - unit.hp, recoveryAmount(unit.maxHp, unit.recovery));
    if (healed) log.push({ type: "recovered", turn: state.turn, unitId: unit.id, healed });
    return { ...healHp(unit, unit.hp + healed), recovery: unit.recovery / 2 };
  });
  return syncBeasts(quicken(resolveVigils({ ...state, units, log })));
}

export function endStatuses(state: BattleState): BattleState {
  const units = state.units.map(unit => {
    if (unit.faction !== state.phase) return unit;
    if (unit.weakened) unit = { ...unit, weakened: undefined };
    if (unit.companion?.mountOnly || unit.companion?.coveredBy) unit = { ...unit, chill: undefined, pinned: undefined, blinded: undefined,
      dazzled: unit.dazzled === 2 ? 1 : undefined };
    if (isInBattle(unit)) unit = finishAim(unit);
    if (unit.quickening) unit = { ...unit, quickening: undefined };
    return unit.stealth && !unit.stealth.hidden ? { ...unit, stealth: undefined } : unit;
  });
  return expireSilences({ ...state, units });
}
