import { inAttackRange, inLine } from "./thrust";
import { finishUnitTurn } from "./channel";
import { faceToward, frontTiles, rearTiles } from "./facing";
import { canTarget, silence, clearOnFall } from "./status";
import type { Item } from "../../translate/itemRegistry";
import type { Skill } from "../../translate/skillRegistry";
import { GRID } from "./placeUnits";
import { onBoard, resolveBattle } from "./resolution";
import { reachableTiles } from "./reachability";
import { isInBattle, waitUnit } from "./battleState";
import type { AttackEvent, BattleState, BattleUnit, Tile } from "./battleState";

export function distance(a: Tile, b: Tile) {
  return Math.abs(a.column - b.column) + Math.abs(a.row - b.row);
}

// Bresenham steps from the attacker, taking both axes on a tie.
export function shotPath(from: Tile, to: Tile): Tile[] {
  const path: Tile[] = [];
  let { column, row } = from;
  const dx = Math.abs(to.column - column);
  const dy = Math.abs(to.row - row);
  const stepX = Math.sign(to.column - column);
  const stepY = Math.sign(to.row - row);
  let error = dx - dy;
  while (column !== to.column || row !== to.row) {
    const twice = 2 * error;
    if (twice >= -dy) {
      error -= dy;
      column += stepX;
    }
    if (twice <= dx) {
      error += dx;
      row += stepY;
    }
    if (column !== to.column || row !== to.row) path.push({ column, row });
  }
  return path;
}

function hitUnit(state: BattleState, attacker: BattleUnit, aimed: BattleUnit) {
  if (!state.rules.line_of_sight || distance(attacker, aimed) === 1) return aimed;
  for (const tile of shotPath(attacker, aimed)) {
    const blocker = state.units.find(unit =>
      isInBattle(unit) && !unit.stealth?.hidden && unit.column === tile.column && unit.row === tile.row
    );
    if (blocker) return blocker;
  }
  return aimed;
}

export function attackOptions(state: BattleState, unitId: string, range?: number) {
  const attacker = state.units.find(unit => unit.id === unitId);
  if (state.outcome || !attacker || !isInBattle(attacker)) return [];
  if (attacker.channel || attacker.hasAttacked || attacker.hasActed || attacker.faction !== state.phase) return [];

  const line = range === undefined && attacker.weapon?.pattern === "line";
  const options: { aimed: BattleUnit; hit: BattleUnit }[] = [];
  for (const aimed of state.units) {
    if (aimed === attacker || !canTarget(attacker, aimed) || distance(attacker, aimed) > (range ?? attacker.stats.range)) continue;
    if (!state.rules.friendly_fire && aimed.faction === attacker.faction) continue;
    if (line && (aimed.stealth?.hidden || !inAttackRange(attacker, attacker, aimed))) continue;
    const hit = line ? aimed : hitUnit(state, attacker, aimed);
    if (!state.rules.friendly_fire && hit.faction === attacker.faction) continue;
    options.push({ aimed, hit });
  }
  return options;
}

export function attackTargets(state: BattleState, unitId: string): BattleUnit[] {
  const hits = new Set(attackOptions(state, unitId).map(option => option.hit));
  return state.units.filter(unit => unit.faction !== state.phase && hits.has(unit));
}

export function attackUnit(state: BattleState, aimedId: string): BattleState {
  if (!state.selectedUnitId) return state;
  return attackUnitById(state, state.selectedUnitId, aimedId);
}

export function previewAttack(state: BattleState, attackerId: string, aimedId: string) {
  const attacker = state.units.find(unit => unit.id === attackerId);
  if (!attacker) return null;
  const option = attackOptions(state, attackerId).find(({ aimed }) => aimed.id === aimedId);
  if (!option) return null;
  const primary = hitResult(attacker, option.hit, state.rules.second_hit, option.aimed);
  const hits = attacker.weapon?.pattern === "line"
    ? inLine(state, attacker, option.aimed).map(target => hitResult(attacker, target, state.rules.second_hit))
    : [primary];
  return { ...primary, ...(hits.length > 1 && { hits }), friendly: hits.some(h => h.friendly) };
}

type DamageEffect = Extract<Skill["effect"], { type: "damage" }>;

// Battle modifiers are already included in the displayed Defense.
export function effectiveDefense(unit: BattleUnit) {
  const defense = unit.stats.defense + (unit.fortifyBonus ?? 0);
  return unit.sunderedUntil ? Math.round(defense / 2) : defense;
}

export function effectiveResistance(unit: BattleUnit) {
  return unit.stats.resistance + (unit.sanctuary ?? 0);
}

function damageBeforeChannel(user: BattleUnit, target: BattleUnit, effect: DamageEffect): number {
  if ("amount" in effect) return effect.amount;
  if ("fraction" in effect) {
    const physical = damageBeforeChannel(user, target, { type: "damage", bonus: 0 });
    return Math.max(1, Math.round(physical * effect.fraction));
  }
  const magical = "magic" in effect;
  const value = magical ? user.stats.magic + effect.power
    : "current_hp" in effect ? Math.round(user.hp * effect.current_hp)
    : Math.max(1, user.stats.attack + effect.bonus);
  const defense = magical ? effectiveResistance(target) : effectiveDefense(target);
  const hit = Math.max(1, value - defense, Math.ceil(value / 4));
  return magical ? Math.round(hit * (effect.multiplier ?? 1)) : hit;
}

function applyChannelPenalty(target: BattleUnit, damage: number) {
  return target.channel ? Math.ceil(damage * 1.5) : damage;
}

// Intercepted shots keep the original path up to the actual hit.
function attackOrigin(user: Tile, hit: Tile, aim: Tile) {
  let source = user;
  for (const tile of shotPath(user, aim)) {
    if (distance(tile, hit) === 0) break;
    source = tile;
  }
  return source;
}

export function rearBonus(user: BattleUnit, hit: BattleUnit, aim: Tile = hit) {
  const passive = user.skills.find(s => s.effect.type === "backstab");
  if (passive?.effect.type !== "backstab") return 0;
  const source = attackOrigin(user, hit, aim);
  return rearTiles(hit).some(t => distance(t, source) === 0) ? passive.effect.bonus : 0;
}

function shieldFraction(user: Tile, hit: BattleUnit, aim: Tile) {
  if (!hit.shield) return 1;
  const source = attackOrigin(user, hit, aim);
  return frontTiles(hit).some(t => distance(t, source) === 0) ? hit.shield.fraction : 1;
}

function applyShield(target: BattleUnit, base: number, fraction: number) {
  return applyChannelPenalty(target, Math.max(1, Math.round(base * fraction)));
}

export function skillImpact(user: BattleUnit, hit: BattleUnit, effect: DamageEffect, aim: Tile = hit) {
  const base = Math.round(damageBeforeChannel(user, hit, effect) * (1 + rearBonus(user, hit, aim)));
  const fraction = "magic" in effect ? 1 : shieldFraction(user, hit, aim);
  const damage = applyShield(hit, base, fraction);
  const comparison = fraction < 1 ? { unshieldedDamage: applyChannelPenalty(hit, base) } : {};
  const targetHpAfter = Math.max(0, hit.hp - damage);
  return { ...comparison, hit, damage, targetHpAfter, defeats: !targetHpAfter, friendly: hit.faction === user.faction };
}

export function secondHitStrength(speed: number, targetSpeed: number) {
  return Math.min(1, Math.max(0, (speed - targetSpeed) / targetSpeed));
}

export function hitResult(attacker: BattleUnit, target: BattleUnit, secondHit = false, aim: Tile = target) {
  const fraction = attacker.attackType === "magic" ? 1 : shieldFraction(attacker, target, aim);
  const bonus = rearBonus(attacker, target, aim) +
    (attacker.stealth && !attacker.stealth.hidden ? attacker.stealth.bonus : 0);
  const result = strikes(attacker, target, secondHit, fraction, bonus);
  if (fraction === 1) return result;
  const normal = strikes(attacker, target, secondHit, 1, bonus);
  return { ...result, unshieldedDamage: normal.damage + (normal.secondDamage ?? 0) };
}

function strikes(attacker: BattleUnit, target: BattleUnit, secondHit: boolean, fraction: number, bonus: number):
  ReturnType<typeof skillImpact> & { secondDamage?: number } {
  const magic = attacker.attackType === "magic";
  const strike = (base: number) => applyShield(target, Math.round(base * (1 + bonus)), fraction);
  const damage = strike(damageBeforeChannel(attacker, target, magic
    ? { type: "damage", magic: true, power: 0 } : { type: "damage", bonus: 0 }));
  const hp = Math.max(0, target.hp - damage);
  const first = { hit: target, damage, targetHpAfter: hp, defeats: !hp, friendly: attacker.faction === target.faction };
  if (!secondHit || first.defeats) return first;

  const strength = secondHitStrength(attacker.exactSpeed, target.exactSpeed);
  const difference = magic ? attacker.stats.magic - effectiveResistance(target)
    : attacker.stats.attack - effectiveDefense(target);
  const base = Math.round(strength * difference);
  if (base <= 0) return first;
  const secondDamage = strike(base);
  const targetHpAfter = Math.max(0, first.targetHpAfter - secondDamage);
  return { ...first, secondDamage, targetHpAfter, defeats: targetHpAfter === 0 };
}

export function attackUnitById(state: BattleState, attackerId: string, aimedId: string): BattleState {
  const preview = previewAttack(state, attackerId, aimedId);
  if (!preview) return state;
  if (!preview.hits) return dealDamage(state, attackerId, aimedId, preview);

  // Keep ordinary attack events in impact order, but spend and resolve only once.
  let next = state;
  for (const second of [false, true]) {
    for (const result of preview.hits) {
      const damage = second ? result.secondDamage : result.damage;
      if (!damage) continue;
      const hit = next.units.find(u => u.id === result.hit.id)!;
      next = applyHit(next, attackerId, hit.id, { ...result, hit, damage, secondDamage: undefined,
        targetHpAfter: Math.max(0, hit.hp - damage) });
    }
  }
  return spendAction(next, attackerId, preview.hit);
}

export function damagedUnit(state: BattleState, hit: BattleUnit, hp: number): BattleUnit {
  const fall = hp === 0 && state.rules.defeat_rule === "downed";
  const downCount = fall ? hit.downCount - 1 : hit.downCount;
  const downed = fall && downCount > 0;
  return { ...hit, hp, downCount, downed, defeated: hp === 0 && !downed };
}

export function pushPlan(state: BattleState, user: Tile, hit: BattleUnit) {
  const column = hit.column + Math.sign(hit.column - user.column);
  const row = hit.row + Math.sign(hit.row - user.row);
  const offBoard = column < 0 || row < 0 || column >= GRID.columns || row >= GRID.rows;
  const blocked = !!hit.shield || offBoard || state.units.some(u => onBoard(u) && u.column === column && u.row === row);
  return { tile: { column, row }, blocked, offBoard };
}

export function dealDamage(state: BattleState, attackerId: string, aimedId: string,
  preview: ReturnType<typeof hitResult>, skill?: Skill): BattleState {
  const aim = state.units.find(unit => unit.id === aimedId)!;
  return spendAction(applyHit(state, attackerId, aimedId, preview, skill), attackerId, aim, skill);
}

function applyHit(state: BattleState, attackerId: string, aimedId: string,
  preview: ReturnType<typeof hitResult>, skill?: Skill): BattleState {
  const { damage, targetHpAfter, hit } = preview;
  const updated = damagedUnit(state, hit, targetHpAfter);
  if (skill?.sunder) updated.sunderedUntil = state.phase;
  const push = skill?.push && targetHpAfter > 0
    ? pushPlan(state, state.units.find(u => u.id === attackerId)!, hit) : null;
  if (push && !push.blocked) Object.assign(updated, push.tile);
  const { defeated, downCount } = updated;
  const fall = downCount !== hit.downCount;
  const event: AttackEvent = {
    type: "attack", turn: state.turn, attackerId, targetId: hit.id,
    ...(aimedId === hit.id ? {} : { aimedId }),
    ...(skill && { skill: skill.name }),
    ...(skill?.push && { pushed: !!push && !push.blocked }),
    ...(preview.secondDamage && { secondDamage: preview.secondDamage }),
    ...(fall && { downCount }),
    damage, targetHpAfter, defeated,
  };
  const units = state.units.map(unit => unit !== hit ? unit : updated);
  const log = [...state.log, event];
  if (defeated && state.rules.defeat_rule !== "fainted") {
    log.push({ type: "died", unitId: hit.id, turn: state.turn });
  }
  let damaged = clearOnFall({ ...state, units, log });
  if (skill?.silence) damaged = silence(damaged, attackerId, hit.id);
  return damaged;
}

// Attacks, skills and items share the same action slot, commitment and movement rules.
export function spendAction(state: BattleState, attackerId: string, aim: Tile, action?: Skill | Item, resolve = true): BattleState {
  const attacker = state.units.find(unit => unit.id === attackerId)!;
  const fortify = action?.effect.type === "fortify" && !action.effect.stat;
  const guard = action && "guard" in action && action.guard;
  const finished = !fortify && (!!guard || attacker.hasMoved || state.rules.action_order === "move_then_attack");
  const cooldowns = action && "cooldown" in action && action.cooldown !== undefined
    ? { ...attacker.cooldowns, [action.id]: action.cooldown } : attacker.cooldowns;
  const units = state.units.map(unit => unit === attacker
    ? { ...unit, facing: faceToward(unit, aim, unit.facing), cooldowns, hasAttacked: true, hasActed: finished, movedFrom: null,
      ...(guard && { shield: { fraction: guard, priorFacing: unit.facing } }),
      ...(unit.recovery && { recovery: undefined }),
      ...(!action && unit.stealth && { stealth: { ...unit.stealth, bonus: 0 } }) }
    : unit);
  const selectedUnitId = finished ? null : state.selectedUnitId;
  const acted = { ...state, units, selectedUnitId, undoableUnitId: null };
  const result = resolve && (!action || action.effect.type === "damage") ? resolveBattle(acted) : acted;
  if (selectedUnitId && !isInBattle(result.units.find(unit => unit.id === selectedUnitId)!)) {
    return { ...result, selectedUnitId: null };
  }
  if (!fortify && attacker.faction === "ally" && !finished && !result.outcome && reachableTiles(result, attackerId).length === 0) {
    return { ...waitUnit(result), undoableUnitId: null };
  }
  return finished ? finishUnitTurn(result) : result;
}
