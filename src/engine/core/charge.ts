import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, CastEvent, Tile } from "./battleState";
import { fallEvent, afterImpacts, pushedUnit, pushPlan, spendAction, struckUnit } from "./combat";
import { conduct } from "./elements";
import { faceToward } from "./facing";
import { breakIllusions, iceOnRoute, moveLeft } from "./ice";
import { distance, extras, hitResult, orderedImpacts } from "./impact";
import { splitHits } from "./lifelink";
import { GRID } from "./placeUnits";
import { heldByOpponent, neighbors } from "./reachability";
import { isInBattle, onBoard } from "./resolution";
import { rubbleAt } from "./rubble";
import { clearOnFall } from "./status";

export function chargeDescription(skill: Skill, weapon?: string, onFoot = false) {
  const area = skill.area;
  if (area?.shape === "charge" && area.push) return skill.description;
  const description = area?.shape === "charge" && weapon === "sword"
    ? area[weapon] ?? skill.description : skill.description;
  return description + (onFoot ? " · 2 squares on foot" : "");
}

export function chargePlan(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile) {
  if (skill.area?.shape !== "charge" || !isInBattle(user) || user.chill === 3) return null;
  if (!Number.isInteger(aim.column) || !Number.isInteger(aim.row)) return null;
  const dx = Math.sign(aim.column - user.column), dy = Math.sign(aim.row - user.row);
  if (Math.abs(dx) + Math.abs(dy) !== 1) return null;
  const route: Tile[] = [{ column: user.column, row: user.row }];
  const spent = (user.rideRoute?.length ?? 1) - 1;
  const locked = user.hasMoved && (!spent || heldByOpponent(state, user, user));
  const reach = user.mounted ? moveLeft(user) - spent + 1 : skill.range;
  const limit = user.dazzled || locked ? 1 : Math.max(1, reach);
  for (let i = 1; i <= limit; i++) {
    const column = user.column + i * dx, row = user.row + i * dy;
    const tile = { column, row };
    if (column < 0 || row < 0 || column >= GRID.columns || row >= GRID.rows || rubbleAt(state, tile)) return null;
    const unit = state.units.find(u => onBoard(u) && !distance(u, tile));
    if (unit) {
      if (!isInBattle(unit) || unit.faction === user.faction) return null;
      // The direction marker and the first enemy are equivalent tap targets.
      if (distance(user, aim) !== 1 && distance(user, aim) !== i) return null;
      const stop = route.at(-1)!;
      const behind = { column: column + dx, row: row + dy };
      const targets = [unit];
      if (!user.dazzled && (skill.area.push ? user.skills.some(s => s.effect.type === "rampage") : user.weapon?.pattern === "line")) {
        const second = state.units.find(u => isInBattle(u) && !distance(u, behind));
        if (second && (!skill.area.push || second.faction !== user.faction)) targets.push(second);
      }
      return { route, stop, targets, target: unit };
    }
    const chilled = iceOnRoute(state, user, route).chill;
    if (heldByOpponent(state, user, tile) || spent + i > moveLeft(user, chilled)) return null;
    route.push(tile);
  }
  return null;
}

export function chargeDirections(state: BattleState, user: BattleUnit, skill: Skill) {
  return neighbors(user).filter(tile => chargePlan(state, user, skill, tile));
}

export function chargeImpact(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile) {
  const plan = chargePlan(state, user, skill, aim);
  const area = skill.area;
  if (!plan || area?.shape !== "charge") return null;
  const { route, stop, targets, target } = plan;
  const moved = { ...user, ...stop, ...iceOnRoute(state, user, route), facing: faceToward(stop, target), hasMoved: true };
  const rampage = area.push && user.skills.find(s => s.effect.type === "rampage")?.effect;
  const hits = orderedImpacts(moved, targets, (source, victim) =>
    hitResult(source, victim, false, victim, area.bonus, undefined, state,
      victim !== target && rampage && rampage.type === "rampage" ? rampage.fraction : 1));
  splitHits(state, moved, hits);
  conduct(state, hits, moved, false);
  const push = (area.push || user.weapon?.id === "sword") && !hits[0].defeats ? pushPlan(state, moved, target) : null;
  return { moved, hits, ride: { ...plan, push } };
}

export function previewCharge(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile) {
  const impact = chargeImpact(state, user, skill, aim);
  if (!impact) return null;
  const { moved, hits, ride } = impact;
  const { route, stop, targets, target, push } = ride;
  const updates = new Map<string, BattleUnit>([[user.id, moved]]);
  const tiles = targets.map(({ column, row }) => ({ column, row }));
  const event: CastEvent = {
    type: "cast", casterId: user.id, turn: state.turn, skill: skill.name, followUps: 0,
    origin: route[0], centre: tiles[0], tiles,
    hits: hits.map(impact => {
      const { hit, damage, targetHpAfter } = impact;
      let next = struckUnit(state, impact, user.id);
      if (hit === target && push && !push.blocked) next = pushedUnit(state, next, push.tile);
      updates.set(hit.id, next);
      return { ...extras(impact), targetId: hit.id, damage, targetHpAfter, defeated: next.defeated,
        ...fallEvent(hit, next) };
    }),
  };
  // Move the horse before resolving damage back, even if the rider falls at the stop.
  const units = state.units.map(u => u.companion?.coveredBy === user.id && user.mounted
    ? { ...u, ...stop } : updates.get(u.id) ?? u);
  const impacted = afterImpacts({ ...state, units, log: [...state.log, event] }, user.id, hits);
  const ready = clearOnFall(breakIllusions(impacted, hits.some(h => h.burn) ? [...tiles, stop] : tiles));
  const result = spendAction(ready, user.id, target, skill);
  event.followUps = result.log.length - state.log.length - 1;
  return { user, skill, hits, event, ride, friendly: hits.some(h => h.friendly), result };
}
