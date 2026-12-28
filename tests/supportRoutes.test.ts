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
    [["scout", "+hide"], ["guard", "+protect", [2, 7]]],
    [["scout", "+blink 6 3 6 4", [7, 4]], ["fighter", "+spin 4 6", [4, 6]], ["mage", ["archmage_firestorm", "enemy_monk"], [6, 7]], ["guard", "+challenge", [4, 7]]],
    [["guard", "+protect", [5, 6]], ["mage", [6, 1], [6, 5]], ["scout", "enemy_guard", [5, 2]]],
    [["guard", "+walk", [2, 6]], ["scout", "enemy_mage", [3, 4]], ["mage", "enemy_mage", [3, 5]], ["fighter", "cut enemy_mage", [2, 5]]],
    [["guard", "+challenge", [2, 3]], ["mage", ["archmage_firestorm", "enemy_monk"], [5, 5]], ["fighter", "+spin 6 3", [6, 5]]],
    [["guard", "revive scout", [3, 3]]],
    [["guard", "+protect", [2, 4]], ["scout", "+blink 6 0 5 0", [5, 1]], ["mage", [6, 1], [5, 4]]],
    [["scout", "+hide", [3, 3]], ["guard", "+challenge", [0, 5]], ["mage", "enemy_fighter", [2, 4]]],
    [["mage", [0, 0], [1, 2]], ["scout", "enemy_fighter", [0, 1]]],
  ] },
  { skill: "hex", formation: [[4, 8], [5, 8], [3, 9], [3, 8]], seed: 103, turns: [
    [],
    [["mage", [4, 3], [4, 7]], ["unit_mage_speed", [5, 3], [3, 5]], ["fighter", "+spin 4 2", [4, 4]], ["scout", "+blink 5 2 6 2", [5, 4]]],
    [["mage", "+storm enemy_monk", [4, 4]], ["unit_mage_speed", "+storm enemy_guard", [2, 3]], ["fighter", "cut enemy_fighter", [7, 1]], ["scout", "enemy_fighter", [6, 0]]],
    [["fighter", "enemy_fighter", [6, 2]]],
    [["mage", ["hex", "enemy_guard"], [4, 2]], ["unit_mage_speed", [6, 1], [2, 1]], ["fighter", "revive scout", [5, 0]]],
    [["mage", [7, 1], [4, 1]], ["unit_mage_speed", "+walk", [4, 2]], ["fighter", "+spin 8 0", [8, 1]], ["scout", "+blink 7 0 6 0", [8, 1]]],
  ] },
  { skill: "challenge", formation: [[6, 8], [3, 8], [5, 8], [6, 9]], seed: 103, turns: [
    [["guard", "+walk", [4, 7]], ["scout", "+hide", [5, 5]], ["mage", "+walk", [5, 7]]],
    [["mage", [4, 3], [3, 6]], ["scout", "+blink 5 3 4 3"], ["guard", ["challenge"], [3, 5]]],
    [["scout", "enemy_fighter", [1, 5]], ["fighter", "+spin 2 6", [2, 8]], ["mage", "+storm enemy_scout", [4, 4]], ["guard", "+protect", [1, 6]]],
    [["scout", "enemy_monk", [5, 5]], ["fighter", "revive mage", [4, 5]], ["mage", [5, 3], [2, 3]], ["guard", "+walk", [1, 3]]],
    [["scout", "+blink 3 3 3 2", [3, 5]], ["fighter", "enemy_monk", [3, 4]], ["mage", "enemy_monk"], ["guard", "+protect", [2, 4]]],
    [["scout", "enemy_guard", [6, 0]], ["fighter", "+spin 4 0", [3, 1]], ["mage", [5, 1], [3, 2]], ["guard", "+walk", [5, 4]]],
    [["scout", "enemy_guard", [5, 2]], ["fighter", "cut enemy_guard", [4, 1]]],
  ] },
  { skill: "prayer", formation: [[4, 8], [5, 8], [3, 9], [3, 8]], seed: 22, turns: [
    [["unit_acolyte", "+walk", [3, 5]], ["fighter", "+walk", [4, 4]], ["mage", "+walk", [3, 6]], ["scout", "+hide", [6, 4]]],
    [["scout", "+blink 3 0 3 1", [3, 2]], ["fighter", "+spin 6 0", [6, 2]], ["mage", [4, 0], [4, 4]]],
    [["fighter", "cut enemy_scout"], ["mage", "+storm enemy_guard", [6, 3]], ["scout", "enemy_fighter", [1, 1]], ["unit_acolyte", "enemy_fighter", [2, 3]]],
    [["scout", "enemy_fighter", [4, 0]], ["mage", [2, 0], [3, 3]], ["unit_acolyte", ["prayer"], [4, 2]]],
    [["scout", "revive mage", [3, 2]]],
    [["unit_acolyte", "enemy_monk", [3, 1]], ["scout", "+blink 3 0 4 0", [2, 1]], ["mage", "+storm enemy_guard", [4, 3]]],
    [["unit_acolyte", "enemy_monk"], ["scout", "enemy_guard", [4, 5]]],
    [["unit_acolyte", "enemy_monk", [3, 0]], ["mage", [4, 8], [3, 5]]],
    [["mage", "+walk", [2, 5]], ["unit_acolyte", "enemy_monk", [3, 1]]],
    [["mage", [4, 0], [2, 2]], ["unit_acolyte", "enemy_monk", [3, 2]]],
    [["mage", "enemy_monk"], ["unit_acolyte", "enemy_monk", [3, 3]]],
    [["mage", "enemy_monk", [4, 1]]],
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
