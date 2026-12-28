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
type Route = { origin: string; hybrid: "templar" | "berserker"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "unit_fighter", hybrid: "templar", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["guard", "fortify guard"], ["scout", "hide"]],
    [["guard", "raise"], ["fighter", "condemn enemy_mage", [5, 4]], ["mage", [4, 3], [4, 7]]],
    [["scout", "enemy_scout", [4, 9]], ["guard", "revive mage", [3, 7]], ["mage", "enemy_scout", [5, 9]], ["fighter", "enemy_scout", [5, 8]]],
    [["mage", [6, 7], [7, 9]], ["fighter", "smite 5 7", [4, 7]], ["guard", "enemy_fighter", [5, 6]], ["scout", "enemy_monk", [6, 6]]],
    [["scout", "enemy_monk", [7, 7]], ["guard", "enemy_monk", [6, 8]], ["fighter", "condemn enemy_guard", [5, 6]], ["mage", "enemy_monk"]],
    [["mage", [5, 7]], ["scout", "enemy_guard", [4, 8]]],
  ] },
  { origin: "unit_acolyte", hybrid: "templar", formation: [[6, 9], [3, 9], [5, 8], [4, 8]], turns: [
    [["scout", "hide"], ["mage", [5, 1], [5, 5]]],
    [["mage", "enemy_scout", [4, 3]], ["unit_acolyte", "condemn enemy_scout", [4, 5]]],
    [["scout", "revive mage", [3, 4]], ["mage", [4, 3], [2, 4]], ["fighter", "cut enemy_scout", [5, 6]], ["unit_acolyte", "enemy_scout", [5, 4]]],
    [["scout", "enemy_fighter", [2, 2]], ["fighter", "enemy_guard", [6, 3]], ["mage", "enemy_fighter", [0, 3]], ["unit_acolyte", "enemy_guard", [6, 4]]],
    [["scout", "enemy_guard", [3, 4]], ["unit_acolyte", "enemy_guard", [5, 3]], ["mage", [5, 5], [2, 4]]],
    [["unit_acolyte", "condemn enemy_monk", [4, 5]], ["mage", "enemy_monk", [3, 5]], ["scout", "enemy_monk"]],
    [["unit_acolyte", "enemy_monk", [4, 3]], ["mage", [2, 3], [2, 7]], ["scout", "enemy_monk", [2, 2]]],
  ] },
  { origin: "unit_fighter", hybrid: "berserker", formation: [[5, 8], [2, 8], [2, 9], [5, 9]], turns: [
    [["guard", "fortify guard"], ["scout", "hide"]],
    [["guard", "raise"], ["mage", [4, 3], [4, 7]], ["fighter", "reckless_strike enemy_mage", [5, 4]]],
    [["scout", "enemy_scout", [4, 9]], ["guard", "revive mage", [3, 7]], ["fighter", "bloodthirst enemy_scout", [5, 8]]],
    [["guard", "enemy_scout", [3, 8]], ["fighter", "revive mage", [3, 7]], ["scout", "enemy_monk", [5, 7]]],
    [["mage", [4, 6], [1, 7]], ["fighter", "reckless_strike enemy_guard"], ["fighter", "reckless_strike enemy_fighter", [4, 5]], ["scout", "enemy_monk", [5, 5]], ["guard", "enemy_monk", [5, 7]]],
    [["scout", "enemy_monk", [1, 6]], ["mage", "enemy_monk", [3, 7]]],
  ] },
  { origin: "unit_monk", hybrid: "berserker", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], turns: [
    [["mage", [5, 1], [5, 5]], ["scout", "hide"]],
    [["fighter", "cut enemy_scout", [4, 4]], ["mage", "enemy_mage", [4, 3]], ["scout", "enemy_scout", [5, 5]]],
    [["unit_monk", "bloodthirst enemy_monk", [6, 6]], ["scout", "revive mage", [4, 2]], ["mage", [6, 4], [5, 5]], ["fighter", "enemy_monk", [6, 4]]],
    [["fighter", "revive mage", [6, 5]], ["mage", "enemy_fighter"], ["unit_monk", "enemy_fighter", [4, 6]], ["scout", "enemy_fighter", [3, 5]]],
    [["mage", [2, 4], [5, 3]], ["unit_monk", "enemy_monk", [2, 6]], ["fighter", "cut enemy_guard", [4, 4]], ["scout", "enemy_guard", [3, 3]]],
    [["unit_monk", "bloodthirst enemy_monk", [2, 4]], ["scout", "enemy_monk", [6, 2]], ["mage", "enemy_guard", [4, 1]], ["fighter", "cut enemy_monk", [5, 3]]],
    [["mage", [5, 1], [4, 2]], ["fighter", "enemy_monk", [4, 1]]],
    [["mage", "enemy_guard", [5, 4]], ["fighter", "cut enemy_guard", [4, 2]]],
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

test.each(routes)("level 20 $origin $hybrid against the default five", ({ origin, hybrid, formation, turns }) => {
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
