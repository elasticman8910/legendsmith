import { blockedShot, rubbleAt } from "./rubble";
import { reach } from "./elements";
import { areaCentres, areaTiles, tilesWithin } from "./area";
import { isInBattle, type BattleState, type Tile } from "./battleState";
import { inspectionArea } from "./boardReach";
import { inAttackRange } from "./thrust";
import { GRID } from "./placeUnits";

// This is potential coverage, independent of which attack the enemy will choose.
export function enemyReach(state: BattleState): Tile[] {
  const covered = new Map<number, Tile>();
  function add(tile: Tile) {
    if (rubbleAt(state, tile)) return;
    covered.set(tile.row * GRID.columns + tile.column, tile);
  }
  for (const unit of state.units) {
    if (unit.faction !== "enemy" || unit.chill === 3 || !isInBattle(unit)) continue;
    const origins = [unit, ...inspectionArea(state, unit.id)!.move];
    let range = 0;
    for (const skill of unit.skills) {
      // A zero entry is removed at the start of the next enemy phase.
      if (skill.effect.type !== "damage" || unit.cooldowns[skill.id] > 0) continue;
      if (!skill.area) {
        if (!unit.blinded) range = Math.max(range, reach(unit, skill.range));
        continue;
      }
      for (const origin of origins) {
        const caster = { ...origin, weapon: unit.weapon, dazzled: unit.dazzled };
        for (const centre of areaCentres(caster, skill)) {
          areaTiles(centre, skill.area, caster, undefined, state.units, state.rubble).forEach(add);
        }
      }
    }
    for (const origin of origins) {
      for (const tile of tilesWithin(origin, Math.max(range, unit.stats.range))) {
        const gap = Math.abs(tile.row - origin.row) + Math.abs(tile.column - origin.column);
        if (!blockedShot(state, origin, tile) && ((gap && gap <= range) || inAttackRange(unit, origin, tile))) add(tile);
      }
    }
  }
  return [...covered.values()];
}
