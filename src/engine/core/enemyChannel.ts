import { areaHits, areaCentres } from "./area";
import { channelMarks, type ChannelTarget } from "./channel";
import { canTarget } from "./status";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { unsafeBurn } from "./enemyArea";
import { distance, skillImpact } from "./combat";
import { skillOptions } from "./skills";

type Position = Tile & { steps: number };
function order(a: Tile, b: Tile) {
  return a.row - b.row || a.column - b.column;
}

export function safePositions(state: BattleState, enemy: BattleUnit, positions: Position[]) {
  const threats = channelMarks(state).filter(m => m.skill.effect.type !== "prayer" && m.caster.faction !== enemy.faction && m.followed !== enemy.id);
  if (!threats.length) return positions;
  const safe = positions.filter(tile => !threats.some(m => m.tiles.some(t => !distance(tile, t))));
  return safe.length ? safe : positions;
}

function fromTile(state: BattleState, enemy: BattleUnit, tile: Position) {
  const caster = { ...enemy, column: tile.column, row: tile.row };
  const units = state.units.map(u => u === enemy ? caster : u);
  return { caster, ready: { ...state, units } };
}

export function spellAction(state: BattleState, enemy: BattleUnit, positions: Position[]) {
  if (enemy.silencePhases || enemy.hasAttacked || enemy.channel) return;
  const skills = enemy.skills.filter(s => !Object.hasOwn(enemy.cooldowns, s.id));
  const shot = skills.find(s => s.silence);
  const spells = skills.filter(s => s.channel);
  if (!shot && !spells.length) return;
  const tiles = positions.slice().sort((a,b) => a.steps - b.steps || order(a,b));
  if (shot) {
    const threats = channelMarks(state).filter(m => m.caster.faction !== enemy.faction).map(m => ({
      target: m.caster,
      count: areaHits(state, m.caster, m.skill, m.centre).filter(h => !h.friendly).length,
    })).sort((a,b) => b.count - a.count || order(a.target, b.target));
    for (const { target } of threats) {
      for (const tile of tiles) {
        const { ready, caster } = fromTile(state, enemy, tile);
        if (skillOptions(ready, enemy.id, shot.id).some(o => o.aimed === target && o.hit === target)) {
          if (shot.effect.type === "damage") {
            const hit = skillImpact(caster, target, shot.effect, target, shot.contact);
            if (unsafeBurn(enemy, [hit])) continue;
          }
          return { tile, shot, targetId: target.id };
        }
      }
    }
  }
  let best: { tile: Position; skillId: string; target: ChannelTarget; count: number } | undefined;
  for (const tile of tiles) {
    const { caster, ready } = fromTile(state, enemy, tile);
    for (const skill of spells) {
      for (const centre of areaCentres(caster, skill)) {
        const hits = areaHits(ready, caster, skill, centre);
        const count = hits.filter(h => !h.friendly).length;
        if (count < 2 || count * 2 < hits.length) continue;
        const followed = !caster.blinded && hits.find(h => !h.friendly && !h.hit.companion?.mountOnly && canTarget(caster, h.hit) && !distance(h.hit, centre));
        if (best && (count < best.count || (count === best.count &&
          (!followed || best.target.kind === "unit")))) continue;
        const target: ChannelTarget = followed ? { kind: "unit", unitId: followed.hit.id } : { kind: "area", centre };
        best = { tile, target, skillId: skill.id, count };
      }
    }
  }
  return best;
}
