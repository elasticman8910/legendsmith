import { challengedBy } from "./circleEffects";
import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit, Tile } from "./battleState";
import { isInBattle } from "./resolution";
import { dealDamage, spendAction } from "./combat";
import { distance, hitResult, shotPath } from "./impact";
import { canUseAction } from "./ice";
import { reach } from "./elements";
import { blockedShot, breakRubble, damageRubble, physical, rubbleAt } from "./rubble";
import { inAttackRange, inLine } from "./thrust";

export function rubbleTargets(state: BattleState, user: BattleUnit, skill?: Skill) {
  if (challengedBy(user) || user.recklessAgain || skill?.reckless || !state.rubble?.length || state.outcome || state.phase !== user.faction || !isInBattle(user) ||
      user.channel || user.hasAttacked || user.hasActed || user.blinded || user.chill === 3) return [];
  if (skill && (skill.dive || skill.ordinary_hit || !user.skills.some(s => s.id === skill.id) || !physical(skill) || skill.area || !canUseAction(user) ||
      user.silencePhases || Object.hasOwn(user.cooldowns, skill.id))) return [];
  return state.rubble.filter(rock => {
    if (blockedShot(state, user, rock)) return false;
    if (skill ? distance(user, rock) > reach(user, skill.range) : !inAttackRange(user, user, rock)) return false;
    if (!skill && user.weapon?.pattern === "line") return true;
    return !state.rules.line_of_sight || !shotPath(user, rock).some(t =>
      state.units.some(u => u.id !== user.id && isInBattle(u) && !u.stealth?.hidden && !distance(u, t)));
  });
}

export function previewRubble(state: BattleState, user: BattleUnit, tile: Tile, skill?: Skill) {
  const rock = rubbleTargets(state, user, skill).find(r => !distance(r, tile));
  if (!rock) return null;
  const broken = skill ? breakRubble(state, [rock]) : damageRubble(state, user, [rock]);
  // A lance can pass through one bystander before reaching the first rock.
  const bystander = !skill && user.weapon?.pattern === "line" ? inLine(state, user, rock)[0] : undefined;
  const hit = bystander && hitResult(user, bystander, state.rules.second_hit, bystander, 0, undefined, state);
  const result = hit ? dealDamage(broken, user.id, hit.hit.id, hit)
    : spendAction(broken, user.id, rock, skill);
  return { rock, left: rubbleAt(broken, rock)?.stacks ?? 0, hit, result };
}

export function obstacleTarget<T extends Tile>(state: BattleState, enemy: BattleUnit, positions: T[], allies: BattleUnit[]) {
  if (!state.rubble?.length || !allies.length || enemy.hasAttacked) return;
  const closest = allies.slice().sort((a, b) => distance(enemy, a) - distance(enemy, b))[0];
  for (const tile of positions) {
    const user = { ...enemy, ...tile };
    // A rock is between the two units if a shortest grid path passes through it.
    for (const rock of rubbleTargets(state, user)) {
      if (distance(enemy, rock) + distance(rock, closest) !== distance(enemy, closest)) continue;
      if (user.weapon?.pattern === "line" && inLine(state, user, rock).some(u => u.faction === user.faction)) continue;
      return { tile, rock };
    }
  }
}
