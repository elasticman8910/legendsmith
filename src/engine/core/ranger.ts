import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { distance, hitResult, orderedImpacts, shotPath } from "./impact";
import { splitHits } from "./lifelink";
import { isInBattle } from "./resolution";
import type { Rubble } from "./rubble";
import { conduct } from "./elements";

type Area = Extract<NonNullable<Skill["area"]>, { shape: "charged" | "volley" }>;
export function arrowPath(user: Tile, aim: Tile, units: BattleUnit[], rubble?: Rubble[]) {
  const path = [...shotPath(user, aim), aim];
  const straight = user.row === aim.row || user.column === aim.column;
  const stop = path.findIndex(t => units.some(u => isInBattle(u) && !distance(t, u)) ||
    (straight && rubble?.some(r => !distance(t, r))));
  return stop < 0 ? path : path.slice(0, stop + 1);
}

export function rangerHits(state: BattleState, user: BattleUnit, area: Area, aim: Tile, targets: BattleUnit[]) {
  const charged = area.shape === "charged";
  const hits = orderedImpacts(user, targets, (source, unit) => {
    const hit = hitResult(source, unit, charged && state.rules.second_hit, charged ? aim : unit, area.multiplier - 1, undefined, state);
    hit.strikes = hit.secondDamage ? [hit.damage, hit.secondDamage] : [hit.damage];
    return hit;
  });
  splitHits(state, user, hits);
  conduct(state, hits, user, false);
  return hits;
}
