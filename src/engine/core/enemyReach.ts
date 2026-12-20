import { areaCentres, areaTiles, tilesWithin } from "./area";
import { isInBattle, type BattleState, type Tile } from "./battleState";
import { inspectionArea } from "./boardReach";
import { GRID } from "./placeUnits";

// This is potential coverage, independent of which attack the enemy will choose.
export function enemyReach(state: BattleState): Tile[] {
  const covered = new Map<number, Tile>();
  function add(tile: Tile) {
    covered.set(tile.row * GRID.columns + tile.column, tile);
  }
  for (const unit of state.units) {
    if (unit.faction !== "enemy" || !isInBattle(unit)) continue;
    const origins = [unit, ...inspectionArea(state, unit.id)!.move];
    let range = unit.stats.range;
    for (const skill of unit.skills) {
      // A zero entry is removed at the start of the next enemy phase.
      if (skill.effect.type !== "damage" || unit.cooldowns[skill.id] > 0) continue;
      if (!skill.area) {
        range = Math.max(range, skill.range);
        continue;
      }
      for (const origin of origins) {
        for (const centre of areaCentres(origin, skill)) {
          areaTiles(centre, skill.area, origin).forEach(add);
        }
      }
    }
    for (const origin of origins) {
      for (const tile of tilesWithin(origin, range)) {
        if (tile.row !== origin.row || tile.column !== origin.column) add(tile);
      }
    }
  }
  return [...covered.values()];
}
