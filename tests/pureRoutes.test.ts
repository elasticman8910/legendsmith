import { extraPlay } from "./routeActions";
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
type Route = { seed: number; skill: string; formation: Square[]; turns: Play[][] };

const routes: Route[] = [
  { skill: "whirlwind", formation: [[4, 8], [5, 8], [7, 9], [4, 9]], seed: 22, turns: [
    [["scout", "+hide"], ["guard", "+protect", [4, 7]]],
    [["scout", "+blink 6 3 7 3", [7, 4]], ["fighter", ["whirlwind", 5, 4], [4, 5]], ["mage", [4, 3], [4, 6]], ["guard", "+challenge", [3, 5]]],
    [["mage", "enemy_fighter", [2, 7]], ["guard", "enemy_fighter"], ["fighter", "enemy_fighter", [2, 4]], ["scout", "enemy_monk", [7, 0]]],
    [["guard", "enemy_fighter", [3, 6]], ["mage", [2, 6], [1, 9]], ["fighter", "+walk", [4, 3]], ["scout", "enemy_monk"]],
    [["fighter", "enemy_guard", [3, 0]], ["scout", "+blink 8 1 8 0", [9, 1]], ["mage", "+walk", [1, 6]], ["guard", "+protect", [1, 5]]],
    [["scout", "enemy_monk", [9, 1]], ["guard", "+challenge", [2, 3]], ["mage", [2, 1], [2, 4]], ["fighter", "enemy_guard", [1, 1]]],
    [["mage", "enemy_guard", [2, 2]], ["fighter", "+walk", [4, 0]], ["guard", "+protect", [2, 1]]],
    [["guard", "+walk", [5, 1]], ["mage", [7, 0], [5, 2]], ["fighter", "enemy_monk", [6, 1]]],
  ] },
  { skill: "blink_strike", formation: [[2, 8], [5, 9], [6, 8], [7, 8]], seed: 22, turns: [
    [["fighter", "+walk", [2, 4]], ["guard", "+protect", [6, 9]], ["mage", "+walk", [7, 5]], ["scout", "+hide", [6, 4]]],
    [["mage", [3, 3], [7, 3]], ["scout", ["blink_strike", 5, 1, 5, 0], [5, 2]], ["fighter", "+spin 2 4", [2, 6]]],
    [["mage", "+storm enemy_monk", [8, 2]], ["guard", "+protect"], ["scout", "enemy_fighter", [3, 3]]],
    [["guard", "+walk", [5, 7]], ["scout", "enemy_monk", [6, 2]]],
    [["scout", "enemy_monk"], ["guard", "+protect", [8, 7]]],
    [["scout", "enemy_monk", [8, 2]], ["guard", "+walk", [7, 5]]],
    [["guard", "revive scout", [8, 3]]],
    [["scout", "enemy_monk", [6, 2]], ["guard", "+challenge"]],
    [["scout", "enemy_monk", [6, 3]], ["guard", "+protect", [5, 3]]],
    [["guard", "+bash enemy_guard", [5, 4]], ["scout", "enemy_guard", [7, 4]]],
    [["guard", "+challenge", [5, 3]], ["scout", "enemy_guard", [5, 4]]],
    [["guard", "+protect", [5, 5]], ["scout", "+hide", [4, 6]]],
    [["scout", "enemy_guard", [5, 7]]],
  ] },
  { skill: "bull_rush", formation: [[2, 9], [7, 9], [2, 8], [4, 8]], seed: 115, turns: [
    [["unit_monk", "+walk", [4, 5]], ["scout", "+hide"], ["mage", [2, 1], [2, 5]], ["fighter", "+walk", [3, 6]]],
    [["fighter", "+spin 3 1", [3, 2]], ["mage", "+storm enemy_guard", [2, 2]]],
    [["unit_monk", ["bull_rush", 4, 2, "left"]], ["scout", "+blink 4 6 4 7", [5, 6]], ["fighter", "revive mage", [3, 2]]],
    [["scout", "revive unit_monk", [5, 3]], ["fighter", "enemy_scout", [5, 4]], ["mage", [4, 5], [2, 5]]],
    [["unit_monk", "+recover"], ["scout", "+hide", [1, 4]], ["fighter", "+spin 5 9", [5, 8]], ["mage", "+storm enemy_guard", [0, 4]]],
    [["unit_monk", "slam enemy_guard", [1, 3]], ["fighter", "cut enemy_fighter", [3, 8]], ["scout", "+blink 0 2 1 2", [0, 0]]],
    [["unit_monk", "+recover"], ["scout", "enemy_monk"], ["fighter", "+walk", [1, 6]]],
    [["unit_monk", "slam enemy_guard", [0, 2]], ["scout", "enemy_monk", [1, 0]], ["fighter", "cut enemy_monk", [1, 2]]],
    [["fighter", "+walk", [2, 0]]],
    [["unit_monk", "slam enemy_monk", [0, 1]]],
  ] },
];

function act(s: BattleState, [id, action, move]: Play) {
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    state = moveUnit(state, ...move);
    expect(get(state, id)).toMatchObject(at(...move));
  }
  if (typeof action === "string" && action.startsWith("+")) return extraPlay(state, id, action);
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

test.each(routes)("level 20 $skill victory against the default five", ({ seed, skill, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const party = defaultTicks(base).map(id => skill === "bull_rush" && id === "unit_guard" ? "unit_monk" : id);
  const initial = fieldLineup(base, 4, party, 20, {}, party,
    { unit_fighter: skill === "whirlwind" ? "sword" : "axe" }, enemyFor(base, 20));
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), {column, row});
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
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
