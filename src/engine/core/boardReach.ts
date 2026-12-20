import { isInBattle, type BattleState, type Tile } from "./battleState";
import { distance, previewAttack } from "./combat";
import { GRID } from "./placeUnits";
import { movementOptions, reachableTiles } from "./reachability";

export function inspectionArea(state: BattleState, unitId: string) {
  const unit = state.units.find(other => other.id === unitId);
  if (!unit || !isInBattle(unit)) return null;

  // Inspect a fresh turn while keeping every unit in its current position.
  const units = state.units.map(other => other === unit
    ? { ...unit, hasMoved: false, hasAttacked: false, hasActed: false,
      stealth: unit.stealth && { ...unit.stealth, hidden: false } }
    : other);
  const phase = unit.faction === "ally" ? "ally" : "enemy";
  const move = reachableTiles({ ...state, units, phase, outcome: null }, unitId);
  const origins = [unit, ...move];
  const attack: Tile[] = [];
  for (let row = 0; row < GRID.rows; row++) {
    for (let column = 0; column < GRID.columns; column++) {
      const tile = { column, row };
      const nearest = Math.min(...origins.map(origin => distance(origin, tile)));
      if (nearest > 0 && nearest <= unit.stats.range) attack.push(tile);
    }
  }
  return { move, attack };
}

export function attackDestination(state: BattleState, enemyId: string): Tile | null {
  if (state.outcome || state.phase !== "ally") return null;
  const unit = state.units.find(other => other.id === state.selectedUnitId);
  const enemy = state.units.find(other => other.id === enemyId);
  if (!unit || unit.hasMoved || unit.hasAttacked || !enemy || enemy.faction !== "enemy" || !isInBattle(enemy)) {
    return null;
  }
  if (previewAttack(state, unit.id, enemyId)?.hit === enemy) return null;

  const options = movementOptions(state, unit.id)
    .filter(tile => distance(tile, enemy) <= unit.stats.range)
    .sort((a, b) => distance(b, enemy) - distance(a, enemy)
      || a.steps - b.steps || a.row - b.row || a.column - b.column);
  for (const { column, row } of options) {
    const units = state.units.map(other => other === unit ? { ...unit, column, row } : other);
    if (previewAttack({ ...state, units }, unit.id, enemyId)?.hit === enemy) {
      return { column, row };
    }
  }
  return null;
}
