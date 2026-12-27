import { holdsFast } from "./treeCombat";
import type { BattleUnit, BattleState, Tile } from "./battleState";
import type { Skill } from "../../translate/skillRegistry";
import { faceToward } from "./facing";
import { canTarget } from "./status";
import { GRID } from "./placeUnits";
import { distance, hitResult, skillImpact } from "./impact";

type Origin = Tile & Pick<BattleUnit, "weapon">;
type Area = NonNullable<Skill["area"]>;

export function wallStrike(area: Area | undefined, weapon?: BattleUnit["weapon"]) {
  return area?.shape === "wall" && !!area.strike && weapon?.id === area.strike.weapon;
}

export function wallTarget(state: BattleState, user: BattleUnit, aim: Tile) {
  return !user.blinded && distance(user, aim) === 1 && state.units.some(u =>
    distance(u, aim) === 0 && canTarget(user, u) && (state.rules.friendly_fire || u.faction !== user.faction));
}

export function wallTiles(from: Origin, aim: Tile, area: Extract<Area, { shape: "wall" }>) {
  const strike = wallStrike(area, from.weapon);
  const facing = faceToward(from, aim);
  const dx = facing === "left" ? -1 : facing === "right" ? 1 : 0;
  const dy = facing === "up" ? -1 : facing === "down" ? 1 : 0;
  const tiles = strike ? [{ column: aim.column, row: aim.row }] : [];
  function add(forward: number, side: number) {
    const column = aim.column + forward * dx + side * dy;
    const row = aim.row + forward * dy + side * dx;
    if (column >= 0 && column < GRID.columns && row >= 0 && row < GRID.rows) tiles.push({ column, row });
  }
  if (area.enclosure) {
    // The direction tile is the centre of the open end, one step from the caster.
    const far = area.enclosure.depth - 1;
    const edge = (area.enclosure.width - 1) / 2;
    for (let side = -edge; side <= edge; side++) add(far, side);
    for (let step = 0; step < far; step++) {
      add(step, -edge);
      add(step, edge);
    }
  } else {
    for (const side of [0, -1, 1]) add(strike ? 1 : 0, side);
  }
  return tiles;
}

// Resolve one physical impact. Only the added portion checks Earth immunity.
export function wallHit(user: BattleUnit, target: BattleUnit, effect: Extract<Skill["effect"], { type: "damage" }>) {
  const source = { ...user, imbue: undefined, iced: undefined };
  const hit = hitResult(source, target);
  const earth = skillImpact(source, { ...target, elementalShield: undefined }, effect, target, "ranged", "earth");
  if (earth.warded) hit.warded = true;
  hit.earthDamage = earth.damage;
  hit.damage += earth.damage;
  if (holdsFast(target, target.hp - hit.damage)) hit.holdFast = true;
  if (earth.prevented) hit.prevented = [...(hit.prevented ?? []), ...earth.prevented];
  hit.targetHpAfter = hit.holdFast ? 1 : Math.max(0, target.hp - hit.damage);
  hit.defeats = hit.targetHpAfter === 0;
  return hit;
}
