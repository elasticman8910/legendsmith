import { extraPlay } from "./routeActions";
import { expect, test } from "vitest";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnit } from "../src/engine/core/combat";
import { previewSummon } from "../src/engine/core/summon";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

type Square = [number, number];
type Play = [id: string, action: string | Square, move?: Square];
type Route = { seed: number; hybrid: "sage" | "summoner"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { hybrid: "sage", formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [["guard", "+protect", [7, 8]], ["mage", [5, 1], [5, 5]], ["scout", "+hide", [5, 4]]],
    [["scout", "+blink 5 3 5 2", [6, 3]], ["fighter", "+spin 4 3", [4, 4]]],
    [["mage", [3, 4], [3, 6]], ["scout", "enemy_fighter", [2, 3]], ["guard", "+protect"]],
    [["guard", "+challenge", [5, 7]], ["scout", "enemy_fighter", [2, 1]]],
    [["guard", "+protect", [4, 6]], ["scout", "+blink 5 1 5 0", [4, 1]], ["mage", "clean enemy_monk", [5, 5]]],
    [["guard", "+walk", [7, 6]], ["mage", [5, 2], [5, 6]], ["scout", "enemy_monk", [6, 1]]],
    [["guard", "+challenge", [4, 6]], ["scout", "enemy_monk", [4, 0]], ["mage", "enemy_scout", [6, 6]]],
    [["guard", "+protect", [5, 6]], ["scout", "+blink 5 0 5 1", [3, 0]], ["mage", [6, 0], [6, 3]]],
    [["scout", "enemy_guard", [2, 0]]],
    [["mage", [3, 1], [5, 2]]],
  ] },
  { hybrid: "summoner", formation: [[5, 9], [6, 8], [6, 9], [7, 8]], seed: 120, turns: [
    [["scout", "+hide", [6, 4]], ["guard", "+protect", [6, 9]], ["mage", "summon ice 6 5", [6, 6]]],
    [["scout", "tonic mage", [6, 7]], ["fighter", "+spin 4 5", [4, 7]], ["mage", "summon fire 7 5", [7, 6]], ["fire", "detonate", [7, 3]], ["ice", "enemy_mage", [7, 3]]],
    [["scout", "+blink 7 2 8 2", [7, 4]], ["fighter", "tonic mage", [7, 5]], ["guard", "tonic mage", [6, 6]], ["mage", [6, 2], [6, 5]], ["ice", "frost_nova", [6, 3]]],
    [["scout", "enemy_fighter", [6, 2]], ["fighter", "cut enemy_monk", [8, 2]], ["guard", "+challenge", [6, 4]]],
    [["scout", "enemy_monk", [8, 0]], ["fighter", "+spin 8 2"], ["guard", "+protect"], ["mage", [9, 1], [6, 2]], ["ice", "enemy_scout", [4, 2]]],
    [["scout", "+blink 9 1 9 2", [8, 1]], ["fighter", "cut enemy_monk", [8, 0]], ["mage", "enemy_monk", [8, 1]]],
    [["guard", "+challenge", [7, 2]], ["mage", [7, 0], [7, 3]]],
    [["guard", "revive scout", [9, 1]], ["mage", "enemy_guard", [8, 1]]],
    [["scout", "+blink 8 2 9 2", [8, 0]]],
  ] },
];

function act(s: BattleState, [name, action, move]: Play) {
  const id = s.units.find(u => u.creature?.element === name)?.id ?? name;
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    state = moveUnit(state, ...move);
    expect(state.units.find(u => u.id === id)).toMatchObject({ column: move[0], row: move[1] });
  }
  const user = state.units.find(u => u.id === id)!;
  if (typeof action === "string" && action.startsWith("+")) return extraPlay(state, id, action);
  if (typeof action !== "string") return previewArea(state, id, "flame_cross", {column: action[0], row: action[1]})!.result;
  const [verb, target, x, y] = action.split(" ");
  switch (verb) {
    case "summon": return previewSummon(state, target === "ice" ? "ice" : "fire", {column: Number(x), row: Number(y)})!.result;
    case "detonate":
    case "frost_nova": return previewArea(state, id, verb, {column: user.column, row: user.row})!.result;
    case "clean": return previewArea(state, id, "cleansing_fire", state.units.find(u => u.id === target)!, target)!.result;
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "raise": return raiseShield(state, "up");
    case "hide": return useSkill(state, "stealth", id);
    case "tonic": return useItem(state, "healing_tonic", target);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 victory with a Mage-born $hybrid against the default five", ({ seed, hybrid, formation, turns}) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const focus = hybrid === "sage" ? ["magic","resistance"] as const : ["magic","hp"] as const;
  const initial = fieldLineup(base, 4, team, 20, {unit_class_mage:focus},
    [...team.slice(0,3), "unit_class_mage:" + hybrid]);
  let placing = openFormation(initial);
  formation.forEach(([column,row],i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), {column,row});
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  for (const [i, actions] of turns.entries()) {
    if (i) {
      state = endPhase(state);
      for (let n=0; n<20; n++) {
        const next = nextEnemyAction(state);
        if (next === state) break;
        state = next;
      }
      state = endPhase(state);
    }
    for (const play of actions) {
      const next = act(state, play);
      expect(next.log.length > state.log.length || next.units.some(u => u.shield && !state.units.find(v => v.id === u.id)?.shield)).toBe(true);
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome:"victory", turn:turns.length });
  const casts = state.log.filter(e => e.type === "cast");
  if (hybrid === "sage") {
    expect(casts.some(e => e.skill === "Cleansing Fire" && e.released &&
      e.hits.some(h => h.damage > 0) && e.hits.some(h => h.healed))).toBe(true);
  } else {
    expect(casts.some(e => e.skill === "Frost Nova" && e.hits.some(h => h.chillHits))).toBe(true);
    expect(casts.some(e => e.skill === "Detonate" && e.hits.some(h => h.damage > 0))).toBe(true);
  }
});
