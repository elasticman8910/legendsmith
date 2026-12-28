import type { BattleState } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";

// These prepared positions exercise the original chooser using the lab roster.
export function priorityAction(state: BattleState) {
  const fixture = { ...state, rules: { ...state.rules, enemy_ai: "priority" as const } };
  const result = nextEnemyAction(fixture);
  return result === fixture ? state : result;
}
