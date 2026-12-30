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
type Route = { seed: number; kit: "volley" | "pierce" | "bow" | "juggernaut"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { kit: "volley", formation: [[6, 8], [4, 8], [2, 9], [6, 9]], seed: 104, turns: [
    [["guard", "+protect", [4, 6]], ["scout", "+hide", [3, 6]], ["fighter", "+walk", [6, 5]], ["mage", "+walk", [6, 6]]],
    [["mage", [5, 1], [5, 5]], ["fighter", "volley 4 2", [7, 3]], ["scout", "enemy_fighter", [1, 4]], ["guard", "+challenge", [4, 2]]],
    [["scout", "enemy_fighter", [1, 5]], ["fighter", "pierce enemy_monk", [7, 0]], ["guard", "enemy_monk", [3, 0]], ["mage", "+storm enemy_scout", [7, 5]]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "enemy_scout", [7, 3]], ["guard", "enemy_monk", [4, 1]]],
    [["fighter", "revive mage", [7, 4]], ["scout", "+hide"], ["guard", "+challenge", [5, 2]]],
    [["guard", "enemy_monk", [4, 3]], ["scout", "enemy_monk", [3, 2]], ["fighter", "pierce enemy_monk", [6, 3]], ["mage", [5, 2], [8, 3]]],
    [["fighter", "enemy_guard", [8, 4]], ["guard", "enemy_monk", [4, 1]], ["scout", "enemy_monk", [3, 3]]],
  ] },
  { kit: "pierce", formation: [[4, 8], [3, 9], [2, 8], [7, 9]], seed: 105, turns: [
    [["fighter", "+spin 4 3", [4, 5]], ["guard", "+protect", [3, 6]], ["mage", "+walk", [7, 6]], ["scout", "+hide", [2, 6]]],
    [["scout", "pierce enemy_mage", [0, 5]], ["mage", [4, 3], [7, 4]], ["guard", "+challenge", [4, 4]]],
    [["guard", "revive fighter", [5, 3]], ["mage", "+attack enemy_monk 7 7"], ["scout", "enemy_fighter", [3, 5]]],
    [["scout", "enemy_scout", [2, 3]], ["mage", "+storm enemy_guard", [5, 8]], ["fighter", "+spin 3 4"], ["guard", "enemy_monk", [3, 2]]],
    [["guard", "+challenge", [2, 4]], ["scout", "pierce enemy_monk"]],
    [["guard", "enemy_monk", [3, 5]], ["scout", "enemy_monk", [4, 2]]],
    [["scout", "+hide"], ["guard", "enemy_guard", [4, 6]]],
    [["guard", "+challenge"], ["scout", "pierce enemy_guard", [2, 3]]],
    [["scout", "enemy_guard", [1, 5]]],
  ] },
  { kit: "bow", formation: [[6, 9], [3, 9], [2, 9], [3, 8]], seed: 120, turns: [
    [["mage", [5, 3], [5, 7]], ["scout", "charged_shot 3 2 enemy_fighter", [3, 7]], ["guard", "+protect", [4, 7]], ["fighter", "+spin 5 4", [6, 5]]],
    [["fighter", "cut enemy_guard", [6, 2]], ["scout", "pierce enemy_fighter", [2, 9]], ["guard", "enemy_fighter", [3, 5]]],
    [["scout", "+hide"], ["guard", "+challenge", [4, 3]], ["mage", [6, 2], [6, 6]]],
    [["scout", "enemy_monk", [4, 9]], ["mage", "+storm enemy_monk", [8, 5]], ["guard", "revive fighter", [5, 2]]],
    [["fighter", "revive mage", [8, 4]], ["scout", "pierce enemy_monk", [5, 7]], ["guard", "enemy_guard", [4, 3]]],
    [["guard", "+challenge", [5, 5]], ["mage", [4, 2], [6, 4]], ["fighter", "cut enemy_monk", [7, 4]], ["scout", "enemy_monk"]],
    [["scout", "enemy_monk", [8, 7]]],
  ] },
  { kit: "juggernaut", formation: [[7, 8], [5, 8], [6, 9], [4, 9]], seed: 22, turns: [
    [["mage", [4, 4], [4, 8]], ["fighter", "+spin 7 3", [7, 5]], ["scout", "+hide", [7, 7]], ["guard", "+protect", [6, 8]]],
    [["scout", "pierce enemy_monk"], ["mage", "+storm enemy_monk", [6, 7]], ["guard", "+challenge", [6, 5]]],
    [["mage", [6, 2], [7, 5]], ["scout", "enemy_fighter", [7, 6]]],
    [["scout", "enemy_guard", [8, 5]]],
    [["scout", "enemy_mage", [9, 3]]],
    [["scout", "pierce enemy_monk"]],
    [["scout", "enemy_monk"]],
    [["scout", "enemy_monk", [8, 4]]],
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
    case "pierce": return useSkill(state, "piercing_shot", target);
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
  const ref = kit === "volley" ? "unit_fighter" : "unit_scout";
  const initial = fieldLineup(base, 4, team, 20, {
    [ref]: ["attack", "speed"], ...(kit === "volley" && { unit_scout: ["speed", "resistance"] }),
  }, team.map(v => v === ref ? v + ":ranger" : kit === "volley" && v === "unit_scout" ? v + ":chronomancer" : v),
  kit === "bow" ? { [ref]: "bow" } : {});
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) placing = formationTap(formationTap(placing, unit), { column, row });
  });
  let state = startBattle({ ...initial, enemySeed: seed }, placing)!;
  let locked: Square | undefined;
  let pierced: string | undefined;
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
      if (String(play[1]).endsWith(" enemy_fighter") && String(play[1]).startsWith("charged_shot ")) {
        const target = state.units.find(u => u.id === "enemy_fighter")!;
        locked = [target.column, target.row];
      }
      if (String(play[1]).startsWith("pierce ")) {
        const hit = next.log.at(-1);
        if (hit?.type === "attack" && hit.secondDamage &&
            next.units.find(u => u.id === hit.targetId)?.pierced?.cut === 0.5) pierced ??= hit.targetId;
      }
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  if (kit === "pierce") expect(pierced).toBeTruthy();
  if (kit === "juggernaut") expect(pierced).toBe("enemy_monk");
  if (kit === "volley" || kit === "bow") {
    const shot = state.log.find(e => e.type === "cast" && e.skill === (kit === "volley" ? "Volley" : "Charged Shot"));
    if (shot?.type !== "cast") throw new Error("Ranger skill never landed");
    const enemies = shot.hits.filter(h => h.targetId.startsWith("enemy"));
    if (kit === "volley") expect(enemies.length).toBeGreaterThanOrEqual(2);
    else {
      expect(locked).toBeDefined();
      expect(shot.centre).not.toMatchObject({ column: locked![0], row: locked![1] });
      expect(enemies[0].targetId).toBe("enemy_fighter");
    }
  }
});
