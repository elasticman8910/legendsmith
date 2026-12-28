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
    [["scout", "+walk", [8, 5]], ["mage", [3, 1], [3, 5]], ["fighter", "+spin 7 0", [5, 0]], ["guard", "charge 5 2", [6, 2]]],
    [["scout", "+blink 2 5 2 6", [4, 5]], ["guard", "revive mage", [4, 5]], ["fighter", "+walk", [4, 0]]],
    [["fighter", "enemy_fighter", [4, 3]], ["guard", "charge 6 5", [6, 6]], ["scout", "enemy_scout", [3, 9]]],
    [["guard", "enemy_monk", [3, 4]], ["scout", "+hide"]],
    [["scout", "+blink 3 5 4 5", [2, 6]], ["guard", "charge 3 3", [2, 3]]],
    [["guard", "enemy_monk", [3, 3]], ["scout", "enemy_monk", [3, 1]]],
    [["guard", "charge 2 1", [2, 2]], ["scout", "enemy_monk", [1, 0]]],
    [["guard", "enemy_monk", [2, 0]], ["scout", "+blink 3 0 4 0", [2, 1]]],
    [["guard", "charge 2 1", [2, 2]], ["scout", "enemy_guard", [2, 1]]],
    [["guard", "enemy_guard", [3, 0]], ["scout", "enemy_guard", [4, 1]]],
  ] },
  { kit: "daggers", formation: [[7, 9], [7, 8], [5, 8], [5, 9]], seed: 113, turns: [
    [],
    [["mage", "+storm enemy_fighter", [3, 9]], ["fighter", "+spin 7 5", [7, 5]], ["guard", "+challenge", [7, 6]], ["scout", "enemy_fighter", [2, 6]]],
    [["scout", "charge 3 7", [2, 7]], ["fighter", "enemy_scout", [8, 7]], ["guard", "enemy_monk"]],
    [["scout", "enemy_fighter", [4, 6]], ["fighter", "revive guard", [8, 6]]],
    [["scout", "enemy_mage", [6, 4]], ["fighter", "+spin 4 5", [6, 5]], ["guard", "+challenge", [6, 7]]],
    [["scout", "enemy_monk", [7, 7]], ["fighter", "cut enemy_monk", [5, 8]], ["guard", "enemy_monk", [7, 8]]],
    [["fighter", "enemy_monk"], ["guard", "revive scout", [7, 6]]],
    [["scout", "charge 8 7"], ["fighter", "+spin 8 8", [7, 9]], ["guard", "+bash enemy_monk", [8, 6]]],
    [["scout", "enemy_guard", [7, 9]], ["fighter", "cut enemy_guard", [6, 8]], ["guard", "+challenge", [7, 6]]],
    [["scout", "charge 8 7", [8, 8]], ["guard", "+protect", [7, 8]], ["fighter", "enemy_guard", [7, 6]]],
    [["scout", "enemy_guard", [6, 5]], ["fighter", "cut enemy_guard", [8, 5]]],
  ] },
  { kit: "lance", formation: [[5, 9], [3, 9], [4, 8], [6, 8]], seed: 102, turns: [
    [["guard", "+walk", [3, 5]], ["scout", "+hide", [5, 6]], ["mage", [6, 1], [6, 5]]],
    [["guard", "+walk", [3, 4]], ["mage", "+storm enemy_mage", [6, 3]], ["fighter", "+walk", [4, 6]], ["scout", "+blink 4 1 4 0", [5, 1]]],
    [["guard", "revive mage", [5, 3]], ["scout", "enemy_fighter", [2, 2]], ["fighter", "+spin 3 3", [3, 4]]],
    [["guard", "charge 4 4", [3, 4]], ["scout", "enemy_monk", [5, 3]], ["fighter", "revive mage", [6, 2]]],
    [["guard", "enemy_monk", [2, 6]], ["fighter", "+walk", [5, 2]], ["scout", "+blink 4 6 4 7", [5, 6]]],
    [["guard", "charge 3 8", [2, 8]], ["scout", "enemy_monk", [2, 4]], ["fighter", "+spin 4 7", [5, 6]]],
    [["guard", "+walk", [3, 6]], ["scout", "enemy_guard", [4, 1]], ["fighter", "cut enemy_guard", [4, 3]]],
    [["guard", "charge 3 5"], ["fighter", "enemy_guard", [3, 0]], ["scout", "+blink 3 1 4 1", [2, 1]]],
  ] },
  { kit: "remount", formation: [[3, 9], [7, 8], [6, 8], [5, 9]], seed: 22, turns: [
    [["guard", "+protect", [5, 7]], ["scout", "+walk", [5, 6]]],
    [["scout", "foot enemy_scout"], ["fighter", "+spin 4 5", [4, 7]], ["mage", [5, 4], [4, 7]]],
    [["guard", "revive scout"], ["mage", "+storm enemy_guard", [3, 7]], ["fighter", "cut enemy_guard"]],
    [["guard", "+challenge", [5, 4]], ["mage", [6, 3], [6, 7]], ["fighter", "revive scout", [5, 5]]],
    [["scout", "mount"], ["guard", "enemy_monk", [4, 3]], ["mage", "enemy_fighter", [5, 7]], ["fighter", "+spin 5 4", [6, 5]]],
    [["scout", "enemy_monk", [6, 3]], ["mage", [5, 2], [6, 5]], ["fighter", "cut enemy_monk"], ["guard", "enemy_monk", [5, 2]]],
    [["scout", "enemy_monk", [4, 4]]],
  ] },
  { kit: "through", formation: [[5, 8], [4, 8], [5, 9], [2, 9]], seed: 112, turns: [
    [],
    [["mage", "+cross 3 7 0 9"], ["fighter", "+spin 3 7", [4, 6]], ["guard", "enemy_scout", [5, 7]], ["scout", "enemy_fighter", [2, 8]]],
    [["scout", "enemy_mage", [3, 6]], ["guard", "revive fighter", [3, 8]], ["mage", "+walk", [2, 9]]],
    [["scout", "enemy_mage", [4, 3]], ["mage", [4, 5], [4, 8]], ["guard", "+challenge", [3, 6]], ["fighter", "cut enemy_monk", [5, 6]]],
    [["scout", "+walk", [5, 0]], ["fighter", "+spin 5 6", [5, 7]], ["mage", "enemy_monk", [4, 6]], ["guard", "+protect"]],
    [["scout", "through 5 5"], ["fighter", "cut enemy_guard", [5, 4]], ["mage", [5, 2], [4, 5]], ["guard", "+walk", [3, 3]]],
    [["scout", "enemy_monk", [4, 2]]],
  ] },
  { kit: "horsemanship", formation: [[2, 8], [6, 8], [7, 8], [5, 8]], seed: 103, turns: [
    [["scout", "remount enemy_mage", [6, 3]], ["fighter", "+spin 4 4", [4, 6]], ["mage", [5, 1], [5, 5]], ["guard", "+protect", [5, 6]]],
    [["fighter", "cut enemy_scout", [5, 1]], ["mage", "enemy_monk"], ["scout", "charge 6 1", [6, 0]], ["guard", "+challenge", [6, 4]]],
    [["fighter", "enemy_fighter", [5, 3]], ["scout", "enemy_monk", [8, 3]], ["mage", [6, 2], [4, 4]], ["guard", "enemy_monk"]],
    [["guard", "revive scout", [7, 3]], ["fighter", "+spin 9 4", [7, 4]], ["mage", "+storm enemy_guard", [3, 6]]],
    [["scout", "enemy_monk"], ["fighter", "cut enemy_monk"], ["guard", "enemy_monk", [9, 2]], ["mage", [5, 6], [3, 8]]],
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
