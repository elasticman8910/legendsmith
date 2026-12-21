import type { BattleState, BattleUnit, Tile } from "../core/battleState";
import { dragMove, extendRoute, sameTile } from "../core/movement";

export type GridPress = {
  skipped?: boolean;
  origin: Tile;
  time: number;
  mover?: BattleUnit;
  route: Tile[] | null;
};

// null means the press has never left its tile. Returning to the start
// clears the path but must not turn the gesture back into a tap.
export function trackPress(state: BattleState, press: GridPress, tile: Tile): GridPress {
  if (!press.route && sameTile(press.origin, tile)) return press;
  const route = press.route ?? [press.origin];
  const next = press.mover ? extendRoute(state, press.mover, route, tile) : route;
  return next === press.route ? press : { ...press, route: next };
}

export function releasePress(state: BattleState, press: GridPress, tile: Tile | null) {
  if (press.skipped) return { tap: null, state };
  if (!press.route && tile && sameTile(press.origin, tile)) return { tap: tile, state };
  const next = press.mover && press.route && tile ? dragMove(state, press.route, tile) : state;
  return { tap: null, state: next };
}
