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
type Route = { seed: number; chain?: boolean; hybrid: "battlemage" | "summoner"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { hybrid: "battlemage", formation: [[4, 8], [5, 9], [5, 8], [4, 9]], seed: 105, turns: [
    [["mage", [5, 3], [5, 7]], ["guard", "+protect", [4, 7]], ["scout", "+hide", [6, 6]], ["fighter", "+spin 5 3", [4, 4]]],
    [["mage", "lightning_bolt 6 4", [6, 5]], ["scout", "icing enemy_monk", [6, 4]], ["guard", "+challenge", [4, 5]], ["fighter", "cut enemy_fighter"]],
    [["mage", [6, 4], [9, 5]], ["scout", "enemy_guard"], ["guard", "+protect"], ["fighter", "enemy_guard"]],
    [["fighter", "+spin 7 3", [7, 4]], ["scout", "icing enemy_monk"], ["guard", "enemy_monk", [5, 3]]],
    [["guard", "revive scout", [5, 4]], ["fighter", "revive mage", [9, 4]]],
    [["scout", "icing enemy_fighter"], ["guard", "+challenge", [7, 5]]],
    [["scout", "enemy_fighter", [7, 3]], ["guard", "+protect", [7, 2]]],
    [["guard", "enemy_scout"], ["scout", "icing enemy_scout"]],
    [["scout", "+hide", [9, 2]], ["guard", "+challenge", [9, 1]]],
    [["scout", "icing enemy_scout", [8, 1]], ["guard", "enemy_scout"]],
    [["guard", "+protect"], ["scout", "+hide", [7, 1]]],
    [["scout", "icing enemy_scout"]],
  ] },
  { hybrid: "summoner", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], seed: 22, turns: [
    [["scout", "+hide", [5, 4]], ["guard", "+protect", [4, 6]], ["mage", "summon lightning 6 4", [6, 5]], ["lightning", "arc 5 2", [5, 3]]],
    [["mage", [4, 2], [3, 5]], ["fighter", "+spin 4 2", [4, 4]], ["guard", "+challenge", [3, 4]], ["scout", "+blink 5 2 5 1", [6, 2]]],
    [["mage", "+attack enemy_guard 3 8"], ["guard", "enemy_guard"], ["fighter", "enemy_guard", [5, 4]], ["scout", "enemy_scout", [3, 2]]],
    [["mage", [6, 5], [3, 6]], ["fighter", "cut enemy_monk"], ["scout", "enemy_monk", [6, 3]], ["guard", "+protect", [3, 5]]],
    [["mage", "enemy_guard", [3, 3]], ["fighter", "+spin 7 4", [8, 4]], ["scout", "+blink 7 3 8 3", [7, 2]]],
  ] },
  { hybrid: "summoner", chain: true, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 22, turns: [
    [["mage", "summon lightning 2 5", [2, 6]], ["lightning", "chain_lightning 3 3", [3, 4]], ["guard", "+protect", [4, 6]], ["scout", "+hide", [6, 5]]],
    [["fighter", "+spin 5 3", [5, 5]], ["scout", "enemy_mage", [6, 2]], ["guard", "revive mage", [1, 6]]],
    [["fighter", "revive mage", [3, 6]], ["scout", "enemy_fighter", [2, 1]], ["guard", "+challenge", [2, 4]]],
    [["mage", "+cross 1 5 0 5"], ["fighter", "cut enemy_guard", [4, 7]], ["scout", "+hide"], ["guard", "enemy_guard", [3, 6]]],
    [["mage", "enemy_guard", [2, 6]], ["fighter", "+spin 4 4", [5, 5]], ["scout", "+blink 3 5 2 5", [2, 4]], ["guard", "+protect", [2, 4]]],
    [["mage", [7, 4], [5, 6]], ["fighter", "cut enemy_monk", [7, 3]], ["scout", "enemy_monk", [7, 5]], ["guard", "+challenge", [5, 4]]],
    [["mage", "enemy_monk", [6, 5]], ["fighter", "enemy_monk", [6, 3]], ["scout", "enemy_monk", [7, 4]]],
  ] },
];

function act(s: BattleState, [name, action, move]: Play) {
  const id = s.units.find(u => u.creature?.element === name)?.id ?? name;
  let state = selectUnit(s, id);
  expect(state.selectedUnitId).toBe(id);
  if (typeof action === "string" && action.startsWith("icing ")) {
    state = useSkill(state, "ice_illusion", id);
    expect(state.units.find(u => u.id === id)?.iced).toBe(true);
    action = action.slice(6);
  }
  if (move) {
    state = moveUnit(state, ...move);
    expect(state.units.find(u => u.id === id)).toMatchObject({ column: move[0], row: move[1] });
  }
  if (typeof action === "string" && action.startsWith("+")) return extraPlay(state, id, action);
  if (typeof action !== "string") return previewArea(state, id, "flame_cross", { column: action[0], row: action[1] })!.result;
  const [verb, target, x, y] = action.split(" ");
  switch (verb) {
    case "summon": return previewSummon(state, "lightning", { column: Number(x), row: Number(y) })!.result;
    case "chain_lightning":
    case "arc":
    case "lightning_bolt": return previewArea(state, id, verb, { column: Number(target), row: Number(x) })!.result;
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("route %# · level 20 victory with a Mage-born $hybrid against the default five", ({ seed, hybrid, chain, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const mage = "unit_class_mage:" + hybrid;
  const initial = hybrid === "summoner"
    ? fieldLineup(base, 4, team, 20, { unit_class_mage: ["magic", "hp"] }, [...team.slice(0, 3), mage])
    : fieldLineup(base, 4, team, 20, { unit_class_mage: ["magic", "attack"], unit_scout: ["speed", "magic"] },
        ["unit_fighter", "unit_guard", "unit_scout:trickster", mage], { unit_scout: "staff" });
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
      expect(next.log.length > state.log.length || next.units.some(u => u.shield && !state.units.find(v => v.id === u.id)?.shield)).toBe(true);
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  const casts = state.log.filter(e => e.type === "cast");
  if (hybrid === "battlemage") {
    const bolt = casts.find(e => e.skill === "Lightning Bolt")!;
    const target = bolt.hits.find(h => h.targetId === "enemy_monk")!;
    expect(target.dazzles).toBe(true);
    expect(casts.some(e => e.skill === "Flame Cross" && e.casterId === bolt.casterId && e.turn > bolt.turn &&
      e.hits.some(h => h.targetId === target.targetId && h.blinds))).toBe(true);
  } else if (chain) {
    const cast = casts.find(e => e.skill === "Chain Lightning")!;
    expect(new Set(cast.hits.filter(h => h.damage > 0).map(h => h.targetId)).size).toBeGreaterThanOrEqual(3);
  } else {
    expect(casts.some(e => e.skill === "Arc" && e.hits.some(h => h.dazzles))).toBe(true);
  }
});
