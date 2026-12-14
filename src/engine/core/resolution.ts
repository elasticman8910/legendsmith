import { finishBattle, isInBattle, type BattleState, type Outcome } from "./battleState";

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
    // Survival is checked only when the enemy phase ends.
    if (!("target_id" in objective)) return false;
    const target = state.units.find(unit => unit.id === objective.target_id);
    if (!target) return false;
    if (objective.type === "defeat_target") return !isInBattle(target);
    return objective.type === "unit_dies" && target.defeated;
  }

  const active = state.units.filter(isInBattle);
  if (state.objectives.lose.some(met) || !active.some(unit => unit.faction === "ally")) {
    return "defeat";
  }
  if (state.objectives.win.some(met) || !active.some(unit => unit.faction === "enemy")) {
    return "victory";
  }
  return null;
}

export function resolveBattle(state: BattleState): BattleState {
  if (state.outcome) return state;
  const afterExits = applyExitTriggers(state);
  const outcome = checkOutcome(afterExits);
  return outcome ? finishBattle(afterExits, outcome) : afterExits;
}
