import type { BattleState } from "../src/engine/core/battleState";
import type { PreparedBattle } from "../src/translate/prepareBattle";
import { openFormation } from "../src/engine/core/formation";
import { goals } from "./battleGoals";

// Run before crossing the Server Component boundary, including in the story layout.
// Even the serialized page props must omit ambush enemies.
export function screenBattle(id: string, battle: PreparedBattle) {
  const { initialState, deployment } = battle;
  if (!initialState || !deployment?.ambush) return battle;
  return {
    ...battle,
    ambushId: id,
    goalText: { win: goals(initialState, "win"), lose: goals(initialState, "lose") },
    initialState: openFormation(initialState, deployment).board,
  };
}

export type ScreenBattle = {
  title: string;
  initialState: BattleState | null;
  messages: string[];
  deployment?: PreparedBattle["deployment"];
  ambushId?: string;
  goalText?: { win: string; lose: string };
};
