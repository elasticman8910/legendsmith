import type { BattleState, BattleUnit } from "../core/battleState";
import { shieldCovers } from "../core/impact";

export function behindShield(events: BattleState["log"], units: BattleUnit[], target: BattleUnit, hp: number) {
  for (const event of events) {
    if (event.type !== "attack" && event.type !== "cast") continue;
    const hit = event.type === "attack" ? event : event.hits.find(h => h.targetId === target.id && h.targetHpAfter <= hp);
    if (!hit || hit.targetId !== target.id || hit.targetHpAfter > hp) continue;
    const user = units.find(u => u.id === (event.type === "attack" ? event.attackerId : event.casterId));
    if (!user) return false;
    const sword = event.type === "cast" && "sword" in hit;
    const skill = sword ? undefined : user.skills.find(s => s.name === event.skill);
    if (skill?.break_guard || (skill ? "magic" in skill.effect : user.attackType === "magic")) return false;
    if (event.type === "attack") return shieldCovers(user, target, units.find(u => u.id === event.aimedId) ?? target);
    return shieldCovers(sword ? event.landing! : event.origin, target, skill?.area?.shape === "charged" ? event.centre : target);
  }
  return false;
}
