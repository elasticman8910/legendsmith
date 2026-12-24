import { faceToward, frontTiles } from "./facing";
import { beginChannel } from "./channel";
import { clearOnFall } from "./status";
import { resolveBattle } from "./resolution";
import type { Skill } from "../../translate/skillRegistry";
import { isInBattle, type BattleState, type BattleUnit, type CastEvent, type Tile } from "./battleState";
import { extras } from "./impact";
import { struckUnit, afterImpacts, distance, skillImpact, spendAction } from "./combat";
import { GRID } from "./placeUnits";

export type Area = NonNullable<Skill["area"]>;

export function areaCentres(user: Tile, skill: Skill) {
  const tiles = tilesWithin(user, skill.range);
  return skill.area?.shape === "front" ? tiles.filter(t => distance(t, user) === 1) : tiles;
}

export function areaTiles(centre: Tile, area: Area, user?: Tile) {
  if (area.shape === "front") {
    if (!user || distance(user, centre) !== 1) return [];
    return frontTiles({ column: user.column, row: user.row, facing: faceToward(user, centre) });
  }
  return tilesWithin(centre, area.shape === "cross" ? 1 : area.size);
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

export function areaHits(state: BattleState, user: BattleUnit, skill: Skill, centre: Tile) {
  const { area, effect } = skill;
  if (!area || effect.type !== "damage") return [];
  const tiles = areaTiles(centre, area, user);
  return state.units.filter(unit => isInBattle(unit) && tiles.some(t => distance(unit, t) === 0) &&
      (state.rules.friendly_fire || unit.faction !== user.faction))
    .sort((a, b) => a.row - b.row || a.column - b.column)
    .map(unit => skillImpact(user, unit, effect, unit, skill.contact));
}

export function previewArea(state: BattleState, casterId: string, skillId: string, centre: Tile, follow?: string) {
  const user = state.units.find(unit => unit.id === casterId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !skill?.area || state.outcome || !isInBattle(user) || user.faction !== state.phase ||
      user.channel || user.silencePhases || user.hasActed || user.hasAttacked || Object.hasOwn(user.cooldowns, skillId) ||
      (user.faction === "ally" && user.id !== state.selectedUnitId)) return null;
  const { column, row } = centre;
  if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || column >= GRID.columns ||
      row < 0 || row >= GRID.rows || distance(user, centre) > skill.range ||
      (skill.area.shape === "front" && distance(user, centre) !== 1)) return null;

  if (skill.channel) {
    const target = follow ? { kind: "unit" as const, unitId: follow } : { kind: "area" as const, centre };
    const result = beginChannel(state, casterId, skillId, target);
    if (result === state) return null;
    const hits = areaHits(state, user, skill, centre);
    const friendly = hits.some(h => h.friendly) || state.units.some(u => u.id === follow && u.faction === user.faction);
    return { user, skill, hits, friendly, result, follow };
  }
  return resolveArea(state, user, skill, centre, false);
}

export function resolveArea(state: BattleState, user: BattleUnit, skill: Skill, centre: Tile, released: boolean) {
  const { column, row } = centre;
  const casterId = user.id;
  const hits = areaHits(state, user, skill, centre);
  const updates = new Map<string, BattleUnit>();
  const event: CastEvent = {
    type: "cast", ...(released && { released: true as const }), casterId, followUps: 0, turn: state.turn, skill: skill.name,
    ...(skill.area?.shape === "front" && { facing: faceToward(user, centre) }),
    origin: { column: user.column, row: user.row },
    centre: { column, row }, tiles: areaTiles(centre, skill.area!, user),
    hits: hits.map(impact => {
      const { hit, damage, targetHpAfter } = impact;
      const next = struckUnit(state, impact);
      updates.set(hit.id, next);
      return { ...extras(impact), targetId: hit.id, damage, targetHpAfter, defeated: next.defeated,
        ...(hit.downCount !== next.downCount && { downCount: next.downCount }) };
    }),
  };
  // Resolve side elimination and goals only after every hit has landed.
  const units = state.units.map(unit => updates.get(unit.id) ?? unit);
  const damaged = clearOnFall(afterImpacts({ ...state, units, log: [...state.log, event] }, casterId, hits));
  const result = released ? resolveBattle(damaged) : spendAction(damaged, casterId, centre, skill);
  event.followUps = result.log.length - state.log.length - 1;
  return { user, skill, hits, event, friendly: hits.some(h => h.friendly), result };
}

export function castArea(state: BattleState, casterId: string, skillId: string, centre: Tile) {
  return previewArea(state, casterId, skillId, centre)?.result ?? state;
}
