import { rubbleAt } from "./rubble";
import { reach } from "./elements";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { isInBattle } from "./resolution";
import { GRID } from "./placeUnits";

export function inAttackRange(unit: BattleUnit, origin: Tile, target: Tile) {
  const dx = Math.abs(target.column - origin.column);
  const dy = Math.abs(target.row - origin.row);
  return !unit.blinded && dx + dy > 0 && dx + dy <= reach(unit, unit.stats.range) &&
    (unit.weapon?.pattern !== "line" || !dx || !dy);
}

export function lineTiles(unit: BattleUnit, aim?: Tile, state?: BattleState): Tile[] {
  const result: Tile[] = [];
  for (const [dx, dy] of [[0,-1],[0,1],[-1,0],[1,0]]) {
    if (aim && (Math.sign(aim.column - unit.column) !== dx || Math.sign(aim.row - unit.row) !== dy)) continue;
    for (let i = 1; i <= reach(unit, unit.stats.range); i++) {
      const column = unit.column + dx * i;
      const row = unit.row + dy * i;
      if (column >= 0 && column < GRID.columns && row >= 0 && row < GRID.rows) result.push({ column, row });
      if (state && rubbleAt(state,{ column,row })) break;
    }
  }
  return result;
}

// Aim legality is separate. Even a hidden bystander takes the hit.
export function inLine(state: BattleState, user: BattleUnit, aim: Tile) {
  return lineTiles(user, aim, state).flatMap(tile => state.units.filter(unit =>
    isInBattle(unit) && unit.column === tile.column && unit.row === tile.row &&
    (state.rules.friendly_fire || unit.faction !== user.faction)));
}
