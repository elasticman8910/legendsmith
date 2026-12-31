import { groupId } from "./creatures";
import { scoredTurn } from "./scoredTurn";
import { challengedBy } from "./circleEffects";
import { obstacleTarget, previewRubble } from "./rubbleAttack";
import { blockedShot } from "./rubble";
import { reach, conduct } from "./elements";
import { moveLeft } from "./ice";
import { healAlly, priestSupport } from "./enemySupport";
import { inAttackRange } from "./thrust";
import { previewSkillById, skillOptions, fortifyGroup } from "./skills";
import { shieldOnEnemyWait } from "./shield";
import { safePositions, spellAction } from "./enemyChannel";
import { beginChannel, finishUnitTurn } from "./channel";
import { chooseCast, unsafeBurn } from "./enemyArea";
import { castArea } from "./area";
import { walkingDistances } from "./reachability";
import { isInBattle, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { canStrikeIllusion, strikeIllusion, previewAttack, attackOptions, attackUnitById, distance, hitResult, pushPlan, skillImpact, dealDamage } from "./combat";
import { movementOptions, moveUnitById } from "./movement";

type Position = Tile & { steps: number };
type Candidate = Hit & {
  tile: Position;
  aimedId: string;
  direct: boolean;
  key: boolean;
  clearance: number;
  lineDamage?: number;
  hitOrder: number;
};

function boardOrder(a: Tile, b: Tile) {
  return a.row - b.row || a.column - b.column;
}

function nearest(tile: Tile, targets: BattleUnit[]) {
  return Math.min(...targets.map(target => distance(tile, target)));
}

type Hit = ReturnType<typeof hitResult>;

function totalDamage(attack: Hit) {
  return attack.damage + (attack.secondDamage ?? 0) + (attack.addedDamage ?? 0) + (attack.secondAddedDamage ?? 0) - (attack.burn ?? 0);
}

function priority(a: Hit, b: Hit) {
  return Number(b.defeats) - Number(a.defeats)
    || totalDamage(b) - totalDamage(a)
    || a.targetHpAfter - b.targetHpAfter;
}

function rank(a: Candidate, b: Candidate) {
  return (b.lineDamage ?? 0) - (a.lineDamage ?? 0) || priority(a, b)
    || b.clearance - a.clearance
    || a.tile.steps - b.tile.steps
    || boardOrder(a.tile, b.tile)
    || a.hitOrder - b.hitOrder
    || Number(b.direct) - Number(a.direct);
}

function candidates(state: BattleState, enemy: BattleUnit, positions: Position[],
  allies: BattleUnit[], keys: BattleUnit[], standingGap: number) {
  const attacks: Candidate[] = [];
  for (const tile of positions) {
    const gap = nearest(tile, allies);
    if (gap > reach(enemy, enemy.stats.range)) continue;
    // Test sight from the proposed tile without leaving a blocker at the origin.
    const attacker = { ...enemy, column: tile.column, row: tile.row };
    const units = state.units.map(unit => unit === enemy ? attacker : unit);
    const ready = { ...state, units };
    for (const { aimed, hit } of attackOptions(ready, enemy.id)) {
      if (hit.faction !== "ally") continue;
      const line = attacker.weapon?.pattern === "line" ? previewAttack(ready, enemy.id, aimed.id) : null;
      if (line?.friendly) continue;
      const strike = hitResult(attacker, hit, state.rules.second_hit, aimed, 0, undefined, ready);
      const impacts = line?.hits ?? [strike];
      if (unsafeBurn(attacker, impacts)) continue;
      const lineDamage = line && impacts.reduce((sum, hit) => sum + totalDamage(hit), 0);
      const endGap = tile.steps ? gap : standingGap;
      attacks.push({
        tile, lineDamage: lineDamage ?? undefined, aimedId: aimed.id, direct: aimed === hit, key: keys.includes(hit),
        ...strike,
        clearance: enemy.behavior === "keep_distance" ? endGap : 0,
        hitOrder: allies.indexOf(hit),
      });
    }
  }
  const preferred = attacks.filter(a => !a.hit.companion?.mountOnly);
  return (preferred.length ? preferred : attacks).sort(rank);
}

function preferredTarget(enemy: BattleUnit, allies: BattleUnit[], keys: BattleUnit[], secondHit: boolean) {
  // Stable sorting preserves unit order when the scores tie.
  if (enemy.behavior === "hunt_target" && keys.length) {
    return keys.slice().sort((a, b) => distance(enemy, a) - distance(enemy, b))[0];
  }
  return allies.map(ally => hitResult(enemy, ally, secondHit)).sort(priority)[0].hit;
}

function approach(origin: Position, moves: Position[], remaining: (tile: Tile) => number) {
  return [origin, ...moves].sort((a, b) => remaining(a) - remaining(b)
    || a.steps - b.steps || boardOrder(a, b))[0];
}

function retreat(origin: Position, moves: Position[], allies: BattleUnit[]) {
  return [origin, ...moves].sort((a, b) => nearest(b, allies) - nearest(a, allies)
    || a.steps - b.steps || boardOrder(a, b))[0];
}

function canFollowUp(state: BattleState, slayer: BattleUnit, attack: Candidate) {
  const units = state.units.map(u => u === slayer ? { ...u, ...attack.tile } : u);
  const ready = { ...state, units };
  return units.some(u => {
    if (u.faction !== slayer.faction || u.id === slayer.id || !isInBattle(u) || u.hasActed || u.hasAttacked) return false;
    return [u, ...movementOptions(ready, u.id)].some(tile => {
      if (distance(tile, attack.hit) > reach(u, u.stats.range)) return false;
      const placed = units.map(other => other === u ? { ...u, ...tile } : other);
      return attackOptions({ ...ready, units: placed }, u.id).some(option => option.hit.id === attack.hit.id);
    });
  });
}

function illusionTarget(state: BattleState, enemy: BattleUnit, positions: Position[]) {
  for (const owner of state.units) {
    const illusion = owner.illusion;
    if (!illusion || owner.faction === enemy.faction) continue;
    const tile = positions.find(p => canStrikeIllusion(state, { ...enemy, ...p }, illusion));
    if (tile) return { tile, illusion };
  }
}

function chooseAction(state: BattleState, enemy: BattleUnit) {
  const standing = state.units.filter(unit => unit.faction === "ally" && isInBattle(unit));
  const allies = standing.filter(unit => !unit.stealth?.hidden);
  const keys = allies.filter(ally => state.objectives.lose.some(goal =>
    "target_id" in goal && goal.target_id === ally.id
  ));
  const origin = { column: enemy.column, row: enemy.row, steps: 0 };
  if (!standing.length) return { tile: origin };
  if (!allies.length) {
    const closest = standing.slice().sort((a, b) => distance(enemy, a) - distance(enemy, b))[0];
    const positions = safePositions(state, enemy, [origin, ...movementOptions(state, enemy.id)]);
    const walking = walkingDistances(state, enemy, tile => distance(tile, closest) === 1);
    const tile = approach(positions[0], positions.slice(1), option => walking(option) ?? distance(option, closest));
    return obstacleTarget(state,enemy,positions,standing) ?? illusionTarget(state, enemy, positions) ?? { tile };
  }
  const alert = enemy.hp < enemy.maxHp || nearest(origin, allies) <= moveLeft(enemy) + reach(enemy, enemy.stats.range);
  const reachable = enemy.behavior === "hold_ground" && !alert ? [] : movementOptions(state, enemy.id);
  const positions = safePositions(state, enemy, [origin, ...reachable]);
  const moves = positions.filter(tile => tile.steps > 0);
  const start = positions[0];
  const canRetreat = enemy.behavior === "keep_distance" && state.rules.action_order === "free";
  const fallback = canRetreat ? retreat(start, moves, allies) : start;
  if (enemy.hasAttacked && canRetreat) return { tile: fallback };

  const attacks = enemy.hasAttacked ? [] :
    candidates(state, enemy, positions, allies, keys, nearest(fallback, allies));

  if (attacks[0]?.lineDamage !== undefined) return attacks[0];
  if (!attacks.some(a => a.defeats)) {
    const special = spellAction(state, enemy, positions);
    if (special) return special;
    if (reach(enemy, enemy.stats.range) >= 2) {
      const caster = attacks.find(a => a.hit.channel);
      if (caster) return caster;
    }
  }
  const best = attacks[0];
  const special = enemy.skills.find(s => s.sunder || "current_hp" in s.effect);
  if (best && special && !enemy.silencePhases && !Object.hasOwn(enemy.cooldowns, special.id)
    && special.effect.type === "damage") {
    const user = { ...enemy, ...best.tile };
    const impact = skillImpact(user, best.hit, special.effect, best.hit, special.contact);
    const use = !unsafeBurn(user, [impact]) && (special.sunder ? canFollowUp(state, enemy, best)
      : totalDamage(impact) > totalDamage(best));
    if (use) return { tile: best.tile, shot: special, targetId: best.hit.id };
  }
  const cast = chooseCast(state, enemy, positions, attacks);
  if (cast) return cast;
  if (attacks.length && enemy.behavior === "hunt_target" && keys.length > 0) {
    const keyAttack = attacks.find(attack => attack.key);
    if (keyAttack) return keyAttack;
    // Preserve the hunter's firing position rule when a non-key shot is available.
    const tile = approach(start, moves, option => nearest(option, keys));
    return attacks.find(attack => attack.tile === tile) ?? { tile };
  }
  if (!challengedBy(enemy) && !attacks.some(a => a.damage || a.secondDamage)) {
    const target = obstacleTarget(state,enemy,positions,allies) ?? illusionTarget(state, enemy, positions);
    if (target) return target;
  }
  if (attacks.length) return attacks[0];

  const players = allies.filter(u => !u.companion?.mountOnly);
  const target = allies.find(u => u.id === challengedBy(enemy)) ?? preferredTarget(enemy, players.length ? players : allies, keys, state.rules.second_hit);
  const walking = walkingDistances(state, enemy, tile => !blockedShot(state,tile,target) && (enemy.weapon?.pattern === "line"
    ? inAttackRange(enemy, tile, target) : distance(tile, target) <= reach(enemy, enemy.stats.range)));
  // Every legal move is connected to the origin, so either all have a route or none do.
  const tile = approach(start, moves, option => walking(option) ?? distance(option, target));
  const stance = enemy.skills.find(s => s.effect.type === "stealth" ||
    (s.effect.type === "recovery" && enemy.hp * 2 <= enemy.maxHp));
  return { tile, stance };
}

// Preserve the ordinary choice of target and standing tile. Decide after movement.
function guardAttack(state: BattleState, id: string, attack: Candidate) {
  const user = state.units.find(u => u.id === id)!;
  const bash = user.skills.find(s => s.id === "guard_bash");
  const target = attack.hit;
  if (bash?.effect.type === "damage" &&
    state.units.some(u => u !== user && u.faction === user.faction && u.role === "caster" &&
      isInBattle(u) && distance(u, target) === 1) &&
    skillOptions(state, id, bash.id).some(o => o.aimed === target) &&
    !pushPlan(state, user, target).blocked) {
    const impact = skillImpact(user, target, bash.effect, target, bash.contact);
    if (!unsafeBurn(user, [impact])) return dealDamage(state, id, target.id, impact, bash);
  }
  return attackUnitById(state, id, attack.aimedId);
}

export function nextEnemyAction(state: BattleState): BattleState {
  if (state.phase !== "enemy" || state.outcome) return state;
  const ready = (u: BattleUnit) => u.faction === "enemy" && u.chill !== 3 && isInBattle(u) && !u.hasActed;
  if (state.rules.enemy_ai === "scored") {
    // Keep the owner's board order even for newly summoned bodies. Only the
    // last body advances the clock, via the shared finishUnitTurn path.
    for (const owner of state.units) {
      if (owner.faction !== "enemy" || owner.companion || owner.creature) continue;
      const body = ready(owner) ? owner : state.units.find(u => groupId(u) === owner.id && ready(u));
      if (body) return scoredTurn(state, body);
    }
    return state;
  }
  const enemy = state.units.find(ready);
  if (!enemy) return state;

  const support = priestSupport(state, enemy);
  if (support) return finishTurn(support, enemy.id);
  const action = chooseAction(state, enemy);
  if (!("aimedId" in action && action.defeats)) {
    const healed = healAlly(state, enemy);
    if (healed) return finishTurn(healed, enemy.id);
  }
  const moved = action.tile.steps ? moveUnitById(state, enemy.id, action.tile) : state;
  if (moved.units.find(u => u.id === enemy.id)!.chill === 3) return moved;
  let result: BattleState;
  if ("rock" in action && action.rock) {
    const user = moved.units.find(u => u.id === enemy.id)!;
    result = previewRubble(moved, user, action.rock)?.result ?? moved;
  } else if ("illusion" in action && action.illusion) {
    result = strikeIllusion(moved, enemy.id, action.illusion);
  } else if ("shot" in action && action.shot && action.shot.effect.type === "damage") {
    const target = moved.units.find(u => u.id === action.targetId)!;
    const user = moved.units.find(u => u.id === enemy.id)!;
    const impact = skillImpact(user, target, action.shot.effect, target, action.shot.contact);
    conduct(moved, [impact], user, action.shot.element === "lightning");
    result = dealDamage(moved, enemy.id, target.id, impact, action.shot);
  } else if ("target" in action && action.target) {
    result = beginChannel(moved, enemy.id, action.skillId, action.target);
  } else if ("centre" in action) {
    result = castArea(moved, enemy.id, action.skillId, action.centre);
  } else if ("aimedId" in action) {
    result = guardAttack(moved, enemy.id, action);
  } else if ("stance" in action && action.stance) {
    const skill = previewSkillById(moved, enemy.id, action.stance.id, enemy.id);
    return finishTurn(skill?.result ?? moved, enemy.id);
  } else return finishTurn(moved, enemy.id);
  const attacker = result.units.find(unit => unit.id === enemy.id)!;
  if (attacker.hasActed) return result;
  // Re-evaluate after exits and defeats. Only leave a second beat for a real move.
  if (!result.outcome && isInBattle(attacker) && chooseAction(result, attacker).tile.steps) {
    return result;
  }
  return finishTurn(result, enemy.id);
}

function finishTurn(moved: BattleState, id: string): BattleState {
  let unit = moved.units.find(u => u.id === id)!;
  if (unit.hasActed) return moved;
  const support = priestSupport(moved, unit);
  if (support) return finishTurn(support, id);
  const fortify = unit.skills.find(s => s.effect.type === "fortify" && !s.effect.stat);
  if (fortify && !unit.hasAttacked && fortifyGroup(moved, unit).length > 1) {
    moved = previewSkillById(moved, id, fortify.id, id)?.result ?? moved;
    unit = moved.units.find(u => u.id === id)!;
  }
  const guarded = shieldOnEnemyWait(moved, unit);
  if (guarded !== moved) return guarded;
  const units = moved.units.map(unit =>
    unit.id === id ? { ...unit, hasActed: true, movedFrom: null } : unit
  );
  return finishUnitTurn({ ...moved, units }, id);
}
