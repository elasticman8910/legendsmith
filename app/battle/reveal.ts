"use server";

import { partySize, battleLevel } from "../../src/translate/fixedBattle";
import { prepareBattle } from "../../src/translate/prepareBattle";

// Both modes request the indexed hidden roster only at Start battle.
export async function revealBattle(id: string, size: unknown, level: unknown) {
  const battle = prepareBattle(id, "story", partySize.parse(size), battleLevel.parse(level));
  if (!battle?.scaled || !battle.deployment?.ambush || !battle.initialState) throw new Error("Ambush unavailable");
  const { units, objectives, exit_triggers } = battle.initialState;
  return { units: units.filter(u => u.faction === "enemy"), objectives, exit_triggers };
}

export async function revealPractice(id: string, size: unknown, level: unknown) {
  return revealBattle(id, size, level);
}
