import { extraPlay } from "./routeActions";
import { expect, test } from "vitest";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { previewArea } from "../src/engine/core/area";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

type Square = [number, number];
type Play = [id: string, action: string | Square, move?: Square];
type Route = { seed: number; origin: string; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "unit_fighter", formation: [[7, 9], [6, 9], [6, 8], [4, 9]], seed: 22, turns: [
    [["guard", "+protect", [7, 8]], ["scout", "+hide", [5, 4]]],
    [["fighter", "spell enemy_fighter", [5, 7]], ["mage", [4, 2], [4, 6]], ["guard", "+walk", [7, 5]], ["scout", "+blink 5 2 5 3", [4, 3]]],
    [["scout", "enemy_monk", [7, 3]], ["mage", "+storm enemy_guard", [4, 3]], ["fighter", "+walk", [5, 6]], ["guard", "+challenge", [6, 3]]],
    [["fighter", "spell enemy_guard", [3, 5]], ["guard", "revive mage", [4, 4]], ["scout", "enemy_fighter", [5, 2]]],
    [["mage", [6, 3]], ["fighter", "enemy_scout", [6, 3]], ["scout", "+blink 8 3 9 3", [8, 4]], ["guard", "+protect"]],
    [["guard", "+walk", [7, 4]], ["mage", "+walk", [6, 4]], ["scout", "enemy_monk", [8, 2]], ["fighter", "spell enemy_monk", [8, 1]]],
    [["mage", [9, 3]], ["scout", "enemy_monk", [9, 3]]],
  ] },
  { origin: "unit_scout", formation: [[7, 9], [6, 9], [6, 8], [4, 9]], seed: 22, turns: [
    [["mage", "+walk", [4, 6]], ["fighter", "+walk", [6, 6]], ["guard", "+protect", [6, 7]], ["scout", "+hide", [6, 3]]],
    [["scout", "icing enemy_mage", [6, 1]], ["mage", "+storm enemy_guard", [4, 3]], ["guard", "+challenge", [6, 4]], ["fighter", "+spin 7 2", [7, 4]]],
    [["fighter", "revive mage", [5, 3]], ["guard", "enemy_scout", [7, 2]], ["scout", "enemy_fighter", [3, 2]]],
    [["scout", "icing enemy_guard", [3, 5]], ["fighter", "enemy_fighter", [3, 2]], ["guard", "revive mage", [4, 2]]],
    [["fighter", "cut enemy_guard", [3, 4]], ["guard", "+challenge"], ["scout", "enemy_monk", [5, 3]], ["mage", [5, 1]]],
    [["guard", "enemy_monk", [5, 1]], ["scout", "icing enemy_monk"], ["fighter", "+spin 1 1", [1, 2]], ["mage", "enemy_monk", [3, 2]]],
    [["mage", [4, 2], [3, 3]]],
  ] },
  { origin: "unit_class_mage", formation: [[4, 8], [5, 9], [6, 8], [5, 8]], seed: 22, turns: [
    [],
    [["mage", "shards enemy_fighter", [2, 8]], ["fighter", "+spin 5 3", [4, 4]], ["guard", "+protect", [6, 9]], ["scout", "+blink 5 2 6 2", [6, 3]]],
    [["mage", [4, 4], [4, 8]], ["guard", "+walk", [5, 7]], ["fighter", "enemy_scout", [6, 4]], ["scout", "enemy_scout", [4, 4]]],
    [["fighter", "cut enemy_guard"], ["scout", "enemy_guard", [7, 3]], ["guard", "revive mage", [4, 7]]],
    [["mage", "enemy_fighter", [1, 8]], ["scout", "enemy_monk", [6, 6]], ["guard", "+challenge", [2, 8]]],
    [["scout", "+blink 2 7 2 6", [3, 7]], ["mage", [6, 6], [4, 8]], ["guard", "+protect", [3, 8]]],
    [["mage", "enemy_monk", [5, 7]], ["guard", "enemy_monk", [5, 8]], ["scout", "enemy_monk", [6, 7]]],
    [["mage", "enemy_monk", [6, 9]], ["scout", "enemy_monk", [7, 8]]],
  ] },
];

function nextTurn(state: BattleState) {
  state = endPhase(state);
  for (let i=0; i<20; i++) {
    const next = nextEnemyAction(state);
    if (next === state) return endPhase(state);
    state = next;
  }
  throw Error("Enemy phase did not finish");
}

test.each(routes)("level 20 magic tree win from $origin", ({ seed, origin,formation,turns}) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const party = defaultTicks(base);
  const fighter = origin === "unit_fighter";
  const focus = fighter ? ["attack","magic"] as const :
    origin === "unit_scout" ? ["speed"] as const : ["speed","magic"] as const;
  const promoted = party.map(id => id === origin ? id + (fighter ? ":battlemage" : ":trickster") : id);
  const initial = fieldLineup(base,4,party,20,{[origin]:focus},promoted);
  let placing = openFormation(initial);
  formation.forEach(([column,row],i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing,unit),{column,row});
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  let weapon = false, spell = false;

  function play([id,action,move]: Play) {
    state = selectUnit(state,id);
    expect(state.selectedUnitId).toBe(id);
    if (typeof action === "string" && action.startsWith("icing ")) {
      state = useSkill(state,"ice_illusion",id);
      action = action.slice(6);
    }
    if (move) {
      const moved = moveUnit(state,...move);
      expect(moved).not.toBe(state);
      state = moved;
    }
    if (typeof action === "string" && action.startsWith("+")) return extraPlay(state, id, action);
    if (typeof action !== "string") {
      return previewArea(state,id,"flame_cross",{column:action[0],row:action[1]})!.result;
    }
    const [verb,target] = action.split(" ");
    if (verb === "hide") return useSkill(state,"stealth",id);
    if (verb === "raise") return raiseShield(state,"up");
    if (verb === "fortify") return raiseShield(useSkill(state,"fortify",id),"up",id,true);
    if (verb === "revive") return useItem(state,"smelling_salts",target);
    if (verb === "cut") return useSkill(state,"sunder",target);
    if (verb === "spell" || verb === "shards") {
      const aim = state.units.find(u => u.id === target)!;
      const cast = verb === "spell" ? previewArea(state,id,"spellstrike",aim)!
        : previewArea(state,id,"frost_shards",aim,target)!;
      if (cast.hits.some(h => h.edge && h.damage && !h.friendly)) spell = true;
      return cast.result;
    }
    const hit = previewAttack(state,id,action)!;
    if (hit.edge && hit.damage) weapon = true;
    return attackUnit(state,action);
  }

  for (const [i,actions] of turns.entries()) {
    if (i) state = nextTurn(state);
    for (const action of actions) {
      const next = play(action);
      expect(next).not.toBe(state);
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({outcome:"victory",turn:turns.length});
  if (fighter) expect({weapon,spell}).toEqual({weapon:true,spell:true});
  if (origin === "unit_scout") expect(state.log.some(e => e.type === "chill_step" && e.gains.length)).toBe(true);
  if (origin === "unit_class_mage") expect(state.log.some(e =>
    e.type === "cast" && e.skill === "Frost Shards" && e.released && e.hits.some(h => h.chillHits))).toBe(true);
});
