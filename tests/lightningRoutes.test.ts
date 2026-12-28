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
  { hybrid: "battlemage", formation: [[7, 8], [2, 8], [3, 9], [4, 8]], seed: 105, turns: [
    [["mage", [3, 2], [3, 6]], ["scout", "+hide", [5, 8]], ["guard", "+protect", [1, 7]]],
    [["scout", "enemy_mage", [5, 4]], ["guard", "revive mage", [3, 7]], ["fighter", "+spin 7 6"]],
    [["scout", "enemy_monk", [7, 5]], ["guard", "+challenge", [2, 8]], ["fighter", "revive mage", [4, 6]]],
    [["mage", "lightning_bolt 5 4", [4, 4]], ["scout", "icing enemy_monk"], ["guard", "+protect", [5, 8]], ["fighter", "enemy_monk", [6, 4]]],
    [["mage", [6, 4], [3, 3]], ["scout", "enemy_monk"], ["fighter", "+spin 4 7", [4, 5]], ["guard", "enemy_scout"]],
    [["mage", "enemy_fighter", [3, 5]], ["scout", "enemy_fighter", [5, 7]], ["guard", "+challenge"]],
    [["mage", [4, 9], [2, 7]], ["scout", "enemy_guard", [6, 9]]],
  ] },
  { hybrid: "summoner", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], seed: 22, turns: [
    [["mage", "summon lightning 6 4", [6, 5]], ["lightning", "arc 5 2", [5, 3]], ["guard", "+protect", [5, 7]], ["scout", "+hide", [4, 4]]],
    [["mage", [4, 1], [4, 5]], ["lightning", "enemy_guard", [3, 3]], ["scout", "enemy_mage", [3, 0]]],
    [["guard", "revive mage", [4, 6]], ["fighter", "+spin 5 4", [5, 5]], ["scout", "+blink 4 4 3 4", [2, 4]]],
    [["mage", [4, 2], [2, 4]], ["scout", "enemy_guard", [4, 2]], ["guard", "+challenge", [4, 5]], ["fighter", "cut enemy_guard", [5, 3]]],
    [["fighter", "enemy_fighter"], ["guard", "+protect", [3, 4]], ["scout", "enemy_fighter", [5, 1]]],
    [["mage", [4, 2], [1, 3]], ["fighter", "enemy_monk", [6, 0]], ["scout", "+blink 5 0 5 1", [4, 0]]],
    [["guard", "+challenge", [4, 2]], ["scout", "enemy_monk", [5, 0]]],
    [["mage", [3, 0], [3, 2]], ["scout", "enemy_monk", [3, 0]], ["guard", "enemy_monk", [4, 1]]],
  ] },
  { hybrid: "summoner", chain: true, formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 22, turns: [
    [["mage", "summon lightning 2 5", [2, 6]], ["lightning", "chain_lightning 3 3", [3, 4]], ["guard", "+protect", [3, 6]], ["scout", "+hide", [5, 4]]],
    [["mage", [4, 2], [3, 5]], ["fighter", "+spin 5 3", [5, 5]], ["scout", "+blink 3 3 3 2", [2, 3]], ["guard", "+challenge", [3, 4]]],
    [["mage", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_monk", [7, 4]], ["scout", "enemy_monk", [6, 3]], ["guard", "+protect", [5, 3]]],
    [["fighter", "revive mage", [3, 4]], ["scout", "enemy_monk", [9, 5]]],
    [["fighter", "+spin 8 4", [7, 4]], ["scout", "+blink 9 4 9 3"], ["guard", "revive mage", [3, 4]]],
    [["scout", "enemy_monk"], ["guard", "+challenge", [1, 3]]],
    [["guard", "enemy_scout", [2, 2]]],
    [["fighter", "+spin 2 4", [4, 4]], ["guard", "+protect", [2, 3]], ["scout", "+hide", [4, 3]]],
    [["guard", "+challenge", [1, 4]], ["fighter", "cut enemy_guard", [2, 5]], ["scout", "+blink 1 5 1 6", [2, 4]]],
    [["guard", "enemy_guard", [0, 6]], ["fighter", "enemy_guard", [1, 5]]],
    [["fighter", "cut enemy_scout", [0, 8]], ["guard", "+bash enemy_guard", [0, 3]]],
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
