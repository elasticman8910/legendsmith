import { areaHits, areaCentres } from "./area";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import type { hitResult } from "./combat";

type Position = Tile & { steps: number };
type Hit = ReturnType<typeof hitResult>;

export function unsafeBurn(user: BattleUnit, hits: Hit[]) {
  const cost = hits.reduce((sum, hit) => sum + (hit.burn ?? 0), 0);
  return cost >= user.hp && !hits.some(hit => hit.burn && hit.defeats);
}

function value(hit: Hit) {
  if (hit.hit.companion?.kind === "horse") return 0;
  return hit.hit.hp - hit.targetHpAfter - (hit.burn ?? 0) + (hit.defeats ? 20 : 0);
}

export function chooseCast(state: BattleState, enemy: BattleUnit, positions: Position[], attacks: Hit[]) {
  const ready = enemy.skills.filter(s => s.area && !s.channel && !Object.hasOwn(enemy.cooldowns, s.id));
  if (!ready.length || enemy.channel || enemy.silencePhases || enemy.hasAttacked) return;
  let score = Math.max(0, ...attacks.map(value));
  let best: { tile: Position; centre: Tile; skillId: string } | undefined;
  // Keep the first equal score: shortest move, board order, skill order, centre in board order.
  const sorted = positions.slice().sort((a,b) => a.steps - b.steps || a.row - b.row || a.column - b.column);
  for (const tile of sorted) {
    const caster = { ...enemy, column: tile.column, row: tile.row };
    const units = state.units.map(u => u === enemy ? caster : u);
    for (const skill of ready) {
      for (const centre of areaCentres(caster, skill)) {
        const hits = areaHits({ ...state, units }, caster, skill, centre);
        if (unsafeBurn(enemy, hits)) continue;
        if (hits.filter(h => h.friendly).length * 2 > hits.length) continue;
        const net = hits.reduce((sum, h) => sum + (h.friendly ? -value(h) : value(h)), 0);
        if (net > score) {
          score = net;
          best = { tile, centre, skillId: skill.id };
        }
      }
    }
  }
  return best;
}
