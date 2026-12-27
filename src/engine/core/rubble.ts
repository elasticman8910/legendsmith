import type { BattleState, BattleUnit, Tile } from "./battleState";
import type { Skill } from "../../translate/skillRegistry";
import { secondHitStrength } from "./impact";
import { groupId } from "./creatures";
import { onBoard } from "./resolution";

export type Rubble = Tile & { ownerId: string; stacks: number };

export function rubbleAt(state: Pick<BattleState, "rubble">, tile: Tile) {
  return state.rubble?.find(r => r.column === tile.column && r.row === tile.row);
}

// Only straight shots use this check. A diagonal ray checks each tile as it travels.
export function blockedShot(state: BattleState, from: Tile, to: Tile) {
  const between = (n: number, a: number, b: number) => n > Math.min(a, b) && n < Math.max(a, b);
  return !!state.rubble?.some(r =>
    (from.column === to.column && r.column === from.column && between(r.row, from.row, to.row)) ||
    (from.row === to.row && r.row === from.row && between(r.column, from.column, to.column)));
}

function reduceStacks(state: BattleState, matches: (rock: Rubble) => boolean, amount: number) {
  if (!state.rubble?.some(matches)) return state;
  const rubble = state.rubble.flatMap(r => {
    if (!matches(r)) return [r];
    return amount >= r.stacks ? [] : [{ ...r, stacks: r.stacks - amount }];
  });
  return { ...state, rubble };
}

export function decayRubble(state: BattleState) {
  return reduceStacks(state, r => state.units.some(u => u.id === r.ownerId && u.faction === state.phase), 1);
}

export function breakRubble(state: BattleState, tiles: Tile[], hits = 1) {
  return reduceStacks(state, r => tiles.some(t => t.column === r.column && t.row === r.row), hits);
}

// An ordinary attack checks Speed against the unit that last raised the rubble.
export function damageRubble(state: BattleState, user: BattleUnit, tiles: Tile[]) {
  if (!state.rubble?.length) return state;
  for (const tile of tiles) {
    const rock = rubbleAt(state, tile);
    if (!rock) continue;
    const owner = state.units.find(u => u.id === rock.ownerId);
    const twice = state.rules.second_hit && owner && secondHitStrength(user.exactSpeed, owner.exactSpeed) > 0;
    return breakRubble(state, [tile], twice ? 2 : 1);
  }
  return state;
}

export function physical(skill: Skill) {
  return skill.effect.type === "damage" && !("magic" in skill.effect);
}

// Check occupancy before damage, so even a lethal hit leaves the square clear.
export function areaGround(before: BattleState, after: BattleState, user: BattleUnit, skill: Skill, tiles: Tile[]) {
  if (skill.cleanse) return breakRubble(after, tiles, 3);
  if (skill.area?.shape === "charged" && user.weapon?.id === "bow") return breakRubble(after, tiles.slice(-1));
  if (physical(skill)) return breakRubble(after, tiles);
  if (skill.area?.shape !== "wall") return after;
  const rubble = [...(after.rubble ?? [])];
  for (const { column, row } of tiles) {
    if (before.units.some(u => onBoard(u) && u.column === column && u.row === row)) continue;
    const index = rubble.findIndex(r => r.column === column && r.row === row);
    const stacks = Math.min(3, (rubble[index]?.stacks ?? 0) + 1);
    const next = { column, row, ownerId: groupId(user), stacks };
    if (index < 0) rubble.push(next);
    else rubble[index] = next;
  }
  return { ...after, rubble };
}
