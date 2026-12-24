import type { BattleUnit } from "./battleState";

export function retaliate(user: BattleUnit, target: BattleUnit) {
  if (!user.marks?.includes(target.id)) return 0;
  const effect = user.skills.find(skill => skill.effect.type === "retaliate")?.effect;
  return effect?.type === "retaliate" ? effect.bonus : 0;
}

export function markAttacker(unit: BattleUnit, source: string) {
  if (!unit.skills.some(s => s.effect.type === "retaliate") || unit.marks?.includes(source)) return;
  unit.marks = [...unit.marks ?? [], source];
}

// Apply to one blow at a time, so a follow-up can still finish the Sentinel.
export function holdsFast(unit: BattleUnit, hpAfter: number) {
  return hpAfter <= 0 && unit.hp > 0 && !unit.holdFastUsed && unit.skills.some(s => s.effect.type === "hold_fast");
}

export function breaks(unit: BattleUnit) {
  const names: string[] = [];
  if (unit.shield) names.push(unit.shield.holding ? "Hold the Line" : unit.shield.strike ? "Guarded Strike" : "Raise Shield");
  if (unit.confronting) names.push("Confront");
  if (unit.fortifyBonus) names.push("Fortify");
  if (unit.aegis) names.push("Aegis");
  return names;
}

export function withoutGuard(unit: BattleUnit) {
  const copy = { ...unit };
  delete copy.shield;
  delete copy.confronting;
  delete copy.fortifyBonus;
  delete copy.aegis;
  delete copy.aegisSources;
  return copy;
}
