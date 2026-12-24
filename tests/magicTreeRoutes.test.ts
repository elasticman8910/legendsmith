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
type Route = { origin: string; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "unit_fighter", formation: [[7, 9], [6, 9], [6, 8], [4, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["scout", "enemy_mage", [5, 4]], ["fighter", "spell enemy_fighter", [7, 5]]],
    [["mage", "enemy_fighter", [4, 6]], ["fighter", "enemy_scout", [4, 7]], ["scout", "enemy_scout", [5, 8]], ["guard", "enemy_scout", [4, 9]]],
    [["fighter", "spell enemy_monk", [2, 7]], ["guard", "revive mage", [4, 7]], ["mage", [4, 4], [5, 7]], ["scout", "enemy_guard", [3, 5]]],
    [["mage", "enemy_monk", [5, 4]], ["scout", "enemy_monk", [3, 3]], ["fighter", "enemy_monk", [3, 5]], ["guard", "enemy_monk", [4, 4]]],
  ] },
  { origin: "unit_scout", formation: [[7, 9], [6, 9], [6, 8], [4, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [["guard", "raise"], ["scout", "icing enemy_mage", [5, 4]], ["mage", [4, 3], [4, 7]]],
    [["mage", "enemy_scout", [5, 8]], ["fighter", "cut enemy_scout", [4, 9]], ["guard", "fortify"], ["scout", "enemy_scout", [4, 7]]],
    [["scout", "icing enemy_fighter", [6, 7]], ["guard", "revive mage", [6, 8]], ["mage", [4, 4], [4, 6]], ["fighter", "enemy_fighter", [4, 7]]],
    [["guard", "fortify"], ["fighter", "cut enemy_monk", [2, 5]], ["scout", "enemy_monk", [3, 6]], ["mage", "enemy_monk", [2, 6]]],
    [["fighter", "enemy_monk", [1, 5]], ["guard", "raise"], ["mage", [2, 4], [1, 7]], ["scout", "icing enemy_guard", [3, 4]]],
  ] },
  { origin: "unit_class_mage", formation: [[4, 8], [5, 9], [6, 8], [5, 8]], turns: [
    [["guard", "fortify"], ["mage", [5, 1], [5, 5]], ["scout", "hide"]],
    [["guard", "raise"], ["scout", "enemy_mage", [6, 3]], ["mage", "shards enemy_scout", [6, 6]], ["fighter", "cut enemy_scout", [5, 5]]],
    [["guard", "enemy_scout", [5, 7]], ["scout", "enemy_fighter", [6, 1]], ["mage", [4, 6], [5, 4]], ["fighter", "enemy_fighter", [6, 3]]],
    [["mage", "enemy_fighter", [5, 3]], ["guard", "enemy_monk", [4, 5]], ["scout", "enemy_monk", [5, 4]]],
    [["mage", [4, 2], [7, 2]], ["guard", "revive fighter", [5, 3]], ["scout", "enemy_guard", [4, 2]]],
    [["fighter", "cut enemy_monk", [5, 4]], ["scout", "enemy_monk", [6, 5]], ["mage", "enemy_monk", [6, 2]]],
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

test.each(routes)("level 20 magic tree win from $origin", ({origin,formation,turns}) => {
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
  let state = startBattle(initial,placing)!;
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
