import type { BattleUnit, ImpactExtras } from "../src/engine/core/battleState";
import { elementNames } from "../src/engine/core/creatures";
import { fireDefense, type Rune } from "../src/engine/core/runes";

export const shieldNames = { fire: "Flame Shield", ice: "Ice Shield", lightning: "Lightning Shield" };
export const shieldRules = {
  fire: "Burns melee. Stops arrows. Open to magic.",
  ice: "Chills melee and magic attackers. Open to arrows.",
  lightning: "Hits back and Dazzles arrows and magic. Open to melee.",
};

export function runeEffect(unit: BattleUnit, rune: Rune) {
  return { fire: "Defense +" + fireDefense(unit), ice: "Cannot be Chilled or Pinned",
    lightning: "Cannot be Silenced", none: "No rune effect" }[rune];
}

export function runeNotes(hit: ImpactExtras) {
  const notes = [];
  if (hit.stopped) notes.push("Nullified");
  if (hit.halved) notes.push("Halved by " + shieldNames[hit.halved]);
  if (hit.chilledBack) notes.push("Chilled");
  if (hit.immuneBack) notes.push("Attacker immune");
  if (hit.burn) notes.push(hit.dazzledBack ? "Dazzled · " + hit.burn + " Lightning back" : "Burned " + hit.burn);
  if (hit.imbue && (hit.imbuedStaff || hit.immuneBonus)) {
    const label = elementNames[hit.imbue];
    if (hit.immuneBonus || hit.immune) notes.push(label + " · Immune");
    else notes.push(hit.imbue === "fire" ? label + " · +50%" : label);
  }
  return notes;
}
