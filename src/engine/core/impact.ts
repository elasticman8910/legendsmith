import { immune, reactions, reactionFields } from "./elements";
import { withPrevention, type Prevention } from "./protection";
import { holdsFast, retaliate, withoutGuard } from "./treeCombat";
import { frontTiles, rearTiles } from "./facing";
import type { BattleUnit, ImpactExtras, Tile } from "./battleState";
import { skillRules, type Skill } from "../../translate/skillRegistry";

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
  prevented?: Prevention[];
  retaliate?: number;
  edge?: number;
  swordEdge?: number;
  secondDamage?: number; unshieldedDamage?: number;
};

export function extras(hit: ImpactExtras): ImpactExtras {
  const { stopped, burn, fireDamage, melt, burnMelt, iceDamage, secondIceDamage, chillHits } = hit;
  return { ...reactionFields(hit), ...(hit.cleansed && { cleansed: true, healed: hit.healed }), ...(hit.cleared && { cleared: hit.cleared }),
    ...(hit.statusOnly && { statusOnly: true }), ...(hit.holdFast && { holdFast: true }), ...(hit.burnHeld && { burnHeld: true }),
    ...(stopped && { stopped }), ...(burn && { burn }), ...(fireDamage && { fireDamage }),
    ...(melt && { melt }), ...(burnMelt && { burnMelt }), ...(iceDamage && { iceDamage }),
    ...(secondIceDamage && { secondIceDamage }), ...(chillHits && { chillHits }) };
}

function infusionShare(effect: "ice_illusion" | "elemental_shield") {
  const infusion = skillRules.skills.find(s => s.effect.type === effect)?.infusion;
  return (infusion?.percent ?? 100) / 100;
}

const iceShare = infusionShare("ice_illusion");
const fireShare = infusionShare("elemental_shield");

function magicHit(source: BattleUnit, target: BattleUnit, bonus = 0, share = 1) {
  const base = damageBeforeChannel(source, target, { type: "damage", magic: true, power: 0 });
  const infused = Math.round(base * share);
  return applyChannelPenalty(target, Math.round(infused * (1 + bonus)));
}

// The first Fire component spends all stacks. A stopped hit spends none.
function firstHit(user: BattleUnit, hit: BattleUnit, damage: number, contact: Skill["contact"], fire = false): Impact {
  const stopped = hit.elementalShield && contact === "ranged";
  const retaliates = hit.elementalShield && !stopped && !immune(user, "fire");
  const burnMelt = retaliates ? (user.chill ?? 0) * 50 : 0;
  const burn = retaliates ? magicHit(hit, user, burnMelt / 100) : undefined;
  const immuneFire = user.fireCharge && !stopped && immune(hit, "fire");
  const melt = !immuneFire && !stopped && (fire || user.fireCharge) ? (hit.chill ?? 0) * 50 : 0;
  const fireDamage = user.fireCharge && !stopped && !immuneFire ? magicHit(user, hit, fire ? 0 : melt / 100, fireShare) : undefined;
  if (stopped) damage = 0;
  const remaining = hit.hp - damage - (fireDamage ?? 0);
  const holdFast = holdsFast(hit, remaining);
  const targetHpAfter = holdFast ? 1 : Math.max(0, remaining);
  const bonus = retaliate(user, hit);
  return { hit, damage, targetHpAfter, defeats: !targetHpAfter, friendly: hit.faction === user.faction,
    ...(burn && user.dazzled && { burnBlinds: true }),
    ...(immuneFire && { immuneFire: true }),
    ...(bonus && { retaliate: bonus }), ...(holdFast && { holdFast: true }),
    ...(burn && holdsFast(user, user.hp - burn) && { burnHeld: true }),
    ...extras({ stopped, burn, fireDamage, melt, burnMelt }) };
}

// Several shields may retaliate against one attack. Only the first can melt the attacker.
export function orderedImpacts(user: BattleUnit, targets: BattleUnit[],
  strike: (source: BattleUnit, target: BattleUnit) => Impact) {
  return targets.map(target => {
    const result = strike(user, target);
    if (result.burn) user = { ...user, chill: undefined, hp: result.burnHeld ? 1 : user.hp - result.burn,
      holdFastUsed: result.burnHeld || user.holdFastUsed };
    return result;
  });
}

function immuneHit(user: BattleUnit, hit: BattleUnit): Impact {
  return { hit, damage: 0, targetHpAfter: hit.hp, friendly: hit.faction === user.faction,
    defeats: false, immune: true };
}

export function skillImpact(user: BattleUnit, hit: BattleUnit, effect: DamageEffect, aim: Tile = hit,
  contact?: Skill["contact"], element?: Skill["element"], breakGuard = false, edge = 0): Impact {
  return withPrevention(user, hit, (source, target) =>
    skillStrike(source, target, effect, aim, contact, element, breakGuard, edge));
}

function skillStrike(user: BattleUnit, hit: BattleUnit, effect: DamageEffect, aim: Tile,
  contact?: Skill["contact"], element?: Skill["element"], breakGuard = false, edge = 0): Impact {
  if (immune(hit, element)) return immuneHit(user, hit);
  const defense = breakGuard ? withoutGuard(hit) : hit;
  const bonus = rearBonus(user, hit, aim) + retaliate(user, hit) + edge;
  const raw = damageBeforeChannel(user, defense, effect);
  const base = Math.round(raw * (1 + bonus));
  const fraction = "magic" in effect ? 1 : shieldFraction(user, defense, aim);
  const fire = element === "fire";
  const melt = fire ? (hit.chill ?? 0) / 2 : 0;
  const damage = applyShield(hit, edge ? Math.round(raw * (1 + bonus + melt)) : Math.round(base * (1 + melt)), fraction);
  const comparison = fraction < 1 ? { unshieldedDamage: applyChannelPenalty(hit, base) } : {};
  const impact = firstHit(user, hit, damage, contact ?? ("magic" in effect ? "ranged" : "melee"), fire);
  return reactions({ ...(edge && { edge }), ...comparison, ...impact }, element, true);
}

export function secondHitStrength(speed: number, targetSpeed: number) {
  return Math.min(1, Math.max(0, (speed - targetSpeed) / targetSpeed));
}

export function hitResult(attacker: BattleUnit, target: BattleUnit, secondHit = false, aim: Tile = target) {
  return withPrevention(attacker, target, (source, hit) => ordinary(source, hit, secondHit, aim));
}

function ordinary(attacker: BattleUnit, target: BattleUnit, secondHit: boolean, aim: Tile): Impact {
  const element = (attacker.creature ?? attacker.form)?.element ??
    (attacker.iced && attacker.attackType === "magic" ? "ice" : undefined);
  if (immune(target, element)) return immuneHit(attacker, target);
  const fraction = attacker.attackType === "magic" ? 1 : shieldFraction(attacker, target, aim);
  const edge = attacker.edge?.weapon;
  const bonus = (edge ?? 0) + rearBonus(attacker, target, aim) + retaliate(attacker, target) +
    (attacker.stealth && !attacker.stealth.hidden ? attacker.stealth.bonus : 0);
  const result = reactions(strikes(attacker, target, secondHit, fraction, bonus), element);
  if (edge) result.edge = edge;
  if (fraction === 1) return result;
  const normal = strikes(attacker, target, secondHit, 1, bonus);
  return { ...result, unshieldedDamage: normal.damage + (normal.secondDamage ?? 0) + (normal.fireDamage ?? 0)
    + (normal.iceDamage ?? 0) + (normal.secondIceDamage ?? 0) };
}

function strikes(attacker: BattleUnit, target: BattleUnit, secondHit: boolean, fraction: number, bonus: number):
  Impact {
  const magic = attacker.attackType === "magic";
  const strike = (base: number) => applyShield(target, Math.round(base * (1 + bonus)), fraction);
  const fire = (attacker.creature ?? attacker.form)?.element === "fire";
  const melt = fire && !target.elementalShield ? (target.chill ?? 0) / 2 : 0;
  const raw = damageBeforeChannel(attacker, target, magic
    ? { type: "damage", magic: true, power: 0 } : { type: "damage", bonus: 0 });
  const damage = strike(Math.round(raw * (1 + melt)));
  const contact = attacker.weapon?.contact ?? (magic || attacker.stats.range > 1 ? "ranged" : "melee");
  const first = firstHit(attacker, target, damage, contact, fire);
  if (attacker.iced && !first.stopped) {
    if (immune(target, "ice")) first.immuneIce = true;
    else if (magic) first.chillHits = 1;
    else {
      first.iceDamage = magicHit(attacker, target, bonus, iceShare);
      const remaining = first.targetHpAfter - first.iceDamage;
      if (!first.holdFast && holdsFast(target, remaining)) first.holdFast = true;
      first.targetHpAfter = first.holdFast ? 1 : Math.max(0, remaining);
      first.defeats = !first.targetHpAfter;
    }
  }
  if (!secondHit || first.defeats) return first;

  const strength = secondHitStrength(attacker.exactSpeed, target.exactSpeed);
  const difference = magic ? attacker.stats.magic - effectiveResistance(target)
    : attacker.stats.attack - effectiveDefense(target);
  const base = Math.round(strength * difference);
  if (base <= 0) return first;
  const secondMelt = fire && first.stopped ? (target.chill ?? 0) / 2 : 0;
  if (secondMelt) first.melt = secondMelt * 100;
  const secondDamage = strike(Math.round(base * (1 + secondMelt)));
  if (attacker.iced && magic) first.chillHits = (first.chillHits ?? 0) + 1;
  if (first.iceDamage) {
    const scaled = Math.round(strength * (attacker.stats.magic - effectiveResistance(target)));
    const ice = Math.round(scaled * iceShare);
    if (ice > 0) first.secondIceDamage = applyChannelPenalty(target, Math.round(ice * (1 + bonus)));
  }
  const remaining = first.targetHpAfter - secondDamage - (first.secondIceDamage ?? 0);
  const saved = !first.holdFast && holdsFast(target, remaining);
  const targetHpAfter = saved ? 1 : Math.max(0, remaining);
  if (saved) first.holdFast = true;
  return { ...first, secondDamage, targetHpAfter, defeats: targetHpAfter === 0 };
}
