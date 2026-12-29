import { z } from "zod";
import type { BattleState } from "../engine/core/battleState";

export const modeSchema = z.enum(["easy", "standard", "hardcore"]);
export type Mode = z.infer<typeof modeSchema>;

// Apply to a fresh field, after the browser has added any beasts and guests.
export function applyMode(state: BattleState, mode: Mode = "standard"): BattleState {
  const easy = mode === "easy";
  const units = state.units.map(unit => unit.faction === "ally" && !unit.creature
    ? { ...unit, downCount: easy ? undefined : 3 } : unit);
  return { ...state, units, rules: { ...state.rules, defeat_rule: easy ? "easy" : "downed" } };
}
