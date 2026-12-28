import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, CastEvent, Tile } from "./battleState";
import { revealHidden } from "./beasts";
import { afterImpacts, dealDamage, pushPlan, pushedUnit, spendAction, struckUnit } from "./combat";
import { conduct } from "./elements";
import { faceToward, rearTiles } from "./facing";
import { breakIllusions, chillOnEntry, iceOnRoute, moveLeft } from "./ice";
import { distance, extras, hitResult, skillImpact, type Impact } from "./impact";
import { splitHits } from "./lifelink";
import { GRID } from "./placeUnits";
import { heldByOpponent, neighbors, stepAccess } from "./reachability";
import { onBoard } from "./resolution";
import { rubbleAt } from "./rubble";
import { canTarget, clearOnFall } from "./status";

function inside({ column, row }: Tile) {
  return Number.isInteger(column) && Number.isInteger(row) &&
    column >= 0 && row >= 0 && column < GRID.columns && row < GRID.rows;
}

export function spinTiles(centre: Tile, weapon?: string) {
  const tiles = neighbors(centre);
  if (weapon === "sword" || weapon === "lance") {
    for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
      tiles.push({ column: centre.column + dx, row: centre.row + dy });
    }
  }
  if (weapon === "lance") {
    for (const t of neighbors(centre)) tiles.push({ column: t.column * 2 - centre.column, row: t.row * 2 - centre.row });
  }
  return tiles.filter(inside);
}

export function blinkPlan(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile, landing?: Tile) {
  const range = distance(user, aim);
  if (!moveLeft(user) || user.blinded || range > (user.dazzled ? 1 : skill.range)) return null;
  const target = state.units.find(u => !distance(u, aim) && u.faction !== user.faction && canTarget(user, u));
  if (!target) return null;
  const rear = rearTiles(target);
  const choices = neighbors(target).filter(t => distance(t, user) && stepAccess(state, user, t) === "stop")
    .map(t => ({ ...t, back: rear.some(b => !distance(t, b)) }))
    .filter(t => !t.back || range === 1);
  const chosen = landing ? choices.find(t => !distance(t, landing)) : choices[0];
  if (!chosen) return null;
  return { choices, target, stop: { column: chosen.column, row: chosen.row }, back: chosen.back };
}

export function pureAim(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile) {
  const range = distance(aim, user);
  if (!inside(aim) || range > (user.dazzled ? 1 : skill.range)) return false;
  switch (skill.area?.shape) {
    case "blink": return !!blinkPlan(state, user, skill, aim);
    case "whirlwind": return !range || (!!moveLeft(user) && stepAccess(state, user, aim) === "stop");
    case "rush": return !user.hasMoved && range > 0 && (range === 1 || !!moveLeft(user)) &&
      (aim.column === user.column || aim.row === user.row);
    default: return false;
  }
}

export function previewBlink(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile, landing?: Tile) {
  const blink = blinkPlan(state, user, skill, aim, landing);
  if (!blink) return null;
  const { stop, target } = blink;
  const landed = { ...user, ...stop, ...iceOnRoute(state, user, [user, stop]), movedFrom: null, facing: faceToward(stop, target) };
  const moved = revealHidden({ ...state, units: state.units.map(u => u === user ? landed : u) });
  const source = moved.units.find(u => u.id === user.id)!;
  const attacker = source.stealth ? { ...source, stealth: { ...source.stealth, hidden: false } } : source;
  const hit = hitResult(attacker, target, state.rules.second_hit);
  // Consume the old Stealth before the attack, so a kill can grant a fresh one.
  const ready = { ...moved, units: moved.units.map(u => u === source ? { ...source, stealth: undefined } : u) };
  const result = dealDamage(ready, user.id, target.id, hit, skill);
  return { user, skill, hits: [hit], friendly: false, blink, result };
}

type Displacement = { from: Tile; to: Tile; finish: boolean; blocked: boolean };

export function previewRush(state: BattleState, user: BattleUnit, skill: Skill, aim: Tile, side = "left") {
  if (skill.area?.shape !== "rush" || skill.effect.type !== "damage" || !pureAim(state, user, skill, aim) ||
      (side !== "left" && side !== "right")) return null;
  const dx = Math.sign(aim.column - user.column), dy = Math.sign(aim.row - user.row);
  const sign = side === "left" ? 1 : -1;
  const route: Tile[] = [{ column: user.column, row: user.row }];
  const hits: Impact[] = [], pushes: Displacement[] = [];
  let current = state;
  let runner: BattleUnit = { ...user, hasMoved: true, recovery: undefined, facing: faceToward(user, aim) };
  const struckTiles: Tile[] = [];
  // Resolve each collision before advancing. Shield answers can end the run
  // but never change the power captured at its start.
  for (let n = 1; n <= distance(user, aim); n++) {
    const tile = { column: user.column + dx * n, row: user.row + dy * n };
    const finish = !distance(tile, aim);
    if (rubbleAt(current, tile) || (!finish && (heldByOpponent(current, runner, tile) || !moveLeft(runner)))) break;
    const target = current.units.find(u => onBoard(u) && !distance(u, tile));
    if (target?.downed) break;
    struckTiles.push(tile);
    if (target) {
      const hit = skillImpact({ ...runner, hp: user.hp }, target, finish ? skill.effect :
        { type: "damage", current_hp: skill.area.shove });
      splitHits(current, runner, [hit]);
      conduct(current, [hit], runner, false);
      hits.push(hit);
      let struck = struckUnit(current, hit, user.id);
      if (!hit.defeats) {
        const to = { column: tile.column + sign * dy, row: tile.row - sign * dx };
        const push = finish ? pushPlan(current, runner, target) : {
          tile: to, blocked: target.skills.some(s => s.effect.type === "stalwart") || !inside(to) || !!rubbleAt(current, to) || heldByOpponent(current, target, to) ||
            current.units.some(u => onBoard(u) && !distance(u, to)),
        };
        pushes.push({ from: tile, to: push.tile, finish, blocked: push.blocked });
        if (!push.blocked) struck = pushedUnit(current, struck, push.tile);
      }
      const units = current.units.map(u => u === target ? struck : u.id === user.id ? runner : u);
      current = afterImpacts({ ...current, units }, user.id, [hit]);
      runner = current.units.find(u => u.id === user.id)!;
      // A thrown rider leaves the horse occupying the run square.
      if (!runner.hp || (onBoard(struck) && !distance(struck, tile)) || target.mounted) break;
    }
    if (finish) break;
    route.push(tile);
    runner = { ...runner, ...tile, chill: chillOnEntry(current, runner, tile, runner.chill ?? 0) || undefined };
    current = { ...current, units: current.units.map(u => u.id === user.id ? runner : u) };
  }
  const stop = route.at(-1)!;
  const event: CastEvent = {
    type: "cast", turn: state.turn, casterId: user.id, skill: skill.name, followUps: 0,
    origin: route[0], centre: { column: aim.column, row: aim.row }, tiles: struckTiles,
    hits: hits.map(h => {
      const next = current.units.find(u => u.id === h.hit.id)!;
      return { ...extras(h), targetId: h.hit.id, damage: h.damage, targetHpAfter: h.targetHpAfter,
        defeated: next.defeated, ...(h.hit.downCount !== next.downCount && { downCount: next.downCount }) };
    }),
  };
  const units = current.units.map(u => u.id === user.id ? runner : u);
  const ready = clearOnFall(breakIllusions({ ...current, units, log: [...state.log, event] }, struckTiles));
  const result = spendAction(ready, user.id, aim, skill);
  event.followUps = result.log.length - state.log.length - 1;
  return { user, skill, event, hits, friendly: hits.some(h => h.friendly), result, rush: { side, route, stop, pushes } };
}
