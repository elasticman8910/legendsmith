import { enemyWeights as w } from "../../translate/enemyWeights";
import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { distance } from "./impact";
import { isInBattle } from "./resolution";
import { threats } from "./enemyExposure";
import { activeEffects } from "./status";
import { statusEffects } from "./statusEffects";

// Use the same shape and equipped variant as the engine's movement previews.
export function movesCaster(skill: Skill, user: BattleUnit) {
  const area = skill.area;
  if (!area) return false;
  if (area.shape === "path") return user.weapon?.id === area.charge_weapon;
  if (area.shape === "charged") return user.weapon?.id === "sword";
  return ["whirlwind", "blink", "rush", "pounce", "charge", "ride_through"].includes(area.shape);
}

export function role(user: BattleUnit, side: BattleUnit[]) {
  const skills = user.skills;
  if (skills.some(s => s.effect.type === "shield")) return "front";
  if (skills.some(s => ["heal", "revive", "fortify", "aegis", "lifelink"].includes(s.effect.type))) return "support";
  if (user.stats.range >= 2 || skills.some(s => s.range >= 2 && s.effect.type === "damage" && !movesCaster(s, user))) return "ranged";
  const toughness = (u: BattleUnit) => u.maxHp * (100 + u.stats.defense + u.stats.resistance);
  const standing = side.filter(u => isInBattle(u) && u.faction === user.faction);
  const stronger = standing.filter(u => toughness(u) > toughness(user)).length;
  if (stronger < standing.length / 2) return "front";
  return "striker";
}

export function positioning(user: BattleUnit, units: BattleUnit[], beat = w.engagement[0]) {
  const a = w.position;
  const side = units.filter(u => u.faction === user.faction && isInBattle(u));
  const players = units.filter(u => u.faction !== user.faction && isInBattle(u) && !u.stealth?.hidden);
  const nearest = (t: Tile) => players.length ? Math.min(...players.map(p => distance(t, p))) : 0;
  const start = nearest(user), job = role(user, side);
  const others = side.filter(u => u !== user).map(u => ({ u, job: role(u, side), gap: nearest(u) }));
  const front = Math.min(...others.filter(o => o.job === "front").map(o => o.gap));
  const heal = Math.max(0, ...user.skills.filter(s => s.effect.type === "heal").map(s => s.range));
  return (end: Tile, damaging: boolean) => {
    const gap = nearest(end);
    let share = 0;
    if (job === "front") {
      share += a.frontAdvance * (start - gap);
      share += a.escort * others.filter(o => distance(o.u, end) === 1 &&
        (o.job === "support" || o.job === "ranged")).length;
    }
    if (job === "support" || job === "ranged") {
      if (others.some(o => (o.job === "front" || o.job === "striker") && o.gap < gap)) share += a.behind;
      if (job === "ranged" && players.some(p => distance(end, p) === user.stats.range)) share += a.atRange;
      if (job === "support" && others.some(o => o.u.hp < o.u.maxHp && distance(o.u, end) <= heal)) share += a.patient;
    }
    if (!damaging || !beat.lead) {
      share += beat.advance * a.advance * (start - gap);
      if (beat.lead && job !== "front" && Number.isFinite(front)) share -= a.overextend * Math.max(0, front - gap - a.lead);
    }
    return user.maxHp * share;
  };
}

const harmful = statusEffects.filter(e => e.disposition === "harmful");
export function ailments(before: BattleUnit, after: BattleUnit, cleansing = false) {
  let score = 0;
  for (const { field } of harmful) {
    // Applying Challenge is conditional on a real threat to another unit.
    if (!after[field] || (field === "challenged" && !cleansing)) continue;
    const gained = field === "chill" || field === "bleed"
      ? Math.max(0, after[field]! - (before[field] ?? 0)) : Number(!before[field]);
    const rate = field === "silencePhases" && before.channel ? w.status.interrupt
      : field in w.status ? w.status[field as keyof typeof w.status] : w.status.other;
    score += rate * gained;
  }
  return before.maxHp * score;
}

export function hpScore(before: BattleUnit, after: BattleUnit, paid = 0) {
  const lost = before.hp - Math.min(before.maxHp, Math.max(0, after.hp)) - paid;
  const down = before.hp > 0 && after.hp <= 0;
  if (before.faction === "ally") {
    return Math.max(0, lost) * w.damage + (down ? before.maxHp * w.down : ailments(before, after));
  }
  const change = lost > 0 ? -w.friendlyDamage * lost : -w.heal * lost;
  const revived = before.downed && isInBattle(after);
  return change - paid * w.cost + before.maxHp * (revived ? w.revive : down ? -w.friendlyDown : 0);
}

export function protectedBy(before: BattleUnit, after: BattleUnit) {
  return after.faction === "enemy" && isInBattle(after) && (
    (!before.shield && after.shield) || (!before.confronting && after.confronting) ||
    (!before.elementalShield && after.elementalShield) || (!before.lifelink && after.lifelink) ||
    (after.aegis ?? 0) > (before.aegis ?? 0) || (after.fortifyBonus ?? 0) > (before.fortifyBonus ?? 0) ||
    (after.sanctuary ?? 0) > (before.sanctuary ?? 0));
}

function challengeValue(state: BattleState, target: BattleUnit, guardian: string) {
  const incoming = threats(target.id);
  return state.units.some(u => u.faction === "enemy" && u.id !== guardian && incoming(state, u) > 0)
    ? target.maxHp * w.status.challenged : 0;
}

export function changes(state: BattleState, result: BattleState, id: string, cost = 0, effect?: string, setup = w.engagement[0].setup) {
  let score = 0, damage = 0, downs = 0, left = Infinity;
  const covered: BattleUnit[] = [];
  let healedTeammate = false;
  for (const [i, before] of state.units.entries()) {
    if (before.faction === "ally" && before.stealth?.hidden) continue;
    const after = result.units[i]?.id === before.id ? result.units[i] : result.units.find(u => u.id === before.id);
    if (!after || before === after) continue;
    score += hpScore(before, after, before.id === id ? cost : 0);
    if (effect === "prayer") {
      const cleared = ailments(after, before, true);
      if (before.faction === "ally") score -= cleared + w.heal * Math.max(0, after.hp - before.hp);
      else {
        score += cleared;
        if (before.id !== id && after.hp > before.hp) healedTeammate = true;
      }
    }
    if (effect === "hex" && before.faction === "ally") {
      score += before.maxHp * w.status.other * activeEffects(before, "helpful").filter(e => !after[e.field]).length;
    }
    if (effect === "challenge" && !before.challenged && after.challenged === id) {
      score += challengeValue(state, before, id) * setup;
    }
    if (protectedBy(before, after)) covered.push(after);
    if (before.faction === "ally" && before.hp > after.hp) {
      damage += before.hp - after.hp;
      if (!after.hp) downs++;
      left = Math.min(left, after.hp);
    }
  }
  return { score, damage, downs, left, covered, healedTeammate };
}
