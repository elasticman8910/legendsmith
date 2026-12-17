"use server";

import { prepareBattle } from "../../src/translate/prepareBattle";

// Only Start battle requests the hidden roster. The index restricts ids to known battles.
export async function revealBattle(id: string) {
  const battle = prepareBattle(id);
  if (!battle?.deployment?.ambush || !battle.initialState) throw new Error("Ambush unavailable");
  const { units, objectives, exit_triggers } = battle.initialState;
  return { units, objectives, exit_triggers };
}

export async function revealAmbush(id: string) {
  return (await revealBattle(id)).units;
}
