"use server";

import { partySize, battleLevel } from "../../src/translate/fixedBattle";
import { prepareBattle } from "../../src/translate/prepareBattle";

// Only Start battle requests the hidden roster. The index restricts ids to known battles.
export async function revealBattle(id: string) {
  const battle = prepareBattle(id, "story");
  if (!battle?.deployment?.ambush || !battle.initialState) throw new Error("Ambush unavailable");
  const { units, objectives, exit_triggers } = battle.initialState;
  return { units, objectives, exit_triggers };
}

export async function revealAmbush(id: string) {
  return (await revealBattle(id)).units;
}

export async function revealPractice(id: string, size: unknown, level: unknown) {
  const battle = prepareBattle(id, "standalone", partySize.parse(size), battleLevel.parse(level));
  if (!battle?.scaled || !battle.deployment?.ambush || !battle.initialState) throw new Error("Ambush unavailable");
  const { units, objectives, exit_triggers } = battle.initialState;
  return { units: units.filter(u => u.faction === "enemy"), objectives, exit_triggers };
}
