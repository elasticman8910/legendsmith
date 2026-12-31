import { enemyWeights as w } from "../../translate/enemyWeights";
import type { BattleState, BattleUnit } from "./battleState";
import { attackSource, hitResult, shotPath, distance } from "./combat";
import { moveLeft } from "./ice";
import { movementOptions } from "./reachability";
import { isInBattle } from "./resolution";
import { blockedShot } from "./rubble";
import { inAttackRange } from "./thrust";

export function exposure(hp: number, maxHp: number, incoming: number) {
  return w.exposure * Math.min(hp, incoming) + (incoming >= hp ? w.lethal * maxHp : 0);
}

// Many different aims leave identical movement and ordinary attack possibilities.
// Cache only for this one decision, never across turns or battles.
export function threats(onlyAttacker?: string) {
  const cache = new Map<string, number>();
  return (state: BattleState, target: BattleUnit) => {
    if (target.stealth?.hidden || !isInBattle(target) || state.outcome) return 0;
    // Out of ordinary reach even on an empty board. This also avoids building
    // large cache keys for every setup and facing while the sides close.
    if (!state.units.some(u => u.faction === "ally" && isInBattle(u) &&
        distance(u, target) <= moveLeft({ ...u, iceMove: undefined, mountedSpent: undefined }) + u.stats.range)) return 0;
    const key = [target.id, target.rune, target.pierced?.cut, target.facing, target.hp, target.shield?.fraction, target.fortifyBonus,
      target.sanctuary, target.aegis, target.elementalShield, !!target.channel, state.rubble?.map(t => [t.column,t.row]).join(),
      ...state.units.map(u => [u.column,u.row,u.facing,!!u.shield?.holding,!!u.confronting,u.hp,u.chill,
        u.challenged,u.weakened,!!u.pinned,!!u.blinded,u.dazzled,!!u.channel,u.stealth?.hidden,!!u.haste,!!u.lifelink].join())].join("|");
    const cached = cache.get(key);
    if (cached !== undefined) return cached;
    const units = state.units.map(u => u.faction === "enemy" ? u : {
      ...u, hasMoved: false, hasActed: false, hasAttacked: false, iceMove: undefined, mountedSpent: undefined,
    });
    const next = { ...state, units, phase: "ally" as const };
    let total = 0;
    for (const u of units) {
      if (onlyAttacker && u.id !== onlyAttacker) continue;
      if (u.faction !== "ally" || !isInBattle(u) || u.stealth?.hidden || u.channel || u.blinded ||
          (u.challenged && u.challenged !== target.id) || u.chill === 3 || u.companion?.mountOnly || distance(u, target) > moveLeft(u) + u.stats.range) continue;
      let best = 0;
      for (const tile of [u, ...movementOptions(next, u.id)]) {
        if (!inAttackRange(u, tile, target) || blockedShot(next, tile, target)) continue;
        if (state.rules.line_of_sight && u.weapon?.pattern !== "line" && shotPath(tile, target).some(t =>
          units.some(o => o !== u && isInBattle(o) && !o.stealth?.hidden && !distance(t, o)))) continue;
        const source = { ...attackSource(next, u), hasMoved: tile !== u, column: tile.column, row: tile.row };
        const hit = hitResult(source, target, state.rules.second_hit, target, 0, undefined, next);
        best = Math.max(best, target.hp - hit.targetHpAfter);
        if (!u.skills.some(s => s.effect.type === "backstab" || s.effect.type === "pack_tactics") && !target.shield) break;
      }
      total += best;
      if (total >= target.hp) break;
    }
    cache.set(key, total);
    return total;
  };
}
