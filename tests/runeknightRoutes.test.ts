import { extraPlay } from "./routeActions";
import { expect, test } from "vitest";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { chooseRune, raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

type Square = [number, number];
type Play = [id: string, action: string | Square, move?: Square];
type Route = { seed: number; origin: "guard" | "mage"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "guard", formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [["scout", "+hide", [6, 4]], ["mage", [5, 1], [5, 5]], ["guard", "ward", [8, 9]]],
    [["scout", "enemy_mage", [4, 1]], ["fighter", "+spin 6 4", [6, 6]], ["mage", "enemy_monk", [7, 4]]],
    [["mage", [3, 2], [7, 2]], ["scout", "+blink 6 3 6 2", [7, 3]], ["guard", "+walk", [7, 8]], ["fighter", "cut enemy_monk"]],
    [["guard", "+walk", [6, 7]], ["scout", "enemy_monk"], ["mage", "+storm enemy_guard", [6, 1]]],
    [["guard", "revive fighter", [6, 5]], ["mage", [5, 2], [8, 2]]],
    [["fighter", "revive scout", [6, 1]], ["guard", "+walk", [6, 8]], ["mage", "enemy_monk"]],
    [["scout", "enemy_monk", [8, 0]], ["fighter", "+spin 9 1", [9, 2]], ["mage", "+walk", [8, 5]]],
    [["fighter", "+walk", [9, 4]], ["guard", "enemy_scout", [7, 6]], ["scout", "+blink 8 6 9 6", [8, 4]]],
    [["scout", "+hide"], ["fighter", "+walk", [9, 5]]],
    [["scout", "enemy_scout", [9, 3]]],
  ] },
  { origin: "mage", formation: [[6, 8], [2, 9], [5, 8], [4, 8]], seed: 114, turns: [
    [["mage", "ward", [4, 6]], ["scout", "+hide", [5, 4]], ["guard", "+protect", [1, 7]]],
    [["mage", "rune", [4, 4]], ["fighter", "+spin 6 3", [6, 4]], ["scout", "+blink 6 2 7 2", [4, 2]]],
    [["fighter", "revive mage", [4, 3]], ["guard", "+challenge", [3, 6]], ["scout", "enemy_fighter", [3, 3]]],
    [["mage", "ward"], ["guard", "+protect"], ["scout", "+hide"], ["fighter", "enemy_fighter", [5, 3]]],
    [["guard", "revive mage", [3, 4]], ["scout", "+blink 8 4 9 4", [7, 4]]],
    [["mage", [4, 1], [3, 3]], ["guard", "+challenge", [4, 3]], ["scout", "enemy_monk", [6, 4]]],
    [["mage", "+walk", [3, 2]], ["guard", "+protect", [5, 4]], ["scout", "enemy_monk", [6, 7]]],
    [["mage", [7, 1], [3, 1]], ["guard", "+walk", [6, 6]], ["scout", "+blink 7 7 7 8"]],
    [["mage", "+walk", [4, 1]], ["scout", "enemy_monk", [7, 9]], ["guard", "+challenge", [7, 5]]],
    [["mage", [7, 2], [4, 3]], ["scout", "enemy_monk", [8, 9]], ["guard", "+bash enemy_guard", [8, 3]]],
    [["mage", "+walk", [5, 3]], ["guard", "enemy_guard", [8, 2]], ["scout", "+blink 9 7 8 7", [7, 7]]],
    [["mage", [6, 1], [6, 4]]],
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
  const [verb, target] = action.split(" ");
  switch (verb) {
    case "ward": return useSkill(state, "elemental_shield", id, id === "mage" ? "ice" : "fire");
    case "hide": return useSkill(state, "stealth", id);
    case "raise": return raiseShield(state, "up");
    case "rune": {
      expect(state.units.find(u => u.id === id)?.rune).toBe("ice");
      const result = waitUnit(chooseRune(state, "fire"));
      expect(result.units.find(u => u.id === id)?.rune).toBe("fire");
      return result;
    }
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $origin Runeknight against the default five", ({ seed, origin, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const ref = origin === "mage" ? "unit_class_mage" : "unit_guard";
  const initial = fieldLineup(base, 4, team, 20, { [ref]: ["magic", "defense"] },
    team.map(id => id === ref ? ref + ":runeknight" : id));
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
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  if (origin === "guard") {
    expect(state.log.some(e => e.type === "attack" && e.attackerId === origin && e.addedDamage)).toBe(true);
  } else {
    expect(state.log.some(e => e.type === "attack" && e.targetId === origin && e.chilledBack)).toBe(true);
  }
});
