"use server";

import { prepareBattle } from "../../src/translate/prepareBattle";

// Only Start battle requests the hidden roster. The index restricts ids to known battles.
export async function revealAmbush(id: string) {
  const battle = prepareBattle(id);
  if (!battle?.deployment?.ambush || !battle.initialState) throw new Error("Ambush unavailable");
  return battle.initialState.units;
}
