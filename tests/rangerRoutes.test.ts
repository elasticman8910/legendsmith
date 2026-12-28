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
type Route = { seed: number; kit: "sword" | "daggers" | "bow" | "bleed"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { kit: "sword", formation: [[6, 8], [4, 8], [2, 9], [6, 9]], seed: 104, turns: [
    [["scout", "+hide", [2, 4]], ["guard", "+protect", [5, 8]]],
    [["fighter", "+walk", [5, 7]], ["scout", "enemy_mage", [6, 3]], ["guard", "+challenge", [5, 5]], ["mage", [5, 3], [6, 6]]],
    [["fighter", "revive scout", [6, 4]], ["mage", "+storm enemy_guard", [4, 6]], ["guard", "enemy_fighter", [5, 2]]],
    [["fighter", "enemy_monk", [4, 3]], ["guard", "revive scout", [6, 4]], ["mage", [3, 2], [4, 5]]],
    [["fighter", "enemy_monk", [3, 1]], ["scout", "enemy_fighter", [7, 1]], ["mage", "+walk", [5, 4]], ["guard", "+challenge", [7, 2]]],
    [["fighter", "charged_shot 2 1", [2, 2]], ["scout", "slip", [5, 2]], ["guard", "enemy_fighter", [8, 1]], ["mage", "+storm enemy_guard", [2, 4]]],
    [["fighter", "enemy_scout", [3, 2]], ["guard", "enemy_fighter", [7, 2]], ["mage", [6, 3], [2, 3]]],
  ] },
  { kit: "daggers", formation: [[4, 8], [3, 9], [2, 8], [7, 9]], seed: 105, turns: [
    [["guard", "+protect", [3, 8]], ["mage", [5, 4], [7, 6]], ["fighter", "+spin 4 3", [4, 5]], ["scout", "+hide", [5, 7]]],
    [["mage", "+storm enemy_guard", [7, 4]], ["guard", "+walk", [3, 5]], ["scout", "+walk", [6, 5]]],
    [["guard", "revive fighter", [3, 3]], ["scout", "enemy_scout", [8, 3]], ["mage", [7, 2], [7, 6]]],
    [["fighter", "+spin 3 0", [5, 0]], ["scout", "+hide", [4, 3]], ["mage", "+walk", [4, 6]], ["guard", "+challenge", [2, 2]]],
    [["mage", [4, 1], [3, 4]], ["guard", "enemy_monk", [1, 3]], ["scout", "charged_shot 0 3", [0, 2]], ["fighter", "+walk", [1, 0]]],
    [["fighter", "+walk", [2, 2]], ["mage", "enemy_monk", [1, 4]], ["guard", "enemy_monk", [0, 4]]],
    [["scout", "enemy_monk"], ["guard", "+challenge", [0, 3]], ["mage", [1, 1]]],
  ] },
  { kit: "bow", formation: [[6, 9], [3, 9], [2, 9], [3, 8]], seed: 120, turns: [
    [["scout", "enemy_guard", [2, 4]], ["fighter", "+spin 6 3", [6, 5]], ["guard", "+protect"], ["mage", "+storm enemy_guard", [3, 5]]],
    [["scout", "charged_shot 5 3 enemy_fighter", [4, 7]], ["mage", [5, 1], [4, 4]]],
    [["scout", "enemy_fighter", [8, 8]], ["guard", "+challenge", [4, 7]], ["mage", "enemy_fighter", [5, 5]]],
    [["scout", "enemy_monk", [8, 5]], ["guard", "revive mage", [5, 6]]],
    [["scout", "enemy_monk", [7, 1]], ["guard", "enemy_scout", [3, 5]]],
    [["scout", "enemy_monk", [7, 4]], ["guard", "+challenge", [4, 7]]],
    [["scout", "+hide"], ["guard", "+protect", [6, 7]]],
    [["scout", "enemy_scout", [8, 6]], ["guard", "enemy_scout"]],
    [["scout", "+hide", [8, 2]], ["guard", "+challenge"]],
    [["scout", "enemy_scout", [6, 0]]],
  ] },
  { kit: "bleed", formation: [[7, 8], [5, 8], [4, 8], [4, 9]], seed: 22, turns: [
    [["scout", "+hide", [3, 6]], ["mage", [4, 2], [4, 6]], ["guard", "+protect", [3, 7]]],
    [["fighter", "+spin 5 5", [5, 6]], ["guard", "revive mage", [4, 7]]],
    [["guard", "+challenge", [4, 4]], ["fighter", "revive scout", [3, 5]], ["mage", [5, 2], [6, 5]]],
    [["fighter", "+walk", [2, 2]], ["guard", "enemy_monk", [4, 1]], ["scout", "volley 3 0", [3, 1]], ["mage", "+storm enemy_guard", [7, 3]]],
    [["guard", "+protect"], ["fighter", "+spin 4 0", [5, 1]], ["scout", "enemy_fighter", [5, 3]]],
    [["scout", "enemy_fighter", [5, 4]], ["guard", "+challenge", [4, 4]], ["fighter", "cut enemy_monk", [1, 0]]],
    [["fighter", "enemy_monk", [0, 1]], ["guard", "enemy_fighter", [3, 3]], ["scout", "+hide", [2, 2]]],
    [["scout", "enemy_monk", [1, 0]]],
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
  const [verb, target, x, y] = action.split(" ");
  switch (verb) {
    case "slip": return useSkill(state, "time_slip", "fighter");
    case "raise": return raiseShield(state, "up");
    case "charged_shot":
    case "volley": return previewArea(state, id, verb, { column: Number(target), row: Number(x) }, y)!.result;
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $kit against the default five", ({ seed, kit, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const ref = kit === "sword" ? "unit_fighter" : "unit_scout";
  const initial = fieldLineup(base, 4, team, 20, {
    [ref]: ["attack", "speed"], ...(kit === "sword" && { unit_scout: ["speed", "resistance"] }),
  }, team.map(v => v === ref ? v + ":ranger" : kit === "sword" && v === "unit_scout" ? v + ":chronomancer" : v),
  kit === "bow" ? { [ref]: "bow" } : {});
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
  const shot = state.log.find(e => e.type === "cast" && e.skill === (kit === "bleed" ? "Volley" : "Charged Shot"));
  if (shot?.type !== "cast") throw new Error("Ranger skill never landed");
  const enemies = shot.hits.filter(h => h.targetId.startsWith("enemy"));
  if (kit === "sword") expect(enemies).toHaveLength(2);
  if (kit === "daggers") expect(enemies[0].strikes).toHaveLength(4);
  if (kit === "bow") {
    expect(shot.centre).not.toMatchObject({ column: 2, row: 4 });
    expect(enemies[0].targetId).toBe("enemy_fighter");
  }
  if (kit === "bleed") expect(enemies).toContainEqual(expect.objectContaining({ targetId: "enemy_monk", bleedHits: 3 }));
});
