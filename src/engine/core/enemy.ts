import { isInBattle, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { attackOptions, attackUnitById, distance, previewAttack } from "./combat";
import { movementOptions, moveUnitById } from "./movement";

type Position = Tile & { steps: number };
type Candidate = {
  tile: Position;
  aimedId: string;
  direct: boolean;
  defeats: boolean;
  key: boolean;
  damage: number;
  hpAfter: number;
  clearance: number;
  hitOrder: number;
};

function boardOrder(a: Tile, b: Tile) {
  return a.row - b.row || a.column - b.column;
}

function nearest(tile: Tile, targets: BattleUnit[]) {
  return Math.min(...targets.map(target => distance(tile, target)));
}

function rank(a: Candidate, b: Candidate) {
  return Number(b.defeats) - Number(a.defeats)
    || Number(b.key) - Number(a.key)
    || b.damage - a.damage
    || a.hpAfter - b.hpAfter
    || b.clearance - a.clearance
    || a.tile.steps - b.tile.steps
    || boardOrder(a.tile, b.tile)
    || a.hitOrder - b.hitOrder
    || Number(b.direct) - Number(a.direct);
}

function candidates(state: BattleState, enemy: BattleUnit, positions: Position[],
  allies: BattleUnit[], keys: BattleUnit[]) {
  const attacks: Candidate[] = [];
  for (const tile of positions) {
    const gap = nearest(tile, allies);
    if (gap > enemy.stats.range) continue;
    // Test sight from the proposed tile without leaving a blocker at the origin.
    const units = state.units.map(unit => unit === enemy
      ? { ...enemy, column: tile.column, row: tile.row } : unit);
    const ready = { ...state, units };
    for (const { aimed, hit } of attackOptions(ready, enemy.id)) {
      if (hit.faction !== "ally") continue;
      const preview = previewAttack(ready, enemy.id, aimed.id)!;
      attacks.push({
        tile, aimedId: aimed.id, direct: aimed === hit, key: keys.includes(hit),
        defeats: preview.defeats, damage: preview.damage, hpAfter: preview.targetHpAfter,
        clearance: enemy.behavior === "keep_distance" ? gap : 0,
        hitOrder: allies.indexOf(hit),
      });
    }
  }
  return attacks.sort(rank);
}

function approach(origin: Position, moves: Position[], targets: BattleUnit[], hunting: boolean) {
  const current = nearest(origin, targets);
  const closer = moves.filter(tile => nearest(tile, targets) < current);
  return closer.sort((a, b) => nearest(a, targets) - nearest(b, targets)
    || (hunting ? a.steps - b.steps : 0) || boardOrder(a, b))[0] ?? origin;
}

function chooseAction(state: BattleState, enemy: BattleUnit) {
  const allies = state.units.filter(unit => unit.faction === "ally" && isInBattle(unit));
  const keys = allies.filter(ally => state.objectives.lose.some(goal =>
    "target_id" in goal && goal.target_id === ally.id
  ));
  const origin = { column: enemy.column, row: enemy.row, steps: 0 };
  const alert = enemy.hp < enemy.maxHp || nearest(origin, allies) <= enemy.stats.move + enemy.stats.range;
  const moves = enemy.behavior === "hold_ground" && !alert ? [] : movementOptions(state, enemy.id);
  const attacks = candidates(state, enemy, [origin, ...moves], allies, keys);

  if (enemy.behavior === "hunt_target" && keys.length > 0) {
    const keyAttack = attacks.find(attack => attack.key);
    if (keyAttack) return keyAttack;
    const tile = approach(origin, moves, keys, true);
    return attacks.find(attack => attack.tile === tile) ?? { tile };
  }
  return attacks[0] ?? { tile: approach(origin, moves, allies, false) };
}

export function nextEnemyAction(state: BattleState): BattleState {
  if (state.phase !== "enemy" || state.outcome) return state;
  const enemy = state.units.find(unit =>
    unit.faction === "enemy" && isInBattle(unit) && !unit.hasActed
  );
  if (!enemy) return state;

  const action = chooseAction(state, enemy);
  const moved = action.tile.steps ? moveUnitById(state, enemy.id, action.tile) : state;
  if ("aimedId" in action) return attackUnitById(moved, enemy.id, action.aimedId);

  const units = moved.units.map(unit =>
    unit.id === enemy.id ? { ...unit, hasActed: true, movedFrom: null } : unit
  );
  return { ...moved, units };
}
