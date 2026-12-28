import { extraPlay } from "./routeActions";
import { expect, test } from "vitest";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

type Square = [number, number];
type Play = [id: string, action: string | Square, move?: Square];
type Route = { seed: number; origin: string; hybrid: "templar" | "berserker"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "unit_fighter", hybrid: "templar", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 22, turns: [
    [["fighter", "+walk", [5, 4]], ["guard", "+protect", [1, 9]], ["mage", "+walk", [5, 6]], ["scout", "+hide", [2, 4]]],
    [["guard", "+walk", [1, 6]], ["fighter", "smite 4 0", [5, 0]], ["scout", "+blink 3 0 2 0", [1, 0]], ["mage", [4, 1], [4, 4]]],
    [["scout", "enemy_fighter", [3, 3]], ["guard", "+challenge", [3, 5]], ["fighter", "revive mage", [5, 4]]],
    [["mage", [2, 2], [4, 1]], ["scout", "enemy_fighter", [4, 2]], ["guard", "+protect", [4, 4]], ["fighter", "condemn enemy_monk", [5, 3]]],
    [["scout", "enemy_guard", [2, 1]], ["guard", "revive mage", [4, 2]], ["fighter", "enemy_monk", [5, 1]]],
    [["mage", [6, 2], [3, 2]], ["fighter", "enemy_monk", [6, 2]], ["guard", "+challenge", [5, 3]], ["scout", "enemy_monk", [5, 1]]],
    [["fighter", "condemn enemy_scout", [6, 4]], ["scout", "+blink 5 2 5 1", [4, 2]], ["mage", "enemy_monk", [4, 2]]],
  ] },
  { origin: "unit_acolyte", hybrid: "templar", formation: [[6, 9], [3, 9], [5, 8], [4, 8]], seed: 109, turns: [
    [],
    [["unit_acolyte", "+walk", [5, 7]], ["mage", "+walk", [6, 8]], ["scout", "+hide", [4, 5]], ["fighter", "+walk", [8, 9]]],
    [["mage", "+cross 6 5 9 8"], ["scout", "enemy_mage", [7, 4]], ["fighter", "+spin 6 5", [6, 7]], ["unit_acolyte", "condemn enemy_fighter", [5, 6]]],
    [["fighter", "revive unit_acolyte", [6, 6]], ["scout", "+blink 5 5 4 5", [6, 5]], ["mage", "enemy_scout", [7, 7]]],
    [["mage", "+cross 5 7 9 6"], ["fighter", "cut enemy_monk", [5, 7]], ["scout", "enemy_monk", [6, 8]]],
    [["scout", "revive fighter", [4, 7]]],
    [["scout", "+blink 9 5 8 5", [7, 5]], ["mage", "+cross 9 4 9 9"], ["fighter", "+spin 6 3", [5, 4]]],
    [["scout", "+hide", [6, 2]], ["fighter", "cut enemy_guard", [5, 2]]],
    [["mage", "+walk", [8, 7]], ["scout", "enemy_guard", [7, 1]], ["fighter", "enemy_guard", [6, 2]]],
    [["mage", "+walk", [7, 5]], ["fighter", "cut enemy_guard"], ["scout", "+blink 6 1 7 1", [5, 2]]],
  ] },
  { origin: "unit_fighter", hybrid: "berserker", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 117, turns: [
    [["guard", "+protect", [4, 7]], ["scout", "+hide", [2, 6]]],
    [["mage", [5, 3], [5, 6]], ["fighter", "bloodthirst enemy_mage", [5, 4]], ["guard", "+challenge", [3, 5]], ["scout", "+blink 2 4 2 5"]],
    [["mage", "+storm enemy_monk", [5, 9]], ["fighter", "reckless_strike enemy_scout", [5, 6]], ["fighter", "reckless_strike enemy_fighter", [4, 4]], ["scout", "enemy_monk", [6, 5]], ["guard", "revive fighter", [5, 4]]],
    [["fighter", "enemy_guard"], ["guard", "+protect"], ["scout", "enemy_monk", [7, 9]]],
    [["fighter", "bloodthirst enemy_guard", [3, 4]], ["guard", "+challenge", [3, 3]], ["scout", "+blink 6 9 6 8", [4, 9]]],
    [["fighter", "enemy_guard", [2, 4]], ["guard", "enemy_guard", [2, 2]], ["scout", "enemy_monk", [7, 9]]],
    [["fighter", "enemy_guard", [4, 3]], ["guard", "enemy_guard", [3, 2]], ["scout", "enemy_monk", [5, 8]]],
    [["fighter", "reckless_strike enemy_guard", [4, 1]]],
  ] },
  { origin: "unit_monk", hybrid: "berserker", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], seed: 22, turns: [
    [["scout", "+hide"], ["unit_monk", "+walk", [6, 5]], ["mage", [5, 1], [5, 5]], ["fighter", "+walk", [4, 5]]],
    [["unit_monk", "+walk", [6, 2]], ["fighter", "+spin 5 0", [4, 1]], ["scout", "+walk", [4, 4]], ["mage", "+storm enemy_fighter", [2, 5]]],
    [["mage", [5, 3], [2, 3]], ["fighter", "revive scout", [4, 3]], ["unit_monk", "bloodthirst enemy_scout", [5, 3]]],
    [["scout", "+blink 7 3 8 3", [7, 4]], ["mage", "enemy_guard", [3, 2]], ["fighter", "cut enemy_guard"], ["unit_monk", "enemy_monk"]],
    [["unit_monk", "enemy_guard", [6, 2]], ["mage", [7, 1], [3, 1]], ["scout", "revive fighter", [4, 4]]],
    [["mage", "+storm enemy_monk", [6, 1]], ["unit_monk", "+recover"], ["fighter", "+walk", [6, 5]], ["scout", "+hide", [5, 8]]],
    [["unit_monk", "bloodthirst enemy_monk", [7, 0]], ["fighter", "cut enemy_fighter", [6, 7]], ["scout", "+blink 6 6 6 5", [7, 6]]],
    [["scout", "enemy_monk", [7, 2]], ["fighter", "+walk", [7, 4]], ["unit_monk", "enemy_monk"]],
    [["fighter", "+spin 5 1", [5, 2]], ["unit_monk", "enemy_monk", [6, 0]]],
    [["fighter", "cut enemy_monk", [4, 0]]],
  ] },
];

function act(s: BattleState, [id, action, move]: Play) {
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    state = moveUnit(state, ...move);
    expect(state.units.find(u => u.id === id)).toMatchObject({ column: move[0], row: move[1] });
  }
  if (typeof action === "string" && action.startsWith("+")) return extraPlay(state, id, action);
  if (typeof action !== "string") return previewArea(state, id, "flame_cross", { column: action[0], row: action[1] })!.result;
  const [verb, target, x] = action.split(" ");
  switch (verb) {
    case "hide": return useSkill(state, "stealth", id);
    case "raise": return raiseShield(state, "up");
    case "smite": return previewArea(state, id, verb, { column: Number(target), row: Number(x) })!.result;
    case "condemn":
    case "reckless_strike":
    case "bloodthirst": return useSkill(state, verb, target);
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $origin $hybrid against the default five", ({ seed, origin, hybrid, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  if (origin !== "unit_fighter") team[1] = origin;
  const initial = fieldLineup(base, 4, team, 20, { [origin]: ["attack", hybrid === "templar" ? "resistance" : "hp"] },
    team.map(v => v === origin ? v + ":" + hybrid : v));
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), { column, row });
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  for (const [i, actions] of turns.entries()) {
    if (i) {
      state = endPhase(state);
    }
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
      state = next.units.some(u => u.recklessAgain && !u.hasActed) ? next : waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  if (origin === "unit_acolyte") {
    expect(state.log.some(e => e.type === "cast" && e.skill === "Firestorm" &&
      e.hits.some(h => h.targetId === origin && h.warded && h.damage > 0))).toBe(true);
  } else if (origin === "unit_monk") {
    expect(state.log.some(e => e.type === "attack" && e.attackerId === origin && e.skill === "Bloodthirst")).toBe(true);
  } else if (hybrid === "templar") {
    expect(state.log.some(e => e.type === "cast" && e.skill === "Smite" &&
      e.hits.filter(h => h.silenced && h.targetId.startsWith("enemy_")).length === 2)).toBe(true);
  } else {
    const kills = state.log.flatMap(e => e.type === "attack" && e.skill === "Reckless Strike" &&
      e.targetId.startsWith("enemy_") && !e.targetHpAfter ? [e.turn] : []);
    expect(kills.some((turn, i) => kills[i+1] === turn)).toBe(true);
  }
});
