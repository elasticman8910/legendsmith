import { blockedShot, rubbleAt } from "./rubble";
import { isInBattle, type BattleState, type Tile } from "./battleState";
import { inAttackRange } from "./thrust";
import { distance, previewAttack } from "./combat";
import { GRID } from "./placeUnits";
import { movementOptions, reachableTiles } from "./reachability";

export function inspectionArea(state: BattleState, unitId: string) {
  const unit = state.units.find(other => other.id === unitId);
  if (!unit || !isInBattle(unit)) return null;
  if (unit.companion?.mountOnly || unit.chill === 3) return { move: [], attack: [] };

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
      if (origins.some(origin => distance(origin, tile) === 0)) continue;
      if (!rubbleAt(state,tile) && origins.some(origin => inAttackRange(unit, origin, tile) && !blockedShot(state, origin, tile))) attack.push(tile);
    }
  }
  return { move, attack };
}

export function attackDestination(state: BattleState, enemyId: string): Tile | null {
  if (state.outcome || state.phase !== "ally") return null;
  const unit = state.units.find(other => other.id === state.selectedUnitId);
  const enemy = state.units.find(other => other.id === enemyId);
  if (!unit || unit.recklessAgain || unit.hasMoved || unit.hasAttacked || !enemy || enemy.faction !== "enemy" || !isInBattle(enemy)) {
    return null;
  }
  if (previewAttack(state, unit.id, enemyId)?.hit === enemy) return null;

  const options = movementOptions(state, unit.id)
    .filter(tile => inAttackRange(unit, tile, enemy))
    .sort((a, b) => distance(b, enemy) - distance(a, enemy)
      || a.steps - b.steps || a.row - b.row || a.column - b.column);
  let safe: Tile | null = null;
  let risky: Tile | null = null;
  for (const { column, row } of options) {
    const units = state.units.map(other => other === unit ? { ...unit, column, row } : other);
    const preview = previewAttack({ ...state, units }, unit.id, enemyId);
    if (preview?.hit === enemy) {
      if (preview.friendly) risky ??= { column, row };
      else if (preview.hits || unit.weapon?.pattern !== "line") return { column, row };
      else safe ??= { column, row };
    }
  }
  return safe ?? risky;
}
