import type { Skill } from "../../translate/skillRegistry";
import type { Item } from "../../translate/itemRegistry";
import type { BattleUnit } from "./battleState";

export function executioner(user: BattleUnit, target: BattleUnit, hp = target.hp) {
  if (target.faction === user.faction || hp * 2 >= target.maxHp) return 0;
  const effect = user.skills.find(skill => skill.effect.type === "executioner")?.effect;
  return effect?.type === "executioner" ? effect.bonus : 0;
}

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

// Only update after the entire action. Both halves of a charge read the old marks.
export function primeEdge(user: BattleUnit, action?: Skill | Item) {
  const edge = user.skills.find(s => s.effect.type === "arcane_edge")?.effect;
  if (!user.hp || edge?.type !== "arcane_edge") return {};
  const area = action && "area" in action ? action.area : undefined;
  const spell = area?.shape === "line" || area?.shape === "cross" || area?.shape === "path";
  const weapon = !action || area?.shape === "front" ||
    (area?.shape === "path" && area.charge_weapon === user.weapon?.id);
  if (!spell && !weapon) return {};
  return { edge: { ...(spell && { weapon: edge.bonus }), ...(weapon && { spell: edge.bonus }) } };
}
