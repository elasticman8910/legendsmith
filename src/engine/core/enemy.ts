import { isInBattle, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { attackOptions, attackUnitById, distance } from "./combat";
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
  const positions = [origin, ...moves]
    .filter(tile => nearest(tile) <= enemy.stats.range)
    .sort((a, b) => a.steps - b.steps || boardOrder(a, b));

  for (const attackFrom of positions) {
    const ready = attackFrom.steps === 0 ? state : moveUnitById(state, enemy.id, attackFrom);
    const options = attackOptions(ready, enemy.id).filter(option => option.hit.faction === "ally");
    if (!options.length) continue;
    // Rank actual hits in unit order, even if several aims lead to the same hit.
    const [target] = allies.filter(ally => options.some(option => option.hit.id === ally.id))
      .sort((a, b) => a.hp - b.hp);
    const direct = options.find(option => option.aimed === option.hit && option.hit.id === target.id);
    const choice = direct ?? options.find(option => option.hit.id === target.id)!;
    return attackUnitById(ready, enemy.id, choice.aimed.id);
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
