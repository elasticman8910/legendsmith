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
    [],
    [["mage", [4, 2], [4, 6]], ["fighter", ["whirlwind", 5, 3], [4, 4]], ["guard", "+protect", [4, 7]], ["scout", "+blink 6 3 6 4", [6, 5]]],
    [["mage", "+storm enemy_guard"], ["guard", "+challenge", [4, 4]], ["scout", "enemy_scout", [5, 5]]],
    [["guard", "enemy_guard", [6, 3]], ["mage", [6, 6], [4, 7]], ["scout", "enemy_fighter", [6, 6]]],
    [["guard", "+protect", [6, 5]], ["scout", "enemy_monk", [4, 5]], ["mage", "enemy_monk", [6, 6]]],
    [["scout", "+blink 6 7 6 8", [7, 7]], ["guard", "revive mage", [5, 6]]],
    [["mage", [7, 6], [5, 4]], ["scout", "enemy_monk", [6, 6]]],
  ] },
  { skill: "blink_strike", formation: [[2, 8], [5, 9], [6, 8], [7, 8]], seed: 22, turns: [
    [["mage", "+walk", [7, 5]], ["guard", "+protect", [5, 8]], ["fighter", "+walk", [2, 5]], ["scout", "+hide", [6, 3]]],
    [["mage", "+storm enemy_mage", [7, 2]], ["fighter", "+spin 5 2", [4, 3]], ["scout", ["blink_strike", 5, 1, 5, 0], [6, 1]], ["guard", "+challenge", [4, 6]]],
    [["guard", "enemy_fighter", [4, 3]], ["mage", [5, 2], [6, 3]], ["scout", "enemy_guard", [5, 4]]],
    [["guard", "revive fighter", [5, 1]], ["scout", "enemy_monk", [2, 3]], ["mage", "enemy_monk", [4, 4]]],
    [["guard", "+challenge", [4, 3]], ["scout", "enemy_monk", [2, 6]], ["fighter", "revive mage", [3, 4]]],
    [["scout", "enemy_monk", [4, 6]], ["guard", "enemy_monk", [5, 5]], ["mage", "+walk", [2, 5]], ["fighter", "+spin 3 4", [5, 4]]],
    [["guard", "+protect", [4, 4]], ["fighter", "+walk", [3, 7]], ["scout", "enemy_scout", [3, 9]]],
    [["fighter", "+walk", [4, 9]], ["guard", "+walk", [7, 4]]],
    [["fighter", "+spin 6 5", [4, 5]]],
  ] },
  { skill: "bull_rush", formation: [[2, 9], [7, 9], [2, 8], [4, 8]], seed: 115, turns: [
    [["scout", "+hide", [5, 6]], ["mage", [2, 1], [2, 5]]],
    [["mage", "+storm enemy_mage", [4, 5]], ["fighter", "+spin 2 3", [2, 5]], ["unit_monk", "+walk", [3, 6]], ["scout", "+blink 4 1 4 0", [5, 1]]],
    [["unit_monk", ["bull_rush", 3, 3, "left"]], ["scout", "revive mage", [4, 4]], ["fighter", "enemy_fighter", [2, 4]]],
    [["unit_monk", "slam enemy_monk"], ["mage", [2, 3]], ["scout", "enemy_monk", [3, 2]]],
    [["unit_monk", "enemy_scout"], ["scout", "+blink 3 3 3 2", [2, 3]]],
    [["unit_monk", "enemy_scout", [2, 3]], ["scout", "enemy_scout", [1, 4]]],
    [["unit_monk", "+recover"], ["scout", "enemy_scout", [2, 7]]],
    [["unit_monk", "enemy_guard", [1, 2]], ["scout", "+blink 1 3 0 3", [1, 4]]],
    [["unit_monk", "+recover"], ["scout", "enemy_scout", [1, 4]]],
    [["unit_monk", "enemy_guard", [0, 3]], ["scout", "enemy_guard", [0, 5]]],
    [["unit_monk", "slam enemy_guard"]],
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
