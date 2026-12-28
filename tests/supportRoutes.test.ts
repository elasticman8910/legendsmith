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
type Play = [string, string | Square | [string, string?], Square?];
type Route = { seed: number; skill: string; formation: Square[]; turns: Play[][] };

const routes: Route[] = [
  { skill: "archmage_firestorm", formation: [[2, 8], [4, 8], [7, 9], [7, 8]], seed: 129, turns: [
    [["scout", "+hide"], ["guard", "+protect", [3, 8]]],
    [["mage", ["archmage_firestorm", "enemy_monk"], [7, 6]], ["fighter", "+spin 3 4", [3, 5]], ["scout", "+walk", [6, 7]], ["guard", "+challenge", [3, 5]]],
    [["scout", "+blink 6 6 6 5"], ["mage", [6, 0], [7, 3]], ["guard", "enemy_fighter"], ["fighter", "enemy_monk", [5, 6]]],
    [["scout", "enemy_scout", [3, 6]], ["mage", "+walk", [7, 4]]],
    [["scout", "+hide", [1, 5]], ["mage", [4, 0], [6, 2]]],
    [["scout", "+blink 5 2 5 3", [4, 3]], ["mage", "enemy_guard", [3, 2]]],
    [["mage", [2, 1], [1, 3]], ["scout", "enemy_guard", [3, 1]]],
    [["mage", "+walk", [2, 3]]],
    [["mage", [5, 0], [2, 0]]],
  ] },
  { skill: "hex", formation: [[4, 8], [5, 8], [3, 9], [3, 8]], seed: 103, turns: [
    [["scout", "+hide", [5, 6]]],
    [["mage", ["hex", "enemy_fighter"], [2, 7]], ["unit_mage_speed", [2, 4], [3, 7]], ["fighter", "+spin 4 3", [4, 5]], ["scout", "+blink 5 3 5 4", [6, 2]]],
    [["mage", "+storm enemy_fighter", [1, 5]], ["unit_mage_speed", "+storm enemy_fighter", [4, 6]], ["scout", "revive fighter", [4, 2]]],
    [["mage", [3, 6], [4, 5]], ["scout", "enemy_monk", [7, 3]], ["fighter", "revive unit_mage_speed", [5, 6]]],
    [["mage", "+walk", [6, 6]], ["unit_mage_speed", [6, 1], [5, 4]], ["scout", "+blink 6 1 7 1", [8, 1]], ["fighter", "+spin 6 2", [5, 3]]],
    [["mage", [6, 0], [6, 3]], ["unit_mage_speed", "+storm enemy_guard", [5, 2]], ["scout", "enemy_monk", [5, 0]], ["fighter", "enemy_guard", [7, 1]]],
    [["mage", "enemy_guard", [8, 2]]],
  ] },
  { skill: "challenge", formation: [[6, 8], [3, 8], [5, 8], [6, 9]], seed: 103, turns: [
    [["scout", "+hide", [5, 3]], ["fighter", "+walk", [6, 4]], ["mage", "+walk", [6, 6]], ["guard", "+walk", [3, 5]]],
    [["scout", "+blink 5 1 5 0", [5, 2]], ["fighter", "+spin 3 1", [3, 3]], ["mage", [4, 2], [4, 5]], ["guard", ["challenge"], [3, 2]]],
    [["scout", "enemy_monk", [4, 3]], ["fighter", "revive guard", [2, 2]], ["mage", "+storm enemy_scout", [6, 4]]],
    [["scout", "enemy_monk", [5, 1]], ["fighter", "enemy_monk", [5, 3]], ["guard", "enemy_monk", [4, 2]]],
    [["scout", "+blink 5 2 6 2", [7, 2]], ["fighter", "+spin 3 6", [4, 6]], ["guard", "revive mage", [5, 4]]],
    [["scout", "enemy_guard", [3, 0]], ["fighter", "enemy_fighter", [2, 5]], ["mage", [3, 2], [3, 4]], ["guard", "+protect", [3, 5]]],
    [["scout", "enemy_guard", [1, 1]], ["fighter", "+walk", [2, 2]], ["mage", "+storm enemy_guard", [2, 3]], ["guard", "+walk", [1, 4]]],
    [["scout", "+blink 1 0 0 0", [1, 2]], ["fighter", "+spin 2 0", [1, 1]], ["guard", "+bash enemy_guard", [1, 1]]],
  ] },
  { skill: "prayer", formation: [[4, 8], [5, 8], [3, 9], [3, 8]], seed: 22, turns: [
    [["scout", "+hide", [5, 6]]],
    [["fighter", "+spin 4 3", [4, 5]], ["mage", [5, 4], [5, 8]], ["scout", "+blink 2 3 2 2", [3, 3]]],
    [["mage", "+storm enemy_monk", [5, 5]], ["fighter", "cut enemy_fighter", [6, 2]]],
    [["fighter", "enemy_scout", [6, 4]], ["unit_acolyte", "enemy_monk", [3, 6]]],
    [["fighter", "revive mage", [6, 5]], ["unit_acolyte", ["prayer"], [6, 6]]],
    [["fighter", "+spin 5 7", [5, 7]], ["mage", [4, 6]], ["unit_acolyte", "enemy_guard"]],
    [["fighter", "cut enemy_monk"], ["mage", "enemy_guard", [5, 4]], ["unit_acolyte", "enemy_guard", [7, 4]]],
    [["mage", [6, 5], [4, 4]], ["fighter", "enemy_monk", [7, 5]]],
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
    if (verb === "revive") return useItem(state, "smelling_salts", target);
    if (verb === "cut") return useSkill(state, "sunder", target);
    return attackUnit(state, action);
  }
  if (typeof action[0] === "number") {
    const p = previewArea(state, id, "flame_cross", at(action[0], action[1] as number))!;
    return p.result;
  }
  const [skill, target] = action as [string, string?];
  if (skill === "hex") return useSkill(state, skill, target!);
  return previewArea(state, id, skill, get(state, target ?? id), target)!.result;
}

function enemies(state: BattleState) {
  for (let n = 0; n < 20 && !state.outcome; n++) {
    const next = nextEnemyAction(state);
    if (next === state) break;
    state = next;
  }
  return state;
}

// Replay just the enemy phase without the marks to prove two attackers changed targets.
function protectedMage(start: BattleState, result: BattleState) {
  const marked = start.units.filter(u => u.challenged === "guard").map(u => u.id);
  if (marked.length < 2) return false;
  const comparison = enemies({ ...start, units: start.units.map(u => ({ ...u, challenged: undefined })) });
  const attacks = comparison.log.slice(start.log.length).flatMap(e =>
    e.type === "attack" && e.targetId === "mage" && marked.includes(e.attackerId) ? [e.attackerId] : []);
  return new Set(attacks).size >= 2 && get(result, "mage").hp === get(start, "mage").hp &&
    get(start, "mage").hp < get(start, "guard").hp;
}

test.each(routes)("level 20 $skill victory against the default five", ({ seed, skill, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const party = defaultTicks(base).map(id => id !== "unit_guard" ? id :
    skill === "hex" ? "unit_mage_speed" : skill === "prayer" ? "unit_acolyte" : id);
  const initial = fieldLineup(base, 4, party, 20, {}, party, {}, enemyFor(base, 20));
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), { column, row });
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  let protectedAlly = false;
  for (const [i, actions] of turns.entries()) {
    if (i) state = endPhase(state);
    if (state.phase === "enemy") {
      const result = enemies(state);
      if (skill === "challenge" && protectedMage(state, result)) protectedAlly = true;
      state = endPhase(result);
    }
    for (const play of actions) {
      const next = act(state, play);
      expect(next).not.toBe(state);
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  if (skill === "challenge") expect(protectedAlly).toBe(true);
  if (skill === "prayer") expect(state.log.some(e => e.type === "cast" && e.released && e.skill === "Prayer" &&
    e.hits.filter(h => h.healed && h.targetId !== e.casterId && get(state, h.targetId).faction === "ally").length >= 2)).toBe(true);
  if (skill === "archmage_firestorm") expect(state.log.some(e => e.type === "cast" && e.released &&
    e.casterId === "mage" && e.skill === "Firestorm" && e.hits.length === 1 && e.hits[0].focus === "Focus ×2" &&
    e.hits[0].damage > 0 && e.hits[0].targetId === "enemy_monk")).toBe(true);
  if (skill === "hex") expect(state.log.some((e, i) => e.type === "aid" && e.skill === "Hex" &&
    state.log.slice(i + 1).some(a => a.turn === e.turn && a.type === "cast" && a.casterId === "unit_mage_speed" &&
      a.hits.some(h => h.targetId === e.targetId && h.damage > 0)))).toBe(true);
});
