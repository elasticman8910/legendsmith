import { extraPlay } from "./routeActions";
import { summarizeBattle } from "../src/translate/battleSummary";
import { mount, dismount } from "../src/engine/core/riding";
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
type Route = { seed: number; kit: "sword" | "daggers" | "lance" | "remount" | "through" | "horsemanship"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { kit: "sword", formation: [[5, 8], [6, 8], [7, 9], [5, 9]], seed: 102, turns: [
    [["fighter", "+walk", [5, 4]], ["guard", "+walk", [6, 4]], ["mage", "+walk", [5, 6]], ["scout", "+hide"]],
    [["guard", "charge 8 1", [7, 1]], ["mage", [4, 0], [4, 4]], ["scout", "+walk", [9, 6]], ["fighter", "+spin 9 2", [9, 4]]],
    [["guard", "enemy_guard", [5, 0]], ["mage", "+storm enemy_fighter", [5, 4]], ["fighter", "enemy_monk", [8, 3]], ["scout", "+blink 8 2 7 2", [9, 2]]],
    [["mage", [7, 4], [4, 5]], ["guard", "charge 6 3", [5, 3]], ["scout", "enemy_guard", [7, 0]]],
    [["scout", "enemy_monk", [6, 1]], ["guard", "revive fighter", [8, 2]], ["mage", "enemy_monk", [5, 3]]],
    [["scout", "+blink 6 3 7 3", [6, 4]]],
  ] },
  { kit: "daggers", formation: [[2, 9], [7, 8], [5, 8], [2, 8]], seed: 113, turns: [
    [],
    [["mage", "+storm enemy_scout", [3, 7]], ["fighter", "+spin 1 4", [1, 6]], ["scout", "charge 7 3", [6, 3]], ["guard", "+challenge", [7, 5]]],
    [["mage", [5, 2], [5, 6]], ["fighter", "cut enemy_fighter", [0, 6]], ["guard", "revive scout", [6, 4]]],
    [["mage", "enemy_mage", [5, 3]], ["fighter", "+walk", [3, 6]], ["scout", "charge 6 2"], ["guard", "enemy_guard", [8, 3]]],
    [["mage", [1, 6], [4, 5]], ["fighter", "+spin 5 4", [5, 5]], ["scout", "enemy_monk", [9, 4]], ["guard", "+challenge", [8, 2]]],
    [["mage", "+walk", [7, 5]], ["fighter", "revive scout_horse", [7, 3]], ["scout", "enemy_monk", [9, 1]], ["guard", "enemy_monk"]],
    [["mage", [9, 3], [8, 5]], ["fighter", "cut enemy_monk", [9, 1]], ["scout", "charge 9 2", [9, 3]], ["guard", "enemy_monk"]],
  ] },
  { kit: "lance", formation: [[5, 9], [3, 9], [4, 8], [6, 8]], seed: 102, turns: [
    [["scout", "+hide", [5, 4]], ["guard", "+walk", [3, 5]], ["mage", [6, 1], [6, 5]]],
    [["guard", "charge 3 4"], ["scout", "enemy_mage", [4, 1]], ["fighter", "+spin 5 3", [5, 5]]],
    [["fighter", "revive guard", [3, 2]], ["mage", [2, 4], [4, 6]], ["scout", "+blink 5 0 5 1", [6, 0]]],
    [["guard", "revive mage", [4, 5]], ["scout", "enemy_monk", [8, 0]], ["fighter", "cut enemy_fighter", [3, 5]]],
    [["guard", "charge 4 4", [5, 4]], ["scout", "enemy_monk", [6, 1]], ["mage", "+cross 2 8 4 9"]],
    [["guard", "enemy_guard"], ["mage", "+walk", [4, 7]], ["scout", "+blink 9 0 8 0", [8, 1]]],
    [["guard", "charge 3 2", [4, 2]], ["mage", [2, 2], [2, 6]], ["scout", "enemy_monk", [9, 2]]],
    [["guard", "enemy_guard", [3, 2]], ["mage", "+walk", [3, 6]]],
    [["guard", "charge 3 1", [4, 1]], ["mage", [3, 2], [2, 5]]],
    [["guard", "enemy_monk"], ["mage", "+walk", [3, 4]]],
    [["guard", "charge 4 1", [4, 2]], ["mage", [3, 0], [2, 3]]],
    [["guard", "enemy_monk", [5, 1]], ["mage", "+walk", [1, 1]]],
    [["guard", "charge 6 1", [6, 2]]],
  ] },
  { kit: "remount", formation: [[3, 9], [7, 8], [6, 8], [5, 9]], seed: 22, turns: [
    [["scout", "foot enemy_mage", [6, 3]], ["mage", [4, 3], [5, 6]], ["fighter", "+spin 4 4", [4, 6]], ["guard", "+protect", [5, 7]]],
    [["scout", "mount"], ["guard", "+challenge", [4, 5]], ["fighter", "enemy_monk", [5, 2]], ["mage", "+storm enemy_fighter", [6, 4]]],
    [["scout", "charge 5 5", [5, 6]], ["guard", "revive fighter", [5, 3]], ["mage", [6, 1], [6, 5]]],
    [["scout", "enemy_fighter", [7, 3]], ["guard", "+protect", [7, 4]], ["fighter", "revive mage", [5, 5]]],
    [["scout", "enemy_monk", [8, 3]], ["guard", "+challenge", [8, 2]], ["mage", [7, 1], [8, 4]], ["fighter", "+spin 6 2", [5, 3]]],
    [["scout", "enemy_guard", [5, 2]], ["mage", "enemy_guard", [7, 3]], ["fighter", "cut enemy_guard", [5, 3]]],
  ] },
  { kit: "through", formation: [[4, 9], [6, 8], [4, 8], [6, 9]], seed: 112, turns: [
    [["mage", [5, 4], [6, 7]], ["fighter", "+spin 5 4", [4, 5]], ["guard", "+protect", [4, 7]], ["scout", "+walk", [4, 3]]],
    [["scout", "+walk", [4, 0]], ["fighter", "cut enemy_fighter", [4, 3]], ["guard", "+challenge", [4, 4]]],
    [["scout", "through 4 6", [4, 1]], ["mage", [3, 5], [7, 5]], ["fighter", "enemy_guard", [4, 1]], ["guard", "+protect", [7, 4]]],
    [["mage", "+storm enemy_scout", [5, 5]], ["fighter", "+spin 4 1", [5, 2]], ["guard", "+walk", [5, 3]]],
    [["guard", "revive scout", [5, 6]]],
    [["mage", [5, 0], [5, 4]], ["scout", "+hide", [4, 2]], ["guard", "+protect", [4, 4]]],
    [["mage", "enemy_monk", [5, 3]], ["scout", "enemy_monk", [4, 1]], ["guard", "+challenge"]],
    [["mage", [5, 3], [6, 5]], ["scout", "enemy_monk", [4, 2]], ["guard", "enemy_monk", [5, 3]]],
  ] },
  { kit: "horsemanship", formation: [[2, 8], [6, 8], [7, 8], [5, 8]], seed: 103, turns: [
    [["fighter", "+walk", [1, 5]], ["mage", [5, 2], [5, 5]], ["scout", "remount enemy_mage", [6, 3]], ["guard", "+protect", [5, 6]]],
    [["mage", "enemy_guard", [4, 4]], ["scout", "enemy_monk"], ["fighter", "+spin 1 7", [1, 7]], ["guard", "+challenge", [6, 4]]],
    [["mage", [4, 3], [4, 7]], ["guard", "+protect"], ["scout", "charge 5 2", [6, 2]], ["fighter", "+walk", [3, 6]]],
    [["mage", "+storm enemy_fighter", [4, 4]], ["scout", "enemy_fighter", [2, 4]], ["guard", "enemy_guard"]],
    [["guard", "enemy_monk", [5, 5]], ["mage", [4, 4], [5, 2]]],
    [["guard", "revive mage", [5, 3]]],
    [["guard", "+challenge", [4, 3]], ["mage", [5, 2], [6, 5]]],
    [["mage", "+walk", [7, 3]], ["guard", "enemy_monk", [3, 3]]],
    [["guard", "enemy_monk"], ["mage", [2, 2], [4, 3]]],
    [["guard", "enemy_monk"]],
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
  const [verb, target, x] = action.split(" ");
  switch (verb) {
    case "hide": return useSkill(state, "stealth", id);
    case "raise": return raiseShield(state, "up");
    case "charge": return previewArea(state, id, verb, { column: Number(target), row: Number(x) })!.result;
    case "foot": {
      const foot = dismount(state, state.units.find(u => u.id === id));
      expect(foot.units.find(u => u.id === id)?.mounted).toBeFalsy();
      const hit = attackUnit(foot, target);
      expect(hit).not.toBe(foot);
      return hit;
    }
    case "through": {
      const stop = { column: Number(target), row: Number(x) };
      const p = previewArea(state, id, "ride_through", stop)!;
      expect(p.hits).toHaveLength(2);
      expect(p.hits.every(h => !h.friendly && h.damage > 0 && h.hit.row < stop.row)).toBe(true);
      expect(p.result.units.find(u => u.id === id)).toMatchObject({ ...stop, mounted: true });
      return p.result;
    }
    case "remount": {
      const foot = dismount(state, state.units.find(u => u.id === id));
      expect(foot.units.find(u => u.id === id)?.mounted).toBeFalsy();
      const up = mount(foot);
      expect(up.units.find(u => u.id === id)?.mounted).toBe(true);
      const hit = attackUnit(up, target);
      expect(hit.units.find(u => u.id === target)!.hp).toBeLessThan(state.units.find(u => u.id === target)!.hp);
      return hit;
    }
    case "mount": {
      const up = mount(state);
      expect(up.units.find(u => u.id === id)?.mounted).toBe(true);
      return up;
    }
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $kit against the default five", ({ seed, kit, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const ref = kit === "sword" || kit === "lance" ? "unit_guard" : "unit_scout";
  const initial = fieldLineup(base, 4, team, 20, { [ref]: ["defense", "speed"] },
    team.map(v => v === ref ? v + ":outrider" : v), kit === "lance" ? { [ref]: kit } : {});
  let pushed = false;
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
      if (String(play[1]).startsWith("charge")) {
        pushed ||= next.units.some((u,i) => u.faction === "enemy" && (u.column !== state.units[i].column || u.row !== state.units[i].row));
      }
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  const summary = summarizeBattle(state);
  if (!summary.ok) throw new Error(summary.error);
  expect(Object.keys(summary.summary.unit_fates)).toHaveLength(9);
  if (kit === "sword") expect(pushed).toBe(true);
  if (kit === "daggers" || kit === "lance") {
    expect(state.log.some(e => e.type === "cast" && e.skill === "Charge" &&
      e.hits.filter(h => h.targetId.startsWith("enemy") && h.damage > 0).length === (kit === "daggers" ? 3 : 2))).toBe(true);
  }
});
