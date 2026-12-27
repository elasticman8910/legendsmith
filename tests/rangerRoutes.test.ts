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
type Route = { kit: "sword" | "daggers" | "bow" | "bleed"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { kit: "sword", formation: [[6, 8], [4, 8], [2, 9], [6, 9]], turns: [
    [],
    [["guard", "fortify guard"], ["fighter", "charged_shot 5 4", [5, 5]], ["mage", [5, 3], [5, 7]], ["scout", "slip", [5, 8]]],
    [["mage", "enemy_scout"], ["fighter", "enemy_fighter", [6, 5]], ["guard", "enemy_fighter", [4, 5]], ["scout", "enemy_fighter", [5, 6]]],
    [["guard", "revive fighter", [6, 6]], ["mage", [4, 5], [6, 7]], ["fighter", "enemy_monk", [6, 4]], ["scout", "enemy_monk", [6, 2]]],
    [["fighter", "enemy_guard"], ["guard", "fortify guard"], ["mage", "enemy_guard", [6, 5]], ["scout", "enemy_guard", [5, 3]]],
    [["fighter", "enemy_monk", [7, 3]], ["guard", "enemy_monk", [6, 4]], ["mage", [6, 2], [6, 6]], ["scout", "enemy_monk"]],
  ] },
  { kit: "daggers", formation: [[4, 8], [3, 9], [2, 8], [7, 9]], turns: [
    [["mage", [7, 3], [7, 6]], ["scout", "charged_shot 2 4", [2, 5]], ["guard", "fortify guard"]],
    [["mage", "enemy_scout", [6, 8]], ["fighter", "enemy_scout", [6, 7]]],
    [["fighter", "cut enemy_fighter", [6, 5]], ["mage", [4, 5], [7, 6]]],
    [["mage", "enemy_guard", [7, 5]], ["fighter", "enemy_mage", [7, 4]], ["guard", "fortify guard"]],
    [["guard", "raise"], ["fighter", "revive mage"], ["mage", [6, 5], [8, 5]]],
    [["mage", "enemy_monk", [6, 4]]],
    [["mage", [6, 4], [3, 4]]],
    [["mage", "enemy_monk", [3, 5]]],
    [["guard", "revive mage", [3, 6]], ["mage", [4, 4], [2, 4]]],
  ] },
  { kit: "bow", formation: [[6, 9], [3, 9], [2, 9], [3, 8]], turns: [
    [["scout", "charged_shot 2 4 enemy_fighter", [0, 7]], ["mage", [2, 4], [1, 7]]],
    [["scout", "enemy_mage", [3, 5]], ["mage", "enemy_fighter", [0, 8]]],
    [["mage", [3, 5], [2, 8]], ["guard", "revive scout", [3, 6]], ["scout", "enemy_guard", [1, 8]]],
    [["scout", "enemy_mage", [2, 6]], ["guard", "enemy_monk", [4, 5]], ["mage", "enemy_monk", [3, 7]]],
    [["scout", "enemy_monk", [4, 9]], ["fighter", "revive mage", [4, 7]], ["mage", [3, 6], [1, 8]], ["guard", "enemy_monk", [2, 6]]],
    [["scout", "enemy_monk", [3, 7]]],
  ] },
  { kit: "bleed", formation: [[7, 8], [5, 8], [4, 8], [4, 9]], turns: [
    [["mage", [4, 3], [4, 7]], ["scout", "enemy_mage", [5, 4]]],
    [["guard", "enemy_scout", [4, 9]], ["scout", "volley 7 2", [7, 3]], ["mage", "enemy_fighter", [4, 6]], ["fighter", "cut enemy_scout", [4, 7]]],
    [["scout", "enemy_fighter", [5, 5]], ["guard", "enemy_scout", [3, 8]], ["fighter", "enemy_scout", [5, 8]]],
    [["guard", "revive mage", [4, 7]], ["fighter", "revive scout", [6, 5]], ["mage", [5, 3], [6, 6]]],
    [["fighter", "cut enemy_monk", [6, 3]], ["guard", "enemy_guard", [4, 4]], ["mage", "enemy_guard", [4, 5]], ["scout", "enemy_monk", [7, 4]]],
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

test.each(routes)("level 20 $kit against the default five", ({ kit, formation, turns }) => {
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
