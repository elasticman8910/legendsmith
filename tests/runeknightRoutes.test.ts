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
type Route = { origin: "guard" | "mage"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "guard", formation: [[4, 8], [5, 9], [6, 8], [5, 8]], turns: [
    [["guard", "ward", [6, 7]], ["mage", [5, 1], [5, 5]], ["scout", "hide"]],
    [["mage", "enemy_mage", [6, 4]], ["fighter", "cut enemy_scout", [4, 4]], ["scout", "enemy_scout", [5, 5]], ["guard", "raise"]],
    [["mage", [3, 3], [4, 5]], ["guard", "enemy_scout", [6, 4]], ["fighter", "enemy_fighter"], ["scout", "enemy_fighter", [4, 2]]],
    [["guard", "revive fighter", [3, 4]], ["mage", "enemy_guard", [3, 6]], ["scout", "enemy_monk", [3, 1]], ["fighter", "cut enemy_monk", [2, 2]]],
    [["mage", [2, 5], [1, 6]], ["fighter", "enemy_monk", [1, 4]], ["guard", "enemy_guard"], ["scout", "enemy_monk", [2, 5]]],
    [["mage", "enemy_monk", [2, 4]], ["guard", "enemy_monk", [2, 3]], ["fighter", "cut enemy_monk"], ["scout", "enemy_monk", [1, 2]]],
    [["scout", "enemy_monk", [0, 4]]],
  ] },
  { origin: "mage", formation: [[6, 8], [2, 9], [5, 8], [4, 8]], turns: [
    [["mage", "ward", [4, 6]], ["scout", "hide"], ["guard", "fortify guard"]],
    [["fighter", "enemy_scout", [5, 5]], ["scout", "enemy_mage", [5, 4]], ["mage", "rune"], ["guard", "raise"]],
    [["fighter", "revive mage", [3, 6]], ["mage", [5, 4], [5, 6]]],
    [["guard", "revive fighter", [3, 7]], ["mage", "enemy_scout", [5, 7]], ["fighter", "cut enemy_scout", [4, 7]]],
    [["fighter", "enemy_fighter", [3, 5]], ["mage", [2, 6]], ["guard", "enemy_fighter"]],
    [["fighter", "cut enemy_monk", [5, 5]], ["guard", "enemy_monk", [3, 5]], ["mage", "enemy_monk", [4, 7]]],
    [["guard", "enemy_monk"], ["mage", [4, 6], [2, 7]], ["fighter", "enemy_guard", [4, 7]]],
    [["mage", "enemy_guard", [1, 6]], ["guard", "enemy_monk", [2, 7]]],
    [["guard", "enemy_monk", [1, 5]], ["mage", [3, 5], [1, 7]]],
  ] },
];

function act(s: BattleState, [id, action, move]: Play) {
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    state = moveUnit(state, ...move);
    expect(state.units.find(u => u.id === id)).toMatchObject({ column: move[0], row: move[1] });
  }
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

test.each(routes)("level 20 $origin Runeknight against the default five", ({ origin, formation, turns }) => {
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
  let state = startBattle(initial, placing)!;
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
