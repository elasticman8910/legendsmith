import { rubbleAt } from "./rubble";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import type { Skill } from "../../translate/skillRegistry";
import { distance } from "./impact";
import { GRID } from "./placeUnits";
import { holderAt, neighbors, stepAccess } from "./reachability";
import { canTarget } from "./status";

export function ray(from: Tile, to: Tile, range: number) {
  const dx = to.column - from.column, dy = to.row - from.row;
  const steps = Math.max(Math.abs(dx), Math.abs(dy));
  if (steps > range || (dx && dy && Math.abs(dx) !== Math.abs(dy))) return [];
  return Array.from({ length: steps }, (_, index) => ({
    column: from.column + Math.sign(dx) * (index + 1),
    row: from.row + Math.sign(dy) * (index + 1),
  }));
}

export type PathPlan = {
  tiles: Tile[];
  choices: Tile[];
  landing?: Tile;
  stoppedBy?: BattleUnit;
  blocked?: true;
  target?: BattleUnit;
};

// The nearest legal approach comes first. Diagonal ties use the normal neighbor order.
export function pathPlan(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile, choice?: Tile): PathPlan | null {
  if (skill.area?.shape !== "path" || !Number.isInteger(aim.column) || !Number.isInteger(aim.row) ||
      aim.column < 0 || aim.row < 0 || aim.column >= GRID.columns || aim.row >= GRID.rows) return null;
  if (user.dazzled && distance(user, aim) !== 1) return null;
  const path = ray(user, aim, skill.range);
  const obstacle = path.findIndex(tile => rubbleAt(state,tile));
  const tiles = obstacle < 0 ? path : path.slice(0,obstacle);
  if (!path.length) return null;
  if (user.weapon?.id !== skill.area.charge_weapon) return { tiles, choices: [] };
  if (user.pinned || user.blinded) return null;
  const target = state.units.find(u => u.faction !== user.faction && canTarget(user, u) && distance(u, aim) === 0);
  if (!target) return null;
  const choices = neighbors(target).filter(t => stepAccess(state, user, t) === "stop")
    .sort((a, b) => distance(user, a) - distance(user, b));
  const landing = choice ? choices.find(t => distance(t, choice) === 0) : choices[0];
  if (!landing && obstacle < 0) return null;
  for (const [i, tile] of tiles.entries()) {
    if (!distance(tile,target)) break;
    if ((obstacle < 0 && landing && distance(tile, landing) === 0) || stepAccess(state, user, tile) !== "stop") continue;
    const stoppedBy = holderAt(state, user, tile);
    if (stoppedBy) return { tiles: tiles.slice(0, i + 1), choices, stoppedBy, landing: tile };
  }
  if (obstacle >= 0) {
    const stop = tiles.findLast(t => stepAccess(state,user,t)==="stop") ?? {column:user.column,row:user.row};
    return { tiles, choices: [], blocked:true, landing:stop };
  }
  return { tiles, choices, landing, target };
}

export function pathTargets(state: BattleState, user: BattleUnit, skill: Skill) {
  const targets: Tile[] = [];
  for (let row = 0; row < GRID.rows; row++) {
    for (let column = 0; column < GRID.columns; column++) {
      if (pathPlan(state, user, skill, { column, row })) targets.push({ column, row });
    }
  }
  return targets;
}
