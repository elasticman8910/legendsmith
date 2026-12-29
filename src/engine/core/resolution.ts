import { syncHorses } from "./riding";
import type { BattleState, BattleUnit, Outcome } from "./battleState";

export function onBoard(unit: BattleUnit) {
  return !unit.companion?.coveredBy && !unit.defeated && !unit.fled && !unit.saved;
}

export function isInBattle(unit: BattleUnit) {
  return onBoard(unit) && !unit.downed;
}

function settleDowned(state: BattleState, tick: boolean, outcome?: Outcome): BattleState {
  if (!state.units.some(unit => unit.downed)) return state;
  const standing = new Set(state.units.filter(u => !u.creature && !u.companion && isInBattle(u)).map(unit => unit.faction));
  const log = [...state.log];
  const units = state.units.map(unit => {
    if (!unit.downed || (state.rules.defeat_rule === "easy" && unit.faction === "ally")) return unit;
    const downCount = tick && unit.faction === state.phase ? unit.downCount! - 1 : unit.downCount!;
    if (!outcome && downCount > 0 && standing.has(unit.faction)) return { ...unit, downCount };
    if (outcome === "victory" && unit.faction === "ally") {
      return { ...unit, downed: false, saved: true };
    }
    log.push({ type: "died", unitId: unit.id, turn: state.turn });
    return { ...unit, downed: false, downCount, defeated: true };
  });
  return syncHorses({ ...state, units, log });
}

export function finishBattle(state: BattleState, outcome: Outcome): BattleState {
  // Record the cause before settling units left down when another goal ends the battle.
  const key = outcome === "defeat" && state.rules.defeat_rule !== "fainted"
    ? state.units.find(unit => unit.defeated && state.objectives.lose.some(
        goal => goal.type === "unit_dies" && goal.target_id === unit.id
      ))
    : undefined;
  const final = settleDowned(state, false, outcome);
  return {
    ...final, outcome, ...(key && { keyDeathId: key.id }), selectedUnitId: null, undoableUnitId: null,
    log: [...final.log, { type: "outcome", turn: state.turn, outcome }],
  };
}

function applyExitTriggers(state: BattleState): BattleState {
  let result = state;
  for (const trigger of state.exit_triggers) {
    if (trigger.condition !== "hp_below_pct" || trigger.action !== "flee_battle") continue;
    const target = result.units.find(unit => unit.id === trigger.target_id);
    if (!target || !isInBattle(target) || target.hp / target.maxHp >= trigger.threshold) continue;

    result = {
      ...result,
      units: result.units.map(unit => unit === target ? { ...unit, fled: true } : unit),
      log: [...result.log, {
        type: "fled", turn: state.turn, unitId: target.id, hpAfter: target.hp,
      }],
    };
  }
  return result;
}

function checkOutcome(state: BattleState): Outcome | null {
  function met(objective: BattleState["objectives"]["win"][number]) {
    // The unconditional side elimination checks below also cover defeat_all.
    // Survival is checked only after both phases end.
    if (!("target_id" in objective)) return false;
    const target = state.units.find(unit => unit.id === objective.target_id);
    if (!target) return false;
    if (objective.type === "defeat_target") return !isInBattle(target);
    return objective.type === "unit_dies" && target.defeated;
  }

  const active = state.units.filter(u => !u.creature && !u.companion && isInBattle(u));
  if (state.objectives.lose.some(met) || !active.some(unit => unit.faction === "ally" && !unit.guest)) {
    return "defeat";
  }
  if (state.objectives.win.some(met) || !active.some(unit => unit.faction === "enemy")) {
    return "victory";
  }
  return null;
}

export function resolveBattle(state: BattleState): BattleState {
  if (state.outcome) return state;
  return decide(settleDowned(applyExitTriggers(state), false));
}

export function tickDowned(state: BattleState) {
  return decide(settleDowned(state, true));
}

function decide(state: BattleState) {
  const outcome = checkOutcome(state);
  return outcome ? finishBattle(state, outcome) : state;
}
