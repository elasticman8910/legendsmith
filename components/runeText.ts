import type { BattleUnit, ImpactExtras } from "../src/engine/core/battleState";
import { elementNames } from "../src/engine/core/creatures";
import { fireDefense, type Rune } from "../src/engine/core/runes";

export const shieldNames = { fire: "Flame Shield", ice: "Ice Shield", lightning: "Lightning Shield" };
export const shieldRules = {
  fire: "Hits back at anyone within 1 square, diagonals included. Open to anything farther away.",
  ice: "Hits back at any physical attack and Chills. Open to magic.",
  lightning: "Hits back at any attack or spell from farther than 1 square and Dazzles. Open to anyone closer.",
};

export function runeEffect(unit: BattleUnit, rune: Rune) {
  return { fire: "Defense +" + fireDefense(unit), ice: "Blocks anything that would slow or stop its movement. Does not cure.",
    lightning: "Blocks anything that would stop it from acting. Does not cure.", none: "No rune effect" }[rune];
}

export function answerNotes(hit: ImpactExtras) {
  const notes = [];
  if (hit.chilledBack) notes.push("Chilled");
  if (hit.dazzledBack || hit.backExtendsDazzle) notes.push(hit.backExtendsDazzle ? "Dazzled · 2 turns" : "Dazzled");
  if (hit.blockedBack) notes.push(hit.blockedBack + " · Blocked by rune");
  return notes;
}

export function runeNotes(hit: ImpactExtras) {
  const notes = [];
  if (hit.wardedBack) notes.push("Ward blocked the status");
  if (hit.blockedStatus) notes.push(hit.blockedStatus === "Thick Skull" ? "Thick Skull blocks pin" : hit.blockedStatus + " · Blocked by rune");
  if (hit.halved) notes.push("Halved by " + shieldNames[hit.halved]);
  if (hit.immuneBack) notes.push("Attacker immune");
  if (hit.imbue && (hit.imbuedStaff || hit.immuneBonus)) {
    const label = elementNames[hit.imbue];
    if (hit.immuneBonus || hit.immune) notes.push(label + " · Immune");
    else notes.push(hit.imbue === "fire" ? label + " · +50%" : label);
  }
  return notes;
}
