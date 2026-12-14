import { isInBattle, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { attackTargets, attackUnitById, distance } from "./combat";
import { movementOptions, moveUnitById } from "./movement";

function boardOrder(a: Tile, b: Tile) {
  return a.row - b.row || a.column - b.column;
}

function aggressiveCharge(state: BattleState, enemy: BattleUnit): BattleState {
  const allies = state.units.filter(unit => unit.faction === "ally" && isInBattle(unit));
  function nearest(tile: Tile) {
    return Math.min(...allies.map(ally => distance(tile, ally)));
  }

  const moves = movementOptions(state, enemy.id);
  const origin = { column: enemy.column, row: enemy.row, steps: 0 };
  const attackFrom = [origin, ...moves]
    .filter(tile => nearest(tile) <= enemy.stats.range)
    .sort((a, b) => a.steps - b.steps || boardOrder(a, b))[0];

  if (attackFrom) {
    const ready = attackFrom.steps === 0 ? state : moveUnitById(state, enemy.id, attackFrom);
    // Stable sorting preserves the original unit order for equal HP.
    const [target] = attackTargets(ready, enemy.id).sort((a, b) => a.hp - b.hp);
    return attackUnitById(ready, enemy.id, target.id);
  }

  const currentDistance = nearest(origin);
  const closer = moves.filter(tile => nearest(tile) < currentDistance)
    .sort((a, b) => nearest(a) - nearest(b) || boardOrder(a, b))[0];
  const moved = closer ? moveUnitById(state, enemy.id, closer) : state;
  const units = moved.units.map(unit =>
    unit.id === enemy.id ? { ...unit, hasActed: true, movedFrom: null } : unit
  );
  return { ...moved, units };
}

export function nextEnemyAction(state: BattleState): BattleState {
  if (state.phase !== "enemy" || state.outcome) return state;
  const enemy = state.units.find(unit =>
    unit.faction === "enemy" && isInBattle(unit) && !unit.hasActed
  );
  return enemy ? aggressiveCharge(state, enemy) : state;
}
