import { inspectionArea } from "../src/engine/core/boardReach";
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
type Route = { kit: "sword" | "staff" | "earth" | "bastion"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { kit: "sword", formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["mage", [4, 3], [4, 7]], ["scout", "enemy_guard", [3, 4]], ["guard", "raise"]],
    [["guard", "stone_wall 3 5", [3, 6]], ["mage", "enemy_mage", [5, 6]]],
    [["guard", "revive scout", [2, 4]], ["mage", [5, 6], [5, 4]], ["fighter", "enemy_scout", [6, 7]], ["scout", "enemy_fighter", [5, 6]]],
    [["scout", "enemy_monk", [4, 4]], ["guard", "enemy_monk"], ["fighter", "revive mage", [6, 4]], ["mage", "enemy_monk", [3, 3]]],
    [["scout", "enemy_monk", [3, 5]], ["fighter", "cut enemy_monk", [4, 4]], ["guard", "enemy_monk"], ["mage", [3, 3], [1, 3]]],
    [["mage", "enemy_guard"]],
  ] },
  { kit: "staff", formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify guard"]],
    [["mage", [4, 3], [4, 7]]],
    [["fighter", "cut enemy_scout", [6, 7]], ["scout", "enemy_mage", [3, 5]], ["mage", "stone_wall 3 4", [2, 7]]],
    [["fighter", "enemy_scout", [5, 8]], ["mage", [4, 7], [2, 9]], ["guard", "enemy_monk", [3, 7]]],
    [["fighter", "cut enemy_guard", [4, 7]], ["guard", "revive scout", [3, 4]], ["mage", "enemy_fighter", [1, 8]], ["scout", "enemy_fighter", [3, 7]]],
    [["scout", "enemy_monk", [4, 9]], ["fighter", "enemy_monk", [3, 8]]],
    [["fighter", "cut enemy_monk"]],
  ] },
  { kit: "earth", formation: [[4, 8], [4, 9], [5, 8], [6, 8]], turns: [
    [["scout", "hide"], ["guard", "fortify guard"], ["mage", "summon earth 6 6", [7, 6]]],
    [["mage", [6, 2], [5, 5]], ["earth", "rockfall 6 4", [5, 4]], ["scout", "enemy_mage", [5, 3]], ["guard", "raise"]],
    [["scout", "enemy_monk", [7, 3]], ["guard", "enemy_guard", [4, 6]], ["mage", "enemy_scout", [5, 3]], ["fighter", "cut enemy_guard", [5, 5]]],
    [["fighter", "enemy_scout", [6, 6]], ["scout", "enemy_scout", [7, 5]], ["guard", "enemy_monk", [5, 5]]],
    [["guard", "revive fighter", [6, 7]], ["fighter", "revive mage", [6, 3]], ["scout", "enemy_monk", [3, 5]], ["mage", [5, 5], [4, 2]]],
    [["scout", "enemy_fighter", [4, 2]], ["fighter", "cut enemy_fighter", [6, 2]]],
    [["guard", "enemy_guard", [6, 4]], ["scout", "enemy_monk", [6, 0]], ["fighter", "enemy_monk", [5, 1]]],
    [["fighter", "cut enemy_guard", [3, 2]], ["guard", "enemy_guard", [4, 3]]],
  ] },
  { kit: "bastion", formation: [[6, 8], [6, 9], [5, 9], [2, 9]], turns: [
    [["guard", "fortify guard"], ["mage", "summon earth 2 7", [2, 8]]],
    [["scout", "enemy_mage", [5, 4]], ["mage", [4, 3], [4, 7]], ["earth", "bastion 4 5", [4, 6]]],
    [["fighter", "cut enemy_scout", [3, 7]], ["scout", "enemy_scout", [2, 6]], ["mage", "enemy_scout", [5, 6]]],
    [["fighter", "revive mage", [6, 6]], ["mage", [1, 5], [4, 6]], ["scout", "enemy_fighter", [5, 4]]],
    [["fighter", "cut enemy_fighter", [5, 5]], ["guard", "fortify guard"], ["mage", "enemy_fighter", [5, 6]], ["scout", "enemy_monk", [3, 4]]],
    [["scout", "enemy_monk", [3, 6]], ["guard", "revive mage", [6, 6]], ["fighter", "enemy_monk", [3, 4]], ["mage", [4, 5], [5, 3]]],
    [["mage", "enemy_monk", [4, 4]]],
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
  if (typeof action !== "string") return previewArea(state, id, "flame_cross", { column: action[0], row: action[1] })!.result;
  const [verb, target, x, y] = action.split(" ");
  switch (verb) {
    case "summon": return previewSummon(state, "earth", { column: Number(x), row: Number(y) })!.result;
    case "hide": return useSkill(state, "stealth", id);
    case "raise": return raiseShield(state, "up");
    case "bastion":
    case "rockfall":
    case "stone_wall": {
      const cast = previewArea(state, id, verb, { column: Number(target), row: Number(x) })!;
      expect(cast.result.rubble?.length).toBeGreaterThan(0);
      if (id === "guard") expect(cast.hits.some(h => h.earthDamage && h.damage > h.earthDamage)).toBe(true);
      if (id === "mage") {
        const after = { ...cast.result, phase: "enemy" as const };
        const before = { ...after, rubble: [] };
        expect(after.units.some(u => u.faction === "enemy" &&
          inspectionArea(before,u.id)?.move.some(t => !inspectionArea(after,u.id)?.move.some(a =>
            a.row === t.row && a.column === t.column)))).toBe(true);
      }
      return cast.result;
    }
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $kit against the default five", ({ kit, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const ref = kit === "sword" ? "unit_guard" : "unit_class_mage";
  const summoner = kit === "earth" || kit === "bastion";
  const initial = fieldLineup(base, 4, team, 20, { [ref]: ["magic", summoner ? "hp" : "defense"] },
    team.map(v => v === ref ? v + (summoner ? ":summoner" : ":runeknight") : v));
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
      // Replay the Slayer's decision with only the wall removed. It would Sunder the Assassin.
      const blocked = kit === "bastion" && i === 2;
      const start = state.log.length;
      const scout = state.units.find(u => u.id === "scout")!;
      if (blocked) {
        const clear = nextEnemyAction({ ...state, rubble: [] });
        expect(clear.log.at(-1)).toMatchObject({ type: "attack", attackerId: "enemy_fighter", targetId: "scout", skill: "Sunder" });
        expect(inspectionArea(state, "enemy_fighter")!.attack).not.toContainEqual({ column: scout.column, row: scout.row });
      }
      for (let n = 0; n < 20; n++) {
        const next = nextEnemyAction(state);
        if (next === state) break;
        state = next;
      }
      if (blocked) {
        expect(state.log.slice(start).some(e => e.type === "attack" && e.attackerId === "enemy_fighter")).toBe(false);
        expect(state.units.find(u => u.id === scout.id)!.hp).toBe(scout.hp);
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
});
