import type { BattleState } from "../src/engine/core/battleState";
import type { PreparedBattle } from "../src/translate/prepareBattle";
import { openFormation } from "../src/engine/core/formation";
import { goals } from "./battleGoals";

// Run before crossing the Server Component boundary, including in the story layout.
// Even the serialized page props must omit ambush enemies.
export function screenBattle(id: string, battle: PreparedBattle) {
  const { initialState, deployment } = battle;
  if (!initialState || !deployment?.ambush) return battle;
  const board = openFormation(initialState, deployment).board;
  if (battle.scaled) {
    const { config } = battle.scaled;
    const hidden = { objectives: { win: [], lose: [] }, exit_triggers: [] };
    return {
      ...battle, ambushId: id,
      goalText: { win: goals(initialState, "win", true), lose: goals(initialState, "lose", true) },
      initialState: { ...board, ...hidden, objectives: { win: [], lose: initialState.objectives.lose.filter(g =>
        g.type === "defeat_target" && board.units.some(u => u.guest && u.id === g.target_id)) } },
      scaled: { stash: battle.scaled.stash, config: { ...config, ...hidden, narrative_context: "",
        units: config.units.filter(u => u.faction === "ally") } },
    };
  }
  return {
    ...battle,
    ambushId: id,
    goalText: { win: goals(initialState, "win"), lose: goals(initialState, "lose") },
    initialState: board,
  };
}

export type ScreenBattle = {
  title: string;
  description?: string;
  initialState: BattleState | null;
  messages: string[];
  deployment?: PreparedBattle["deployment"];
  ambushId?: string;
  scaled?: PreparedBattle["scaled"];
  goalText?: { win: string; lose: string };
};
