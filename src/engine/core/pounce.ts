import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { inflictBleed } from "./bleed";
import { dealDamage, distance, hitResult } from "./combat";
import { iceOnRoute } from "./ice";
import { neighbors, stepAccess } from "./reachability";
import { onBoard } from "./resolution";
import { rubbleAt } from "./rubble";
import { canTarget } from "./status";

export function leaps(state: BattleState, user: BattleUnit) {
  if (user.pinned || (user.chill ?? 0) >= 2 || user.blinded) return [];
  return neighbors(user).flatMap(over => {
    if (!rubbleAt(state, over) && !state.units.some(u => onBoard(u) && !distance(u, over))) return [];
    const stop = { column: 2 * over.column - user.column, row: 2 * over.row - user.row };
    if (stepAccess(state, user, stop) !== "stop") return [];
    const targets = state.units.filter(u => u.faction !== user.faction && (!user.challenged || u.id === user.challenged) && canTarget(user, u) && distance(stop, u) === 1);
    return targets.length ? [{ over, stop, targets }] : [];
  });
}

export function previewPounce(state: BattleState, user: BattleUnit, skill: Skill, stop: Tile, targetId?: string) {
  if (skill.area?.shape !== "pounce") return null;
  const leap = leaps(state, user).find(l => !distance(stop, l.stop));
  if (!leap) return null;
  const target = targetId ? leap.targets.find(u => u.id === targetId) : leap.targets[0];
  if (!target) return null;
  // The leap spends the action only. Keep any earlier walk spent, but never undo the jump.
  const landed = { ...user, ...leap.stop, ...iceOnRoute(state, user, [user, leap.stop]), movedFrom: null };
  const hit = hitResult(landed, target, false, target, skill.area.bonus);
  if (hit.damage && user.skills.some(s => s.effect.type === "open_wound")) inflictBleed(hit, 1);
  const moved = { ...state, units: state.units.map(u => u === user ? landed : u) };
  const result = dealDamage(moved, user.id, target.id, hit, skill);
  return { user, skill, leap, hits: [hit], friendly: false, result };
}
