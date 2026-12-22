import type { BattleState, BattleUnit } from "./battleState";
import { distance } from "./combat";
import { moveUnitById } from "./movement";
import { movementOptions } from "./reachability";
import { fortifyGroup, previewSkillById, skillOptions } from "./skills";
import { isInBattle } from "./resolution";

const share = (unit: BattleUnit) => unit.hp / unit.maxHp;

export function priestSupport(state: BattleState, enemy: BattleUnit) {
  if (enemy.hasAttacked) return;
  const sanctuary = enemy.skills.find(s => s.effect.type === "fortify" && s.effect.stat === "resistance");
  if (!sanctuary || fortifyGroup(state, enemy).length < 2) return;
  const mend = enemy.skills.find(s => s.effect.type === "heal");
  const patient = mend && skillOptions(state, enemy.id, mend.id)
    .sort((a, b) => share(a.hit) - share(b.hit))[0];
  const skill = patient ? mend : sanctuary;
  return previewSkillById(state, enemy.id, skill.id, patient?.hit.id ?? enemy.id)?.result;
}

export function healAlly(state: BattleState, user: BattleUnit) {
  const heal = user.skills.find(s => s.effect.type === "heal");
  if (!heal || user.hasAttacked || user.silencePhases || user.channel || Object.hasOwn(user.cooldowns, heal.id)) return;
  const patients = state.units.filter(u => u !== user && u.faction === user.faction && isInBattle(u) && share(u) < .5)
    .sort((a, b) => share(a) - share(b));
  const positions = [user, ...movementOptions(state, user.id).sort((a, b) => a.steps - b.steps)];
  for (const patient of patients) {
    const tile = positions.find(t => distance(t, patient) <= heal.range);
    if (!tile) continue;
    const moved = tile === user ? state : moveUnitById(state, user.id, tile);
    const result = previewSkillById(moved, user.id, heal.id, patient.id);
    if (result) return result.result;
  }
}
