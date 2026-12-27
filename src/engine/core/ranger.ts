import { hasHide } from "./beasts";
import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, CastEvent, Tile } from "./battleState";
import { faceToward, frontTiles } from "./facing";
import { distance, hitResult, orderedImpacts, shotPath } from "./impact";
import { inflictBleed } from "./bleed";
import { splitHits } from "./lifelink";
import { lineArea } from "./lineArea";
import { GRID } from "./placeUnits";
import { heldByOpponent, stepAccess } from "./reachability";
import { isInBattle } from "./resolution";
import type { Rubble } from "./rubble";
import { canTarget } from "./status";
import { conduct } from "./elements";

type Area = Extract<NonNullable<Skill["area"]>, { shape: "charged" | "volley" }>;
type Origin = Tile & Pick<BattleUnit, "weapon" | "dazzled" | "blinded">;

export function rangerAim(user: Origin, area: Area, aim: Tile, state?: BattleState) {
  const range = distance(user, aim);
  const weapon = user.weapon?.id;
  if (user.dazzled && range !== 1) return false;
  if (weapon === "bow") return area.shape === "volley" || range > 0;
  if (area.shape === "charged" && weapon === "sword") {
    return Math.max(Math.abs(user.column - aim.column), Math.abs(user.row - aim.row)) === 1;
  }
  if (range !== 1) return false;
  if (weapon !== "daggers" || !state) return true;
  if (area.shape === "charged") {
    const caster = state.units.find(u => !distance(user, u) && isInBattle(u));
    return caster && !caster.blinded && state.units.some(u => !distance(u, aim) && canTarget(caster, u));
  }
  const front = frontTiles({ ...user, facing: faceToward(user, aim) });
  return state.units.some(u => isInBattle(u) && front.some(t => !distance(t, u)));
}

export function rangerTiles(user: Origin, area: Area, aim: Tile, units: BattleUnit[], rubble?: Rubble[]) {
  const weapon = user.weapon?.id;
  if (area.shape === "volley") {
    if (weapon !== "bow") return frontTiles({ ...user, facing: faceToward(user, aim) });
    return [[0, 0], [0, -1], [0, 1], [-1, 0], [1, 0]].map(([dx, dy]) =>
      ({ column: aim.column + dx, row: aim.row + dy }))
      .filter(t => t.column >= 0 && t.column < GRID.columns && t.row >= 0 && t.row < GRID.rows);
  }
  if (weapon === "sword") return lineArea(user, aim, { shape: "smite" }, units, rubble);
  if (weapon === "daggers") return [aim];
  const path = [...shotPath(user, aim), aim];
  const straight = user.row === aim.row || user.column === aim.column;
  const stop = path.findIndex(t => units.some(u => isInBattle(u) && !distance(t, u)) ||
    (straight && rubble?.some(r => !distance(t, r))));
  return stop < 0 ? path : path.slice(0, stop + 1);
}

function spareTarget(user: BattleUnit, aim: Tile, targets: BattleUnit[]) {
  const left = { column: aim.column + aim.row - user.row, row: aim.row + user.column - aim.column };
  const rank = (u: Tile) => !distance(u, aim) ? 0 : !distance(u, left) ? 1 : 2;
  return [...targets].sort((a, b) => Number(a.faction === user.faction) - Number(b.faction === user.faction)
    || b.hp - a.hp || rank(a) - rank(b))[0];
}

export function rangerHits(state: BattleState, user: BattleUnit, area: Area, aim: Tile, targets: BattleUnit[]) {
  const weapon = user.weapon!.id as keyof Area["forms"];
  const charged = area.shape === "charged";
  const bonus = area.forms[weapon].multiplier - 1;
  const spare = !charged && weapon === "daggers" ? spareTarget(user, aim, targets) : undefined;
  if (charged) targets.sort((a, b) => distance(user, a) - distance(user, b));
  const hits = orderedImpacts(user, targets, (source, unit) => {
    const hit = hitResult(source, unit, charged && state.rules.second_hit, weapon === "bow" && charged ? aim : unit, bonus);
    const copies = weapon !== "daggers" ? 1 : charged ? 2 : unit === spare ? 4 - targets.length : 1;
    const parts = Array<number>(copies).fill(hit.damage);
    if (copies > 1 && hasHide(unit)) {
      const unguarded = { ...unit, hideSpent: true as const };
      parts.fill(hitResult(source, unguarded, false, unit, bonus).damage, 1);
    }
    if (hit.secondDamage) parts.push(...Array<number>(copies).fill(hit.secondDamage));
    hit.strikes = parts;
    return hit;
  });
  splitHits(state, user, hits);
  if (!charged && weapon !== "bow") for (const hit of hits) inflictBleed(hit, hit.strikes!.length);
  conduct(state, hits, user, false);
  return hits;
}

export function stepBack(state: BattleState, event: CastEvent) {
  const { casterId, centre: aim } = event;
  const unit = state.units.find(u => u.id === casterId)!;
  const tile = { column: 2 * unit.column - aim.column, row: 2 * unit.row - aim.row };
  if (!isInBattle(unit) || stepAccess(state, unit, tile) !== "stop" || heldByOpponent(state, unit, tile)) return state;
  event.landing = tile;
  return { ...state, units: state.units.map(u => u === unit ? { ...u, ...tile } : u) };
}
