import { spellPayment } from "./creatures";
import { breakIllusions, canUseAction } from "./ice";
import { faceToward, frontTiles, type Facing } from "./facing";
import { beginChannel } from "./channel";
import { clearOnFall } from "./status";
import { resolveBattle } from "./resolution";
import type { Skill } from "../../translate/skillRegistry";
import { isInBattle, type BattleState, type BattleUnit, type CastEvent, type Tile } from "./battleState";
import { pathPlan, ray, type PathPlan } from "./spellstrike";
import { extras, hitResult, orderedImpacts, type Impact } from "./impact";
import { attackSource, struckUnit, afterImpacts, distance, skillImpact, spendAction } from "./combat";
import { GRID } from "./placeUnits";

export type Area = NonNullable<Skill["area"]>;

type Origin = Tile & Pick<BattleUnit, "weapon">;

function shortCross(area?: Area, weapon?: BattleUnit["weapon"]) {
  // Legacy casters without a loadout keep the full spell.
  return area?.shape === "cross" && area.staff_reach && weapon && weapon.id !== "staff";
}

export function adjacentAim(area: Area, weapon?: BattleUnit["weapon"]) {
  if (area.shape === "spike") return !area.staff_reach || weapon?.id !== "staff";
  return area.shape === "front" || shortCross(area, weapon);
}

export function crossReach(skill: Skill, weapon?: BattleUnit["weapon"]) {
  if (skill.area?.shape !== "cross" || !skill.area.staff_reach || !weapon) return;
  return shortCross(skill.area, weapon) ? "adjacent squares" : "range " + skill.range;
}

export function skillDescription(skill: Skill, weapon?: BattleUnit["weapon"]) {
  const reach = crossReach(skill, weapon);
  return reach ? skill.description.replace("range " + skill.range, reach) : skill.description;
}

export function areaCentres(user: Origin, skill: Skill) {
  if (skill.area?.shape === "path") {
    return tilesWithin(user, skill.range * 2).filter(t => ray(user, t, skill.range).length);
  }
  const tiles = tilesWithin(user, skill.range);
  if (skill.area && adjacentAim(skill.area, user.weapon)) {
    return tiles.filter(t => distance(t, user) === 1);
  }
  return tiles;
}

export function areaTiles(centre: Tile, area: Area, user?: Origin, direction?: Facing) {
  if (area.shape === "path") return user ? ray(user, centre, Infinity) : [];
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
  return user && shortCross(area, user.weapon) ? tiles.filter(t => distance(t, user) !== 0) : tiles;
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
  if (!area || effect.type !== "damage") return [];
  const tiles = area.shape === "path"
    ? (plan ?? pathPlan(state, user, skill, centre))?.tiles ?? []
    : areaTiles(centre, area, user, direction ?? user.channel?.direction);
  const targets = state.units.filter(unit => isInBattle(unit) && tiles.some(t => distance(unit, t) === 0) &&
      (state.rules.friendly_fire || unit.faction !== user.faction))
    .sort((a, b) => a.row - b.row || a.column - b.column);
  return orderedImpacts(attackSource(state, user), targets, (source, unit) => {
    const edge = area.shape === "front" ? source.edge?.weapon : source.edge?.spell;
    const hit = skillImpact(source, unit, effect, unit, skill.contact, skill.element, false, edge);
    if (skill.chill && !hit.stopped) hit.chillHits = skill.chill;
    return hit;
  });
}

export function previewArea(state: BattleState, casterId: string, skillId: string, centre: Tile, follow?: string, landing?: Tile) {
  const user = state.units.find(unit => unit.id === casterId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !canUseAction(user) || !skill?.area || state.outcome || !isInBattle(user) || user.faction !== state.phase ||
      user.channel || user.silencePhases || user.hasActed || user.hasAttacked || Object.hasOwn(user.cooldowns, skillId) ||
      (user.faction === "ally" && user.id !== state.selectedUnitId)) return null;
  if (skill.area.shape === "path") {
    const plan = pathPlan(state, user, skill, centre, landing);
    return plan ? resolveArea(state, user, skill, centre, false, plan) : null;
  }
  const { column, row } = centre;
  if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || column >= GRID.columns ||
      row < 0 || row >= GRID.rows || distance(user, centre) > skill.range ||
      (adjacentAim(skill.area, user.weapon) && distance(user, centre) !== 1)) return null;

  if (skill.channel) {
    const target = follow ? { kind: "unit" as const, unitId: follow } : { kind: "area" as const, centre };
    const result = beginChannel(state, casterId, skillId, target);
    if (result === state) return null;
    const hits = areaHits(state, user, skill, centre);
    const friendly = hits.some(h => h.friendly) || state.units.some(u => u.id === follow && u.faction === user.faction);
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
    centre: { column, row }, tiles: plan?.tiles ?? areaTiles(centre, skill.area!, user, direction),
    ...(plan && { path: true }),
    ...(plan?.landing && { landing: plan.landing }),
    ...(plan?.stoppedBy && { stoppedBy: plan.stoppedBy.id }),
    hits: hits.map(impact => {
      const { hit, damage, targetHpAfter } = impact;
      const next = struckUnit(state, impact, casterId);
      updates.set(hit.id, next);
      return { ...extras(impact), targetId: hit.id, damage, targetHpAfter, defeated: next.defeated,
        ...(hit.downCount !== next.downCount && { downCount: next.downCount }) };
    }),
  };
  if (plan?.landing) charge(state, user, plan, updates, hits, event);
  // Resolve side elimination and goals only after every hit has landed.
  const units = state.units.map(unit => updates.get(unit.id) ?? unit);
  const impacted = clearOnFall(afterImpacts({ ...state, units, log: [...state.log, event] }, casterId, hits));
  const damaged = breakIllusions(impacted, hits.some(h => h.burn) ? [...event.tiles, user] : event.tiles);
  const result = released ? resolveBattle(damaged) : spendAction(damaged, casterId, centre, skill);
  event.followUps = result.log.length - state.log.length - 1;
  return { user, skill, hits, event, plan, friendly: hits.some(h => h.friendly), result };
}

// Keep the two impacts separate in the log, but give the preview one final HP bar.
function charge(state: BattleState, user: BattleUnit, plan: PathPlan, updates: Map<string, BattleUnit>,
  hits: Impact[], event: CastEvent) {
  const moved = { ...user, ...plan.landing, hasMoved: true };
  updates.set(user.id, moved);
  const target = plan.target && updates.get(plan.target.id);
  if (!target || !isInBattle(target)) return;
  const sword = hitResult(moved, target, false);
  const next = struckUnit(state, sword, user.id);
  updates.set(target.id, next);
  event.hits.push({ ...extras(sword), sword: true, targetId: target.id, damage: sword.damage,
    targetHpAfter: next.hp, defeated: next.defeated,
    ...(target.downCount !== next.downCount && { downCount: next.downCount }) });
  const fire = hits.find(h => h.hit.id === target.id)!;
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
