import { rubbleTargets } from "./rubbleAttack";
import { canUseAction } from "./ice";
import { areaCentres } from "./area";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { distance } from "./combat";
import { moveUnit } from "./movement";
import { movementOptions } from "./reachability";
import { itemOptions, skillOptions } from "./skills";

export type CastingMove = { target: Tile | BattleUnit; from: Tile & { steps: number } };

function better(target: Tile, a: CastingMove["from"], b: CastingMove["from"]) {
  return distance(b, target) - distance(a, target) ||
    a.steps - b.steps || a.row - b.row || a.column - b.column;
}

// Keep only targets that need movement. Reuse the normal move so automatic
// waits, occupied destinations and action availability match the real tap.
export function castingMoves(state: BattleState, id: string, item = false): CastingMove[] {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  if (!user || user.dazzled || !canUseAction(user) || state.phase !== "ally" || user.hasMoved || user.hasAttacked || user.channel) return [];
  const skill = item ? undefined : user.skills.find(s => s.id === id);
  if (user.recklessAgain && !skill?.reckless) return [];
  if (!item && (!skill || skill.effect.type === "summon" || skill.effect.type === "dispel" ||
    skill.summoner_cost || skill.area?.shape === "whirlwind" || skill.area?.shape === "blink" ||
    skill.area?.shape === "rush" || skill.area?.shape === "charge" || skill.area?.shape === "pounce" || skill.area?.shape === "ride_through" || (skill.area && "forms" in skill.area && user.weapon?.id !== "bow") || skill.area?.shape === "smite" || skill.area?.shape === "line" || skill.area?.shape === "front" || skill.area?.shape === "path" ||
    !skill.range || user.silencePhases || Object.hasOwn(user.cooldowns, id))) return [];

  const { id: userId, weapon } = user;
  function targets(s: BattleState, origin: Tile): (Tile | BattleUnit)[] {
    if (skill?.area) return areaCentres({ ...origin, weapon }, skill, s);
    const options = item ? itemOptions : skillOptions;
    const targets = options(s, userId, id).filter(o => o.aimed.id !== userId).map(o => o.aimed);
    if (!skill || !s.rubble?.length) return targets;
    const caster = s.units.find(u => u.id === userId)!;
    return [...targets, ...rubbleTargets(s, caster, skill)];
  }

  const key = (t: Tile) => t.row + "," + t.column;
  const direct = new Set(targets(state, user).map(key));
  const moves = new Map<string, CastingMove>();
  for (const from of movementOptions(state, user.id)) {
    const moved = moveUnit(state, from.column, from.row);
    if (!moved.selectedUnitId) continue;
    for (const target of targets(moved, from)) {
      const k = key(target);
      if (direct.has(k)) continue;
      const best = moves.get(k);
      if (!best || better(target, from, best.from) < 0) moves.set(k, { target, from });
    }
  }
  return [...moves.values()];
}
