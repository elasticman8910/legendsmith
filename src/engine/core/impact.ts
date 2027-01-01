import { steadyAim } from "./aim";
import { fury, hasHide, tamerBonus } from "./beasts";
import { bloodrage, wardStatuses } from "./hybridStrikes";
import { blocksStatus } from "./statusEffects";
import { answer, canChill, fireDefense, guarded, half } from "./runes";
import { immune, reactions, reactionFields } from "./elements";
import { withPrevention, type Prevention } from "./protection";
import { executioner, holdsFast, retaliate, withoutGuard } from "./treeCombat";
import { frontTiles, rearTiles } from "./facing";
import { isInBattle } from "./resolution";
import type { BattleState, BattleUnit, ImpactExtras, Tile } from "./battleState";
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
  const defense = unit.stats.defense + (unit.rune === "fire" ? fireDefense(unit) : 0) + Math.max(unit.fortifyBonus ?? 0, unit.aegis ?? 0);
  const cut = Math.max(unit.sunderedUntil ? 0.5 : 0, unit.pierced?.cut ?? 0);
  return Math.round(defense * (1 - cut));
}

export function effectiveResistance(unit: BattleUnit) {
  const resistance = unit.stats.resistance + Math.max(unit.sanctuary ?? 0, unit.aegis ?? 0);
  return unit.hexedUntil ? Math.round(resistance / 2) : resistance;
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

// Whether the raised shield stands in the way of a hit. Magic ignores it, which the caller decides.
export function shieldCovers(user: Tile, hit: BattleUnit, aim: Tile = hit) {
  if (!hit.shield) return false;
  const source = attackOrigin(user, hit, aim);
  return frontTiles(hit).some(t => distance(t, source) === 0);
}

function shieldFraction(user: Tile, hit: BattleUnit, aim: Tile) {
  return shieldCovers(user, hit, aim) ? hit.shield!.fraction : 1;
}

function applyShield(target: BattleUnit, base: number, fraction: number) {
  return applyChannelPenalty(target, Math.max(1, Math.round(base * fraction)));
}

export type Impact = ImpactExtras & {
  hit: BattleUnit; damage: number; targetHpAfter: number; defeats: boolean; friendly: boolean;
  prevented?: Prevention[];
  steady?: number;
  pierced?: number;
  retaliate?: number;
  edge?: number;
  swordEdge?: number;
  secondDamage?: number; unshieldedDamage?: number;
};

export function extras(hit: ImpactExtras): ImpactExtras {
  const { burn, addedDamage, secondAddedDamage, melt, burnMelt, iceDamage, secondIceDamage, chillHits } = hit;
  return { ...(hit.weakened && { weakened: hit.weakened }), ...(hit.focus && { focus: hit.focus }), ...(hit.bleedHits && { bleedHits: hit.bleedHits }), ...(hit.strikes && { strikes: hit.strikes }),
    ...(hit.shared && { shared: hit.shared }), ...(hit.sharedBack && { sharedBack: hit.sharedBack }),
    ...(hit.challenged && { challenged: true }), ...(hit.prayer && { prayer: true }),
    ...reactionFields(hit), ...(hit.warded && { warded: true }), ...(hit.silenced && { silenced: true }), ...(hit.earthDamage !== undefined && {earthDamage:hit.earthDamage}), ...(hit.cleansed && { cleansed: true, healed: hit.healed }), ...(hit.cleared && { cleared: hit.cleared }),
    ...(hit.statusOnly && { statusOnly: true }), ...(hit.holdFast && { holdFast: true }), ...(hit.burnHeld && { burnHeld: true }),
    ...(burn && { burn }), ...(addedDamage && { addedDamage }), ...(secondAddedDamage && { secondAddedDamage }),
    ...(melt && { melt }), ...(burnMelt && { burnMelt }), ...(iceDamage && { iceDamage }),
    ...(secondIceDamage && { secondIceDamage }), ...(chillHits && { chillHits }) };
}

const iceShare = (skillRules.skills.find(s => s.effect.type === "ice_illusion")?.infusion?.percent ?? 100) / 100;

function magicHit(source: BattleUnit, target: BattleUnit, bonus = 0, share = 1) {
  const base = damageBeforeChannel(source, target, { type: "damage", magic: true, power: 0 });
  const infused = Math.round(base * share);
  return outgoing(source, applyChannelPenalty(target, Math.round(infused * (1 + bonus))));
}

function outgoing(user: BattleUnit, damage: number) {
  return user.weakened && damage ? Math.max(1, Math.round(damage * (1 - user.weakened))) : damage;
}

function firstHit(user: BattleUnit, hit: BattleUnit, damage: number,
  magic: boolean, element?: Skill["element"]): Impact {
  const response = answer(user, hit, magic, magicHit);
  const halved = guarded(hit, element);
  if (halved) damage = half(damage);
  if (damage && hasHide(hit)) damage = half(damage);
  const melt = element === "fire" && damage ? (hit.chill ?? 0) * 50 : 0;
  const remaining = hit.hp - damage;
  const holdFast = holdsFast(hit, remaining);
  const targetHpAfter = holdFast ? 1 : Math.max(0, remaining);
  const bonus = retaliate(user, hit);
  return { hit, damage, targetHpAfter, defeats: !targetHpAfter, friendly: hit.faction === user.faction,
    ...response, ...(halved && { halved: element }), ...(melt && { melt }),
    ...(bonus && { retaliate: bonus }), ...(holdFast && { holdFast: true }) };
}

// Carry the effects of earlier answers into the next one, including chill and Melt.
export function orderedImpacts(user: BattleUnit, targets: BattleUnit[],
  strike: (source: BattleUnit, target: BattleUnit) => Impact) {
  return targets.map(target => {
    const result = strike(user, target);
    if (result.wardedBack) user = { ...user, ward: false };
    if (result.dazzledBack) user = { ...user, dazzled: user.dazzled ?? 1 };
    if (result.chilledBack) user = { ...user, chill: Math.min(3, (user.chill ?? 0) + 1) };
    if (result.burn) user = { ...user, ...(result.burnMelt && { chill: undefined }), hp: result.burnHeld ? 1 : user.hp - result.burn,
      holdFastUsed: result.burnHeld || user.holdFastUsed };
    return result;
  });
}

function immuneHit(user: BattleUnit, hit: BattleUnit): Impact {
  return { hit, damage: 0, targetHpAfter: hit.hp, friendly: hit.faction === user.faction,
    defeats: false, immune: true };
}

export function skillImpact(user: BattleUnit, hit: BattleUnit, effect: DamageEffect, aim: Tile = hit,
  _contact?: Skill["contact"], element?: Skill["element"], breakGuard = false, edge = 0, strike = 0): Impact {
  return withPrevention(user, hit, (source, target) =>
    skillStrike(source, target, effect, aim, element, breakGuard, edge, strike));
}

function skillStrike(user: BattleUnit, hit: BattleUnit, effect: DamageEffect, aim: Tile,
  element?: Skill["element"], breakGuard = false, edge = 0, strike = 0): Impact {
  if (immune(hit, element)) return immuneHit(user, hit);
  const defense = breakGuard ? withoutGuard(hit) : hit;
  const bonus = rearBonus(user, hit, aim) + retaliate(user, hit) + edge + strike + executioner(user, hit) + tamerBonus(user, hit) + fury(user) + bloodrage(user) / 100;
  const raw = damageBeforeChannel(user, defense, effect);
  const base = Math.round(raw * (1 + bonus));
  const fraction = "magic" in effect ? 1 : shieldFraction(user, defense, aim);
  const fire = element === "fire";
  const melt = fire ? (hit.chill ?? 0) / 2 : 0;
  const damage = outgoing(user, applyShield(hit, edge ? Math.round(raw * (1 + bonus + melt)) : Math.round(base * (1 + melt)), fraction));
  const comparison = fraction < 1 ? { unshieldedDamage: applyChannelPenalty(hit, base) } : {};
  const warded = hit.ward && "magic" in effect && damage > 0;
  const impact = firstHit(user, hit, warded ? half(damage) : damage, "magic" in effect, element);
  if (warded) impact.warded = true;
  return reactions({ ...(edge && { edge }), ...comparison, ...impact }, element, true);
}

export function secondHitStrength(speed: number, targetSpeed: number) {
  return Math.min(1, Math.max(0, (speed - targetSpeed) / targetSpeed));
}

export function hitResult(attacker: BattleUnit, target: BattleUnit, secondHit = false, aim: Tile = target, strikeBonus = 0,
  pierce?: Skill["pierce"], state?: BattleState, scale = 1) {
  const pack = attacker.skills.find(s => s.effect.type === "pack_tactics")?.effect;
  const bonus = pack?.type === "pack_tactics" && state?.units.some(u => u.faction === attacker.faction &&
    u.id !== attacker.id && isInBattle(u) && distance(u, attacker) === 1 &&
    u.skills.some(s => s.effect.type === pack.type)) ? pack.bonus : 0;
  const hit = withPrevention(attacker, target, (source, victim) =>
    ordinary(source, victim, secondHit, aim, strikeBonus + bonus, pierce, scale));
  if (bonus) hit.packBonus = bonus;
  return hit;
}

function ordinary(attacker: BattleUnit, target: BattleUnit, secondHit: boolean, aim: Tile, strikeBonus: number, pierce: Skill["pierce"], scale: number): Impact {
  const element = (attacker.creature ?? attacker.form)?.element ?? (attacker.attackType === "magic" ? attacker.imbue : undefined) ??
    (attacker.iced && attacker.attackType === "magic" ? "ice" : undefined);
  if (immune(target, element)) return { ...immuneHit(attacker, target), ...(attacker.imbue && { imbue: attacker.imbue, imbuedStaff: true as const }) };
  const fraction = attacker.attackType === "magic" ? 1 : shieldFraction(attacker, target, aim);
  const edge = attacker.edge?.weapon;
  const mountedBonus = target.mounted && attacker.weapon?.pattern === "line" ? 0.5 : 0;
  const steady = steadyAim(attacker);
  const bonus = (steady ?? 0) + mountedBonus + strikeBonus + tamerBonus(attacker, target) + fury(attacker) + bloodrage(attacker) / 100 + (edge ?? 0) + rearBonus(attacker, target, aim) + retaliate(attacker, target) +
    (attacker.stealth && !attacker.stealth.hidden ? attacker.stealth.bonus : 0);
  const result = reactions(strikes(attacker, target, secondHit, fraction, bonus, element, pierce, scale), element ?? attacker.imbue, attacker.imbue === "lightning");
  const icedStaff = attacker.iced && attacker.attackType === "magic";
  if (icedStaff || (attacker.imbue === "ice" && !result.immuneBonus)) {
    const secondIce = attacker.attackType === "magic" ? result.secondDamage : result.secondAddedDamage;
    if (blocksStatus(target, "chill")) result.blockedStatus = "Chill";
    else if (canChill(target)) result.chillHits = secondIce ? 2 : 1;
  }
  const venom = attacker.skills.find(s => s.effect.type === "venom")?.effect;
  if (venom?.type === "venom" && result.damage && !result.defeats) {
    if (target.ward) result.warded = true;
    if (!target.ward || result.secondDamage) result.weakened = venom.fraction;
  }
  wardStatuses(result, true);
  if (steady !== undefined) result.steady = steady;
  if (edge) result.edge = edge;
  if (fraction === 1) return result;
  const normal = strikes(attacker, target, secondHit, 1, bonus, element, pierce, scale);
  return { ...result, unshieldedDamage: normal.damage + (normal.secondDamage ?? 0) + (normal.addedDamage ?? 0) + (normal.secondAddedDamage ?? 0)
    + (normal.iceDamage ?? 0) + (normal.secondIceDamage ?? 0) };
}

function strikes(attacker: BattleUnit, target: BattleUnit, secondHit: boolean, fraction: number,
  bonus: number, element?: Skill["element"], pierce?: Skill["pierce"], scale = 1): Impact {
  const magic = attacker.attackType === "magic";
  const imbue = attacker.imbue;
  const fireBonus = imbue === "fire" ? 0.5 : 0;
  const strike = (base: number, melt = 0, hp = target.hp) => {
    const boost = bonus + executioner(attacker, target, hp);
    const damage = applyShield(target, magic && fireBonus
      ? Math.round(base * (1 + boost + fireBonus + melt))
      : Math.round(Math.round(base * (1 + melt)) * (1 + boost)), fraction);
    return outgoing(attacker, scale === 1 ? damage : Math.max(1, Math.round(damage * scale)));
  };
  // Keep the actual target for ward consumption, protection and event identity.
  function defenseAt(hit: number): BattleUnit {
    if (!pierce || (hit === 1 && target.ward)) return target;
    const stacks = hit - Number(!!target.ward);
    const cut = Math.min(pierce.cap, (target.pierced?.cut ?? 0) + stacks * pierce.cut);
    return { ...target, pierced: { cut, until: attacker.faction === "ally" ? "ally" : "enemy" } };
  }
  const opening = defenseAt(1);
  const raw = damageBeforeChannel(attacker, opening, magic
    ? { type: "damage", magic: true, power: 0 } : { type: "damage", bonus: 0 });
  const first = firstHit(attacker, target, strike(raw, element === "fire" ? (target.chill ?? 0) / 2 : 0),
    magic, element);
  if (pierce && target.ward) first.warded = true;
  if (opening !== target) first.pierced = opening.pierced!.cut;
  if (imbue) {
    first.imbue = imbue;
    if (magic) first.imbuedStaff = true;
  }
  const extra = !magic && (imbue ?? (attacker.iced ? "ice" : undefined));
  if (extra) {
    if (immune(target, extra)) {
      if (imbue) first.immuneBonus = true;
      else first.immuneIce = true;
    } else {
      const melt = extra === "fire" ? (target.chill ?? 0) / 2 : 0;
      if (melt) first.melt = melt * 100;
      let added = magicHit(attacker, target, bonus + melt + fireBonus, imbue ? 1 : iceShare);
      if (guarded(target, extra)) {
        first.halved = extra;
        added = half(added);
      }
      if (imbue) first.addedDamage = added;
      else first.iceDamage = added;
      const remaining = first.targetHpAfter - added;
      if (holdsFast(target, remaining)) first.holdFast = true;
      first.targetHpAfter = first.holdFast ? 1 : Math.max(0, remaining);
      first.defeats = !first.targetHpAfter;
    }
  }
  const linkedSurvival = target.lifelink && target.hp > Math.ceil(first.damage / 2) + Math.ceil((first.iceDamage ?? first.addedDamage ?? 0) / 2);
  if (!secondHit || (first.defeats && !linkedSurvival)) return first;

  const strength = secondHitStrength(attacker.exactSpeed, target.exactSpeed);
  const follow = defenseAt(2);
  const difference = magic ? attacker.stats.magic - effectiveResistance(target)
    : attacker.stats.attack - effectiveDefense(follow);
  const base = Math.round(strength * difference);
  if (base <= 0) return first;
  if (follow !== target) first.pierced = follow.pierced!.cut;
  const stillHalved = first.halved && (!first.answered || target.gear?.armor?.element === first.halved);
  const followUp = strike(base, 0, first.targetHpAfter);
  const stalwart = target.skills.some(s => s.effect.type === "stalwart");
  const followDamage = stillHalved && magic ? half(followUp) : followUp;
  const secondDamage = stalwart ? half(followDamage) : followDamage;
  if (first.addedDamage || first.iceDamage) {
    const scaled = Math.round(strength * (attacker.stats.magic - effectiveResistance(target)));
    const amount = imbue ? scaled : Math.round(scaled * iceShare);
    if (amount > 0) {
      const applied = outgoing(attacker, applyChannelPenalty(target, Math.round(amount * (1 + bonus + fireBonus))));
      const extra = stillHalved ? half(applied) : applied;
      const added = stalwart ? half(extra) : extra;
      if (imbue) first.secondAddedDamage = added;
      else first.secondIceDamage = added;
    }
  }
  const remaining = first.targetHpAfter - secondDamage - (first.secondIceDamage ?? first.secondAddedDamage ?? 0);
  const saved = !first.holdFast && holdsFast(target, remaining);
  const targetHpAfter = saved ? 1 : Math.max(0, remaining);
  if (saved) first.holdFast = true;
  return { ...first, secondDamage, targetHpAfter, defeats: targetHpAfter === 0 };
}
