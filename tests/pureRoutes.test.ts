import { expect, test } from "vitest";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup, enemyFor } from "../src/translate/standaloneParty";
import { get, at } from "./lightningSetup";

type Square = [number, number];
type Play = [string, string | Square | ["whirlwind", number, number] |
  ["blink_strike", number, number, number, number] | ["bull_rush", number, number, string], Square?];
type Route = { skill: string; formation: Square[]; turns: Play[][] };

const routes: Route[] = [
  { skill: "whirlwind", formation: [[4, 8], [5, 8], [7, 9], [4, 9]], turns: [
    [],
    [["fighter", ["whirlwind", 4, 3], [4, 4]], ["mage", [5, 4], [4, 7]]],
    [["scout", "enemy_monk", [8, 5]], ["mage", "enemy_monk", [7, 7]]],
    [["mage", [6, 6], [7, 9]], ["guard", "enemy_monk", [6, 6]], ["scout", "enemy_monk", [5, 7]]],
    [["scout", "enemy_monk", [5, 9]], ["guard", "enemy_scout", [7, 7]]],
    [["scout", "enemy_scout", [8, 8]], ["guard", "revive mage", [8, 9]], ["mage", [6, 6]]],
    [["scout", "enemy_fighter", [7, 6]], ["guard", "enemy_fighter", [8, 7]], ["mage", "enemy_guard"]],
    [["mage", [6, 9], [9, 8]]],
  ] },
  { skill: "blink_strike", formation: [[2, 8], [5, 9], [6, 8], [7, 8]], turns: [
    [],
    [["mage", [6, 3], [6, 6]], ["scout", ["blink_strike", 5, 3, 5, 2], [5, 4]]],
    [["guard", "enemy_monk", [5, 6]], ["mage", "enemy_scout", [6, 7]], ["scout", "enemy_fighter", [6, 3]]],
    [["fighter", "revive mage", [5, 7]], ["guard", "enemy_monk", [5, 3]], ["mage", [6, 5], [4, 6]], ["scout", "enemy_fighter", [6, 5]]],
    [["fighter", "cut enemy_scout", [3, 7]], ["guard", "revive mage", [5, 6]], ["mage", "enemy_scout", [4, 7]], ["scout", "enemy_monk", [3, 4]]],
    [["guard", "enemy_monk", [6, 6]], ["scout", "enemy_monk", [6, 4]], ["mage", [5, 5], [6, 7]], ["fighter", "enemy_guard", [4, 7]]],
    [["fighter", "cut enemy_guard", [5, 8]], ["guard", "enemy_guard", [4, 7]]],
  ] },
  { skill: "bull_rush", formation: [[2, 9], [7, 9], [2, 8], [4, 8]], turns: [
    [["mage", [2, 1], [2, 5]], ["unit_monk", "wait", [4, 5]]],
    [["unit_monk", "slam enemy_fighter", [3, 4]], ["mage", "enemy_scout", [4, 6]]],
    [["mage", [3, 2], [5, 4]], ["unit_monk", ["bull_rush", 3, 2, "right"]]],
    [["unit_monk", "enemy_monk", [4, 4]], ["scout", "enemy_guard", [5, 6]]],
    [["scout", "revive mage", [6, 4]], ["mage", [5, 5], [8, 4]]],
    [["mage", "enemy_mage", [8, 2]], ["scout", "enemy_monk"]],
    [["mage", [7, 3], [9, 4]], ["scout", "enemy_monk", [6, 2]]],
  ] },
];

function act(s: BattleState, [id, action, move]: Play) {
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    state = moveUnit(state, ...move);
    expect(get(state, id)).toMatchObject(at(...move));
  }
  if (typeof action === "string") {
    const [verb, target] = action.split(" ");
    if (verb === "wait") return waitUnit(state);
    if (verb === "revive") return useItem(state, "smelling_salts", target);
    if (verb === "cut" || verb === "slam") return useSkill(state, verb === "cut" ? "sunder" : "body_slam", target);
    return attackUnit(state, action);
  }
  if (typeof action[0] === "number") return previewArea(state, id, "flame_cross", at(action[0], action[1]))!.result;
  const [skill, x, y] = action;
  const preview = previewArea(state, id, skill, at(x, y), action[0] === "bull_rush" ? action[3] : undefined,
    action[0] === "blink_strike" ? at(action[3], action[4]) : undefined)!;
  const { result, hits } = preview;
  if (skill === "whirlwind") {
    expect(hits.filter(h => !h.friendly && h.damage > 0)).toHaveLength(3);
  } else if ("blink" in preview) {
    expect(preview.blink.back).toBe(true);
    expect(hits[0].defeats).toBe(true);
    expect(get(result, id).stealth?.hidden).toBe(true);
    expect(result.log.at(-1)).toMatchObject({ type: "assassin_vanish", unitId: id });
  } else if ("rush" in preview) {
    expect(hits.filter(h => !h.friendly)).toHaveLength(2);
    expect(preview.rush.pushes.map(p => p.finish)).toEqual([false, true]);
    preview.rush.pushes.forEach((p, i) => expect(get(result, hits[i].hit.id)).toMatchObject(p.to));
  }
  return result;
}

test.each(routes)("level 20 $skill victory against the default five", ({ skill, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const party = defaultTicks(base).map(id => skill === "bull_rush" && id === "unit_guard" ? "unit_monk" : id);
  const initial = fieldLineup(base, 4, party, 20, {}, party,
    { unit_fighter: skill === "whirlwind" ? "sword" : "axe" }, enemyFor(base, 20));
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), {column, row});
  });
  let state = startBattle(initial, placing)!;
  for (const [i, actions] of turns.entries()) {
    if (i) state = endPhase(state);
    if (state.phase === "enemy") {
      for (let n = 0; n < 20; n++) {
        const next = nextEnemyAction(state);
        if (next === state) break;
        state = next;
      }
      state = endPhase(state);
    }
    for (const play of actions) {
      const next = act(state, play);
      expect(next).not.toBe(state);
      state = waitUnit(next);
    }
  }
  expect(turns.flat().some(([, a]) => Array.isArray(a) && a[0] === skill)).toBe(true);
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
});
