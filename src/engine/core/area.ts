import { previewBlink, previewRush, pureAim, spinTiles } from "./pureStrikes";
import { leaps, previewPounce } from "./pounce";
import { previewRideThrough, rideImpact, rideStops } from "./rideThrough";
import { chargeDescription, chargeDirections, chargeImpact, previewCharge } from "./charge";
import { rangerAim, rangerHits, rangerTiles, stepBack } from "./ranger";
import { lineArea } from "./lineArea";
import { wallStrike, wallHit, wallTarget, wallTiles } from "./wall";
import { areaGround, type Rubble } from "./rubble";
import { blocksStatus } from "./statusEffects";
import { canChill } from "./runes";
import { conduct } from "./elements";
import { cleanse, purification } from "./purify";
import { spellPayment } from "./creatures";
import { iceOnRoute, breakIllusions, canUseAction } from "./ice";
import { faceToward, frontTiles, type Facing } from "./facing";
import { beginChannel, finishSacrifice } from "./channel";
import { wardStatuses } from "./hybridStrikes";
import { canTarget, clearOnFall, silence } from "./status";
import { resolveBattle } from "./resolution";
import type { Skill } from "../../translate/skillRegistry";
import { isInBattle, type BattleState, type BattleUnit, type CastEvent, type Tile } from "./battleState";
import { pathPlan, ray, type PathPlan } from "./spellstrike";
import { splitHits } from "./lifelink";
import { extras, hitResult, orderedImpacts, type Impact } from "./impact";
import { damagedUnit, attackSource, struckUnit, afterImpacts, distance, skillImpact, spendAction } from "./combat";
import { GRID } from "./placeUnits";

export type Area = NonNullable<Skill["area"]>;

type Origin = Tile & Pick<BattleUnit, "weapon" | "dazzled">;

function shortCross(area?: Area, weapon?: BattleUnit["weapon"], dazzled?: number) {
  // Legacy casters without a loadout keep the full spell.
  return area?.shape === "cross" && area.staff_reach && (dazzled || (weapon && weapon.id !== "staff"));
}

export function adjacentAim(area: Area, weapon?: BattleUnit["weapon"], dazzled?: number) {
  if (area.shape === "wall" && (!area.strike || wallStrike(area,weapon))) return true;
  if (area.shape === "line" || dazzled) return true;
  if (area.shape === "square") return area.staff_reach && weapon?.id !== "staff";
  if (area.shape === "spike") return !area.staff_reach || weapon?.id !== "staff";
  return area.shape === "front" || shortCross(area, weapon);
}

export function crossReach(skill: Skill, weapon?: BattleUnit["weapon"], dazzled?: number) {
  if (skill.area?.shape !== "cross" || !skill.area.staff_reach || !weapon) return;
  return shortCross(skill.area, weapon, dazzled) ? "adjacent squares" : "range " + skill.range;
}

export function skillDescription(skill: Skill, weapon?: BattleUnit["weapon"], dazzled?: number, onFoot = false) {
  if (skill.area?.shape === "whirlwind" && (weapon?.id === "sword" || weapon?.id === "lance")) return skill.area[weapon.id].description;
  if (skill.area?.shape === "charge" || skill.area?.shape === "ride_through") return chargeDescription(skill, weapon?.id, onFoot);
  if (skill.area && "forms" in skill.area && (weapon?.id === "daggers" || weapon?.id === "sword")) return skill.area.forms[weapon.id].description;
  if (skill.area?.shape === "wall" && skill.area.strike && skill.area.strike.weapon === weapon?.id) return skill.area.strike.description;
  if (skill.area?.shape === "smite" && weapon?.attack_type === "magic") return skill.area.staff_description;
  const reach = crossReach(skill, weapon, dazzled);
  return reach ? skill.description.replace("range " + skill.range, reach) : skill.description;
}

export function areaCentres(user: Origin, skill: Skill, state?: BattleState) {
  const area = skill.area;
  if (area?.shape === "blink" || area?.shape === "rush" || area?.shape === "whirlwind") {
    const actor = state?.units.find(u => isInBattle(u) && !distance(user, u));
    return actor && state ? tilesWithin(user, skill.range).filter(t => pureAim(state, actor, skill, t)) : [];
  }
  if (area?.shape === "pounce") {
    const actor = state?.units.find(u => isInBattle(u) && !distance(user, u));
    return actor && state ? leaps(state, actor).map(l => l.stop) : [];
  }
  if (area?.shape === "charge" || area?.shape === "ride_through") {
    const rider = state?.units.find(u => isInBattle(u) && !distance(user, u));
    if (!state || !rider) return [];
    return area.shape === "ride_through" ? rideStops(state, rider, skill) : chargeDirections(state, rider, skill);
  }
  if (area && "forms" in area) return tilesWithin(user, skill.range).filter(t => rangerAim(user, area, t, state));
  if (state && wallStrike(skill.area, user.weapon)) {
    const caster = state.units.find(u => isInBattle(u) && !distance(user, u));
    return caster ? tilesWithin(user,1).filter(t => wallTarget(state,caster,t)) : [];
  }
  if (user.dazzled && skill.range) return tilesWithin(user, 1).filter(t => distance(user, t) === 1);
  if (skill.area?.shape === "smite") return tilesWithin(user, 2).filter(t =>
    Math.max(Math.abs(t.column - user.column), Math.abs(t.row - user.row)) === 1);
  if (skill.area?.shape === "path") {
    return tilesWithin(user, skill.range * 2).filter(t => ray(user, t, skill.range).length);
  }
  const tiles = tilesWithin(user, skill.range);
  if (skill.area && adjacentAim(skill.area, user.weapon)) {
    return tiles.filter(t => distance(t, user) === 1);
  }
  return tiles;
}

export function areaTiles(centre: Tile, area: Area, user?: Origin, direction?: Facing, units: BattleUnit[] = [], rubble?: Rubble[]) {
  if (area.shape === "whirlwind") return spinTiles(centre, user?.weapon?.id);
  if (area.shape === "rush" || area.shape === "blink") return [];
  if (area.shape === "pounce" || area.shape === "charge" || area.shape === "ride_through") return [];
  if ("forms" in area) return user ? rangerTiles(user, area, centre, units, rubble) : [];
  if (area.shape === "wall") return user ? wallTiles(user, centre, area) : [];
  if (area.shape === "line" || area.shape === "smite") {
    return user ? lineArea(user, centre, area, units, rubble) : [];
  }
  if (area.shape === "path") return user ? ray(user, centre, Infinity) : [];
  if (area.shape === "square") {
    return tilesWithin(centre, 2).filter(t => Math.abs(t.column - centre.column) <= 1 && Math.abs(t.row - centre.row) <= 1
      && (area.staff_reach || distance(t, centre) > 0));
  }
  if (area.shape === "adjacent") return tilesWithin(centre, 1).filter(t => distance(t, centre) === 1);
  if (area.shape === "spike") {
    if (!user || (!area.staff_reach && distance(user, centre) !== 1)) return [];
    const facing = direction ?? faceToward(user, centre);
    const dx = facing === "left" ? -1 : facing === "right" ? 1 : 0;
    const dy = facing === "up" ? -1 : facing === "down" ? 1 : 0;
    const wings = [-1, 1].map(side => ({
      column: centre.column + dx + side * dy,
      row: centre.row + dy + side * dx,
    })).filter(t => t.column >= 0 && t.column < GRID.columns && t.row >= 0 && t.row < GRID.rows);
    return [{ column: centre.column, row: centre.row }, ...wings];
  }
  if (area.shape === "front") {
    if (!user || distance(user, centre) !== 1) return [];
    return frontTiles({ column: user.column, row: user.row, facing: faceToward(user, centre) });
  }
  const tiles = tilesWithin(centre, area.shape === "cross" ? 1 : area.size);
  return user && shortCross(area, user.weapon, user.dazzled) ? tiles.filter(t => distance(t, user) !== 0) : tiles;
}

export function tilesWithin(centre: Tile, range: number) {
  const tiles: Tile[] = [];
  for (let row = 0; row < GRID.rows; row++) {
    for (let column = 0; column < GRID.columns; column++) {
      const tile = { column, row };
      if (distance(tile, centre) <= range) tiles.push(tile);
    }
  }
  return tiles;
}

export function areaHits(state: BattleState, user: BattleUnit, skill: Skill, centre: Tile, plan?: PathPlan, direction?: Facing) {
  const { area, effect } = skill;
  if (!area || (effect.type !== "damage" && effect.type !== "chill")) return [];
  if (area.shape === "blink") return previewBlink(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "rush") return previewRush(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "whirlwind") user = { ...user, column: centre.column, row: centre.row };
  if (area.shape === "pounce") return previewPounce(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "ride_through") return rideImpact(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "charge") return chargeImpact(state, user, skill, centre)?.hits ?? [];
  const tiles = area.shape === "path"
    ? (plan ?? pathPlan(state, user, skill, centre))?.tiles ?? []
    : areaTiles(centre, area, user, direction ?? user.channel?.direction, state.units, state.rubble);
  const targets = state.units.filter(unit => (area.shape !== "whirlwind" || unit.id !== user.id) && isInBattle(unit) && tiles.some(t => distance(unit, t) === 0) &&
      !(skill.sacrifice && unit.id === user.id) &&
      (unit.faction !== user.faction || skill.cleanse || (state.rules.friendly_fire && effect.type === "damage")))
    .sort((a, b) => a.row - b.row || a.column - b.column);
  if ("forms" in area) return rangerHits(state, user, area, centre, targets);
  if (area.shape === "smite" || (area.shape === "line" && area.chain)) {
    const index = (u: BattleUnit) => tiles.findIndex(t => !distance(u, t));
    targets.sort((a, b) => index(a) - index(b));
  } else if (skill.element === "lightning") targets.sort((a, b) => distance(user, a) - distance(user, b));
  const hits = orderedImpacts(attackSource(state, user), targets, (source, unit) => {
    if (effect.type === "chill") {
      if (blocksStatus(unit, "chill")) return { hit: unit, damage: 0, targetHpAfter: unit.hp,
        defeats: false, friendly: false, statusOnly: true, blockedStatus: "Chill" };
      if (!canChill(unit)) return { hit: unit, damage: 0, targetHpAfter: unit.hp,
        defeats: false, friendly: false, immune: true };
      return { hit: unit, damage: 0, targetHpAfter: unit.hp, defeats: false, friendly: false,
        statusOnly: true, chillHits: effect.stacks, ...(unit.dazzled && { extendsDazzle: true as const }) };
    }
    if (skill.cleanse && unit.faction === source.faction) {
      const { cleared, healed } = purification(source, unit, "dispel");
      return { hit: unit, damage: 0, targetHpAfter: unit.hp + healed, defeats: false, friendly: true,
        cleansed: true, cleared, healed };
    }
    if (wallStrike(area, user.weapon) && !distance(unit,centre)) return wallHit(source, unit, effect);
    const edge = area.shape === "front" ? source.edge?.weapon : source.edge?.spell;
    const hit = skillImpact(source, unit, effect, unit, skill.contact, skill.element, false, edge);
    if (skill.cleanse && !hit.immune) hit.cleared = purification(source, unit, "dispel").cleared;
    if (skill.silence && !hit.defeats) {
      if (blocksStatus(unit, "silencePhases")) hit.blockedStatus = "Silence";
      else hit.silenced = true;
    }
    if (skill.chill && !hit.immune) {
      if (blocksStatus(unit, "chill")) hit.blockedStatus = "Chill";
      else hit.chillHits = skill.chill;
    }
    return hit;
  });
  splitHits(state, user, hits);
  for (const hit of hits) wardStatuses(hit);
  conduct(state, hits, user, skill.element === "lightning");
  return hits;
}

export function previewArea(state: BattleState, casterId: string, skillId: string, centre: Tile, follow?: string, landing?: Tile) {
  const user = state.units.find(unit => unit.id === casterId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || user.recklessAgain || !canUseAction(user, skill) || !skill?.area || state.outcome || !isInBattle(user) || user.faction !== state.phase ||
      user.channel || user.silencePhases || user.hasActed || user.hasAttacked || Object.hasOwn(user.cooldowns, skillId) ||
      (user.faction === "ally" && user.id !== state.selectedUnitId)) return null;
  if (skill.area.shape === "blink") return previewBlink(state, user, skill, centre, landing);
  if (skill.area.shape === "rush") return previewRush(state, user, skill, centre, follow);
  if (skill.area.shape === "whirlwind") {
    if (!pureAim(state, user, skill, centre)) return null;
    const landed = { ...user, column: centre.column, row: centre.row, movedFrom: null,
      ...(distance(user, centre) ? iceOnRoute(state, user, [user, centre]) : {}) };
    const moved = { ...state, units: state.units.map(u => u === user ? landed : u) };
    return resolveArea(moved, landed, skill, centre, false);
  }
  if (skill.area.shape === "pounce") return previewPounce(state, user, skill, centre, follow);
  if (skill.area.shape === "ride_through") return previewRideThrough(state, user, skill, centre);
  if (skill.area.shape === "charge") return previewCharge(state, user, skill, centre);
  if (wallStrike(skill.area, user.weapon) && !wallTarget(state, user, centre)) return null;
  if (skill.area.shape === "path") {
    const plan = pathPlan(state, user, skill, centre, landing);
    return plan ? resolveArea(state, user, skill, centre, false, plan) : null;
  }
  const { column, row } = centre;
  if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || column >= GRID.columns ||
      row < 0 || row >= GRID.rows || distance(user, centre) > skill.range ||
      (skill.range && adjacentAim(skill.area, user.weapon, user.dazzled) && distance(user, centre) !== 1)) return null;

  if ((skill.area.shape === "smite" || "forms" in skill.area) && !areaCentres(user, skill, state).some(t => !distance(t, centre))) return null;
  if (skill.channel) {
    if (skill.area.shape === "charged" && user.weapon?.id === "daggers") {
      follow = state.units.find(u => !distance(u, centre) && canTarget(user, u))?.id;
    }
    const target = follow ? { kind: "unit" as const, unitId: follow } : { kind: "area" as const, centre };
    const result = beginChannel(state, casterId, skillId, target);
    if (result === state) return null;
    const hits = areaHits(state, user, skill, centre);
    const friendly = !skill.cleanse && (hits.some(h => h.friendly) || state.units.some(u => u.id === follow && u.faction === user.faction));
    return { user, skill, hits, friendly, result, follow };
  }
  const payment = spellPayment(state, user, skill);
  if (!payment) return resolveArea(state, user, skill, centre, false);
  if (payment.hpAfter <= 0) return null;
  // Pay before resolving the area. The owner can also be a friendly-fire target.
  const units = state.units.map(u => u === payment.owner ? { ...u, hp: payment.hpAfter } : u);
  return { ...resolveArea({ ...state, units }, user, skill, centre, false), payment };
}

export function resolveArea(state: BattleState, user: BattleUnit, skill: Skill, centre: Tile, released: boolean, plan?: PathPlan, direction?: Facing) {
  const { column, row } = centre;
  const casterId = user.id;
  const hits = areaHits(state, user, skill, centre, plan, direction);
  const updates = new Map<string, BattleUnit>();
  const event: CastEvent = {
    type: "cast", ...(released && { released: true as const }), casterId, followUps: 0, turn: state.turn, skill: skill.name,
    ...(skill.area?.shape === "front" && { facing: faceToward(user, centre) }),
    origin: { column: user.column, row: user.row },
    centre: { column, row }, tiles: plan?.tiles ?? areaTiles(centre, skill.area!, user, direction, state.units, state.rubble),
    ...(plan && { path: true }),
    ...(plan?.landing && { landing: plan.landing }),
    ...(plan?.stoppedBy && { stoppedBy: plan.stoppedBy.id }),
    hits: hits.map(impact => {
      const { hit, damage, targetHpAfter } = impact;
      const next = affectedUnit(state, impact, casterId);
      updates.set(hit.id, next);
      return { ...extras(impact), targetId: hit.id, damage, targetHpAfter, defeated: next.defeated,
        ...(hit.downCount !== next.downCount && { downCount: next.downCount }) };
    }),
  };
  if (plan?.landing) charge(state, user, plan, updates, hits, event);
  // Resolve side elimination and goals only after every hit has landed.
  if (skill.sacrifice) {
    // The blast uses the living caster. Remove it only once all other hits are known.
    const fallen = damagedUnit(state, user, 0);
    updates.set(user.id, { ...fallen, hasActed: true, hasAttacked: true, movedFrom: null });
  }
  const units = state.units.map(unit => updates.get(unit.id) ?? unit);
  let impacted = clearOnFall(afterImpacts({ ...state, units, log: [...state.log, event] }, casterId, hits));
  for (const h of hits) if (h.silenced) impacted = silence(impacted, casterId, h.hit.id);
  const struck = skill.area?.shape === "wall"
    ? event.tiles.filter(t => !state.units.some(u => u.downed && !distance(t,u))) : event.tiles;
  const damaged = skill.effect.type === "chill" ? impacted : breakIllusions(impacted, hits.some(h => h.burn) ? [...struck, user] : struck);
  let ground = areaGround(state, damaged, user, skill, event.tiles);
  if (skill.area?.shape === "charged" && user.weapon?.id === "sword") ground = stepBack(ground, event);
  const result = skill.sacrifice ? finishSacrifice(resolveBattle(ground), user)
    : released ? resolveBattle(ground) : spendAction(ground, casterId, centre, skill);
  event.followUps = result.log.length - state.log.length - 1;
  return { user, skill, hits, event, plan, friendly: !skill.cleanse && hits.some(h => h.friendly), result };
}

function affectedUnit(state: BattleState, impact: Impact, casterId: string) {
  const { hit, targetHpAfter } = impact;
  if (impact.statusOnly) {
    if (impact.warded) return { ...hit, ward: false };
    if (!impact.chillHits) return hit;
    return { ...hit, ...(impact.extendsDazzle && { dazzled: 2 as const }),
      chill: Math.min(3, (hit.chill ?? 0) + impact.chillHits) };
  }
  if (impact.cleansed) return { ...cleanse(hit, "harmful"), hp: targetHpAfter };
  const struck = struckUnit(state, impact, casterId);
  return impact.cleared ? cleanse(struck, "helpful") : struck;
}

// Keep the two impacts separate in the log, but give the preview one final HP bar.
function charge(state: BattleState, user: BattleUnit, plan: PathPlan, updates: Map<string, BattleUnit>,
  hits: Impact[], event: CastEvent) {
  const moved = { ...user, ...plan.landing, hasMoved: true };
  updates.set(user.id, moved);
  const target = plan.target && updates.get(plan.target.id);
  if (!target || !isInBattle(target)) return;
  const sword = hitResult(moved, target, false);
  const fire = hits.find(h => h.hit.id === target.id)!;
  const share = fire.shared;
  const owner = share && state.units.find(u => u.id === share.id);
  if (!share || (owner && owner.hp > share.damage)) splitHits(state, moved, [sword]);
  const next = struckUnit(state, sword, user.id);
  updates.set(target.id, next);
  event.hits.push({ ...extras(sword), sword: true, targetId: target.id, damage: sword.damage,
    targetHpAfter: next.hp, defeated: next.defeated,
    ...(target.downCount !== next.downCount && { downCount: next.downCount }) });
  if (sword.shared) fire.shared = { ...sword.shared, damage: fire.shared?.damage ?? 0, second: sword.shared.damage };
  if (sword.sharedBack) fire.sharedBack = sword.sharedBack;
  // A shield left up after the Fire can answer the sword from its landing square.
  if (sword.answered) {
    fire.answered = sword.answered;
    fire.burn = sword.burn;
    fire.burnMelt = sword.burnMelt;
    fire.burnBlinds = sword.burnBlinds;
    fire.burnHeld = sword.burnHeld;
    fire.immuneBack = sword.immuneBack;
    fire.chilledBack = sword.chilledBack;
    fire.backExtendsDazzle = sword.backExtendsDazzle;
    fire.blockedBack = sword.blockedBack;
  }
  if (sword.prevented) fire.prevented = [...fire.prevented ?? [], ...sword.prevented];
  if (sword.holdFast) fire.holdFast = true;
  if (sword.edge) fire.swordEdge = sword.edge;
  fire.secondDamage = sword.damage;
  fire.targetHpAfter = next.hp;
  fire.defeats = sword.defeats;
  fire.unshieldedDamage = sword.unshieldedDamage;
}

export function castArea(state: BattleState, casterId: string, skillId: string, centre: Tile, landing?: Tile) {
  return previewArea(state, casterId, skillId, centre, undefined, landing)?.result ?? state;
}
