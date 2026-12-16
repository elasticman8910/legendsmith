import { label } from "../src/translate/battleWords";
import type { BattleState } from "../src/engine/core/battleState";

export function goals(state: BattleState, side: "win" | "lose") {
  return state.objectives[side].map(goal => {
    if (goal.type === "survive_turns") return `survive until the end of turn ${goal.turns}`;
    if (goal.type === "defeat_all") {
      return side === "win" ? "defeat all enemies" : "all allies are out";
    }
    const name = label(state.units.find(unit => unit.id === goal.target_id)!.name);
    if (name === "You") {
      if (goal.type === "unit_dies") return state.rules.defeat_rule === "fainted" ? "you are defeated" : "you die";
      return side === "win" ? "defeat you" : "you are defeated or flee";
    }
    if (goal.type === "unit_dies") return state.rules.defeat_rule === "fainted" ? `${name} is defeated` : `${name} dies`;
    return side === "win" ? `defeat ${name}` : `${name} is defeated or flees`;
  }).join(" or ");
}
