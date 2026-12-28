import { enemyWeights as weights } from "../../translate/enemyWeights";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { threats } from "./enemyExposure";
import { role } from "./enemyScore";
import { distance } from "./impact";
import { GRID } from "./placeUnits";
import { neighbors } from "./reachability";
import { isInBattle, onBoard } from "./resolution";
import { rubbleAt } from "./rubble";

export function engagement(quiet = 0) {
  const table = weights.engagement;
  return table[Math.min(quiet, table.length - 1)];
}

export function formationLine(state: BattleState) {
  const standing = state.units.filter(isInBattle);
  const team = standing.filter(u => u.faction === "enemy");
  const players = standing.filter(u => u.faction === "ally" && !u.stealth?.hidden);
  const gap = (tile: Tile) => players.length ? Math.min(...players.map(p => distance(tile, p))) : 0;
  const fronts = team.filter(u => role(u, team) === "front");
  const strikers = team.filter(u => role(u, team) === "striker");
  // A pure support or ranged team still needs a point unit. Board order breaks ties.
  const leaders = fronts.length ? fronts : (strikers.length ? strikers : team)
    .sort((a,b) => gap(a) - gap(b)).slice(0, 1);
  return { leaders, gap, line: Math.min(...leaders.map(gap)) };
}

// Reposition this body for each probe, so its old square cannot obstruct the attack.
export function atEdge(s: BattleState, unit: BattleUnit, incoming = threats()) {
  if (incoming(s, unit)) return false;
  return neighbors(unit).some(tile => {
    if (tile.column < 0 || tile.row < 0 || tile.column >= GRID.columns || tile.row >= GRID.rows ||
        rubbleAt(s, tile) || s.units.some(u => onBoard(u) && !distance(tile, u))) return false;
    const probe = { ...unit, ...tile };
    return incoming({ ...s, units: s.units.map(u => u === unit ? probe : u) }, probe) > 0;
  });
}

export function finishEngagement(s: BattleState): BattleState {
  const { leaders } = formationLine(s);
  const incoming = threats();
  const formedUp = !s.enemyCouldAdvance || leaders.some(u => incoming(s, u) || atEdge(s, u, incoming));
  const enemy = (id: string) => s.units.some(u => u.id === id && u.faction === "enemy");
  const hit = (h: { targetId: string; damage: number }) => h.damage > 0 && !enemy(h.targetId);
  const dealt = s.log.slice(s.enemyPhaseStart ?? 0).some(e =>
    e.type === "attack" ? enemy(e.attackerId) && hit(e) :
    e.type === "cast" && enemy(e.casterId) && e.hits.some(hit));
  return { ...s, formedUp, quietPhases: formedUp && !dealt ? (s.quietPhases ?? 0) + 1 : 0,
    enemyCouldAdvance: false, enemyPhaseStart: s.log.length };
}
