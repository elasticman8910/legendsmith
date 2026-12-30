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
    [["scout", "+hide", [4, 6]], ["guard", "+protect", [3, 6]]],
    [["scout", "+blink 5 2 5 1", [4, 2]], ["guard", "+challenge", [2, 4]], ["mage", [4, 3], [5, 6]]],
    [["scout", "enemy_fighter", [2, 2]], ["fighter", "condemn enemy_monk", [6, 5]], ["mage", "+attack enemy_monk 5 9"], ["guard", "enemy_fighter"]],
    [["mage", [0, 7], [4, 7]], ["fighter", "revive guard", [2, 5]], ["scout", "+hide"]],
    [["fighter", "smite 1 5", [1, 6]], ["mage", "+storm enemy_monk", [3, 8]], ["scout", "+blink 1 5 2 5", [3, 5]], ["guard", "+challenge"]],
    [["guard", "enemy_guard", [1, 3]], ["scout", "enemy_monk", [4, 7]], ["fighter", "condemn enemy_guard", [0, 4]]],
    [["guard", "+protect", [1, 4]], ["fighter", "enemy_guard", [1, 5]]],
    [["guard", "+challenge", [0, 6]], ["fighter", "enemy_monk", [1, 7]]],
    [["guard", "enemy_monk"], ["fighter", "condemn enemy_monk"]],
    [["guard", "enemy_monk"], ["fighter", "enemy_monk", [1, 5]]],
    [["guard", "revive fighter", [1, 6]]],
    [["guard", "+challenge", [0, 7]], ["fighter", "condemn enemy_guard", [1, 6]]],
    [["guard", "enemy_monk", [0, 5]], ["fighter", "enemy_monk"]],
    [["guard", "enemy_monk", [1, 4]], ["fighter", "enemy_monk"]],
    [["fighter", "condemn enemy_monk"], ["guard", "enemy_monk", [2, 5]]],
  ] },
  { origin: "unit_acolyte", hybrid: "templar", formation: [[6, 9], [3, 9], [5, 8], [4, 8]], seed: 109, turns: [
    [["scout", "+hide"], ["unit_acolyte", "+walk", [5, 7]]],
    [],
    [["mage", "+cross 5 5 7 9"], ["fighter", "+spin 5 5", [6, 6]], ["scout", "+blink 5 6 4 6", [6, 7]]],
    [["fighter", "revive unit_acolyte", [4, 7]], ["mage", "+storm enemy_scout", [8, 7]], ["scout", "enemy_monk", [6, 3]]],
    [["fighter", "+walk", [5, 7]], ["scout", "enemy_monk", [8, 3]], ["mage", [6, 3], [8, 5]]],
    [["mage", "+walk", [9, 3]]],
    [["mage", "+cross 8 2 9 0"]],
    [["mage", "enemy_scout"]],
  ] },
  { origin: "unit_fighter", hybrid: "berserker", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], seed: 117, turns: [
    [["scout", "+hide", [4, 7]], ["guard", "+walk", [4, 8]]],
    [["mage", [5, 3], [5, 7]], ["guard", "+challenge", [2, 7]], ["scout", "+blink 2 5 2 4", [2, 6]], ["fighter", "reckless_strike enemy_mage", [5, 4]], ["fighter", "reckless_strike enemy_fighter", [3, 5]]],
    [["scout", "+hide"], ["guard", "revive fighter", [3, 6]]],
    [["mage", [3, 3], [3, 7]], ["guard", "+protect"], ["scout", "enemy_monk", [3, 2]]],
    [["scout", "+blink 2 2 2 1", [2, 3]], ["guard", "+challenge", [3, 3]], ["mage", "+storm enemy_scout", [3, 5]]],
    [["guard", "enemy_monk", [4, 4]], ["mage", [3, 3], [1, 5]], ["scout", "+hide", [3, 1]]],
    [["scout", "enemy_monk", [4, 1]], ["guard", "enemy_monk", [3, 2]], ["mage", "enemy_guard", [4, 5]]],
  ] },
  { origin: "unit_monk", hybrid: "berserker", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], seed: 22, turns: [
    [["scout", "+hide", [3, 5]]],
    [["mage", [5, 2], [5, 6]], ["fighter", "+spin 5 3", [5, 5]], ["scout", "+blink 2 4 2 3", [2, 5]], ["unit_monk", "+walk", [6, 4]]],
    [["mage", "+attack enemy_fighter 5 9"], ["scout", "enemy_fighter", [5, 5]], ["unit_monk", "bloodthirst enemy_monk", [7, 3]]],
    [["unit_monk", "enemy_monk", [6, 2]], ["scout", "revive fighter", [5, 2]], ["mage", [4, 3], [4, 7]]],
    [["scout", "+hide"], ["mage", "+walk", [5, 7]], ["unit_monk", "enemy_guard", [6, 1]]],
    [["scout", "+blink 6 2 6 3"], ["mage", [5, 2], [5, 5]], ["unit_monk", "reckless_strike enemy_guard", [5, 0]], ["unit_monk", "+walk", [5, 2]]],
    [["unit_monk", "bloodthirst enemy_monk", [4, 0]], ["scout", "enemy_monk", [6, 0]], ["mage", "enemy_monk", [5, 2]]],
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
