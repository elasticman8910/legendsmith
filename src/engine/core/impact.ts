import { frontTiles, rearTiles } from "./facing";
import type { BattleUnit, ImpactExtras, Tile } from "./battleState";
import type { Skill } from "../../translate/skillRegistry";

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

type DamageEffect = Extract<Skill["effect"], { type: "damage" }>;

// Battle modifiers are already included in the displayed Defense.
export function effectiveDefense(unit: BattleUnit) {
  const defense = unit.stats.defense + Math.max(unit.fortifyBonus ?? 0, unit.aegis ?? 0);
  return unit.sunderedUntil ? Math.round(defense / 2) : defense;
}

export function effectiveResistance(unit: BattleUnit) {
  return unit.stats.resistance + Math.max(unit.sanctuary ?? 0, unit.aegis ?? 0);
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

export type Impact = ImpactExtras & {
  hit: BattleUnit; damage: number; targetHpAfter: number; defeats: boolean; friendly: boolean;
  secondDamage?: number; unshieldedDamage?: number;
};

export function extras({ stopped, burn, fireDamage }: ImpactExtras): ImpactExtras {
  return { ...(stopped && { stopped }), ...(burn && { burn }), ...(fireDamage && { fireDamage }) };
}

function magicHit(source: BattleUnit, target: BattleUnit) {
  return applyChannelPenalty(target, damageBeforeChannel(source, target, { type: "damage", magic: true, power: 0 }));
}

// Only the opening hit meets the shield or carries a charge. Neither extra hit triggers another.
function firstHit(user: BattleUnit, hit: BattleUnit, damage: number, contact: Skill["contact"]): Impact {
  const stopped = hit.elementalShield && contact === "ranged";
  const burn = hit.elementalShield && !stopped ? magicHit(hit, user) : undefined;
  const fireDamage = user.fireCharge && !stopped ? magicHit(user, hit) : undefined;
  if (stopped) damage = 0;
  const targetHpAfter = Math.max(0, hit.hp - damage - (fireDamage ?? 0));
  return { hit, damage, targetHpAfter, defeats: !targetHpAfter, friendly: hit.faction === user.faction,
    ...extras({ stopped, burn, fireDamage }) };
}

export function skillImpact(user: BattleUnit, hit: BattleUnit, effect: DamageEffect, aim: Tile = hit,
  contact?: Skill["contact"]): Impact {
  const base = Math.round(damageBeforeChannel(user, hit, effect) * (1 + rearBonus(user, hit, aim)));
  const fraction = "magic" in effect ? 1 : shieldFraction(user, hit, aim);
  const damage = applyShield(hit, base, fraction);
  const comparison = fraction < 1 ? { unshieldedDamage: applyChannelPenalty(hit, base) } : {};
  return { ...comparison, ...firstHit(user, hit, damage, contact ?? ("magic" in effect ? "ranged" : "melee")) };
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
  return { ...result, unshieldedDamage: normal.damage + (normal.secondDamage ?? 0) + (normal.fireDamage ?? 0) };
}

function strikes(attacker: BattleUnit, target: BattleUnit, secondHit: boolean, fraction: number, bonus: number):
  Impact {
  const magic = attacker.attackType === "magic";
  const strike = (base: number) => applyShield(target, Math.round(base * (1 + bonus)), fraction);
  const damage = strike(damageBeforeChannel(attacker, target, magic
    ? { type: "damage", magic: true, power: 0 } : { type: "damage", bonus: 0 }));
  const contact = attacker.weapon?.contact ?? (magic || attacker.stats.range > 1 ? "ranged" : "melee");
  const first = firstHit(attacker, target, damage, contact);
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
