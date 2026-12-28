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
type Route = { seed: number; origin: string; hybrid: "warden" | "chronomancer"; formation: Square[]; turns: Play[][] };
const routes: Route[] = [
  { origin: "unit_acolyte", hybrid: "warden", formation: [[6, 8], [7, 8], [5, 8], [3, 8]], seed: 102, turns: [
    [["scout", "+hide", [6, 5]], ["mage", [5, 1], [5, 5]], ["unit_acolyte", "lifelink mage", [5, 7]]],
    [["mage", "+storm enemy_monk", [6, 4]], ["scout", "+blink 8 0 7 0", [8, 2]]],
    [["fighter", "revive mage", [6, 5]], ["unit_acolyte", "lifelink mage", [6, 6]], ["scout", "enemy_fighter", [6, 2]]],
    [["mage", [5, 4], [9, 4]], ["fighter", "+spin 4 1", [6, 1]], ["scout", "+hide"], ["unit_acolyte", "enemy_guard", [6, 4]]],
    [["mage", "+storm enemy_guard", [8, 2]], ["scout", "revive fighter", [5, 1]], ["unit_acolyte", "enemy_guard", [5, 2]]],
    [["fighter", "cut enemy_guard", [4, 3]], ["scout", "+blink 6 2 6 1", [6, 3]], ["unit_acolyte", "enemy_monk", [5, 1]]],
    [["mage", [4, 0], [7, 0]], ["scout", "enemy_monk", [3, 1]], ["unit_acolyte", "enemy_monk", [5, 0]]],
    [["mage", "+storm enemy_monk", [5, 1]], ["unit_acolyte", "enemy_monk", [4, 1]]],
    [["unit_acolyte", "enemy_monk", [3, 2]]],
  ] },
  { origin: "unit_monk", hybrid: "warden", formation: [[3, 9], [7, 9], [5, 9], [2, 9]], seed: 103, turns: [
    [["scout", "+hide", [6, 5]]],
    [["mage", [4, 3], [4, 7]], ["fighter", "smite 4 7", [4, 8]], ["scout", "+blink 5 3 5 4", [6, 4]], ["unit_monk", "sacrifice unit_monk", [3, 7]]],
    [["mage", "+attack enemy_fighter 4 4"], ["fighter", "enemy_fighter", [3, 9]], ["scout", "enemy_fighter", [4, 8]], ["unit_monk", "enemy_scout", [2, 8]]],
    [["mage", [4, 4], [4, 7]], ["fighter", "enemy_guard", [3, 5]], ["scout", "enemy_guard", [4, 4]], ["unit_monk", "+recover"]],
    [["mage", "+attack enemy_scout 5 9"], ["fighter", "enemy_scout", [3, 7]], ["scout", "+blink 3 6 4 6", [1, 6]], ["unit_monk", "+walk", [2, 5]]],
    [["mage", [3, 4], [3, 8]], ["fighter", "enemy_monk", [3, 4]], ["scout", "enemy_monk", [2, 3]], ["unit_monk", "enemy_monk"]],
    [["mage", "enemy_monk", [3, 5]], ["scout", "revive fighter", [4, 4]], ["unit_monk", "enemy_monk"]],
  ] },
  { origin: "unit_scout", hybrid: "chronomancer", formation: [[2, 8], [3, 8], [6, 9], [3, 9]], seed: 22, turns: [
    [["scout", "+hide", [5, 7]], ["guard", "+protect", [4, 6]], ["mage", [4, 3], [4, 7]]],
    [["scout", "haste mage"], ["mage", "+attack enemy_fighter 1 6"], ["guard", "+challenge", [5, 4]], ["fighter", "+spin 4 5", [2, 5]]],
    [["scout", "enemy_fighter", [6, 5]], ["mage", "+cross 4 5 1 9"], ["guard", "revive fighter", [4, 6]]],
    [["scout", "+hide"], ["guard", "+bash enemy_guard"], ["fighter", "cut enemy_monk"], ["mage", "+walk", [2, 8]]],
    [["scout", "enemy_guard", [5, 6]], ["mage", [5, 4], [4, 7]], ["guard", "+challenge"], ["fighter", "+spin 5 4"]],
    [["scout", "+hide", [3, 5]], ["fighter", "cut enemy_guard", [5, 5]], ["mage", "enemy_monk", [4, 4]], ["guard", "enemy_monk", [5, 4]]],
    [["scout", "enemy_monk", [6, 6]], ["mage", "enemy_monk", [6, 3]]],
  ] },
  { origin: "unit_acolyte", hybrid: "chronomancer", formation: [[6, 8], [7, 8], [4, 8], [3, 8]], seed: 22, turns: [
    [],
    [["mage", "storm 4 2", [4, 6]], ["fighter", "+spin 6 3", [6, 4]], ["scout", "+blink 5 3 4 3", [5, 5]], ["unit_acolyte", "time_slip mage"]],
    [["fighter", "revive mage", [5, 6]], ["scout", "enemy_guard", [5, 1]], ["unit_acolyte", "enemy_fighter", [4, 7]]],
    [["mage", [5, 6], [5, 9]]],
    [["mage", "+walk", [6, 7]], ["unit_acolyte", "enemy_monk", [4, 5]]],
    [["mage", "+cross 5 4 7 9"], ["unit_acolyte", "enemy_fighter", [6, 4]]],
    [["mage", "enemy_monk", [6, 9]]],
    [["mage", [4, 5], [7, 6]]],
    [["mage", "+attack enemy_monk 7 3"]],
    [["mage", "+cross 5 2 7 0"]],
    [["mage", "+attack enemy_monk 7 3"]],
    [["mage", "+cross 5 2 7 0"]],
    [["mage", "+attack enemy_monk 7 3"]],
    [["mage", "+cross 5 3 7 0"]],
    [["mage", "+attack enemy_monk 7 3"]],
    [["mage", [5, 3]]],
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
    case "smite": return previewArea(state, id, verb, { column: Number(target), row: Number(x) })!.result;
    case "storm": return previewArea(state, id, "archmage_firestorm", { column: Number(target), row: Number(x) })!.result;
    case "sacrifice":
    case "time_slip":
    case "lifelink":
    case "haste": return useSkill(state, verb, target);
    case "fortify": return raiseShield(useSkill(state, "fortify", id), "up", id, true);
    case "revive": return useItem(state, "smelling_salts", target);
    case "cut": return useSkill(state, "sunder", target);
    default: return attackUnit(state, verb);
  }
}

test.each(routes)("level 20 $origin $hybrid against the default five", ({ seed, origin, hybrid, formation, turns }) => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  if (origin !== "unit_scout") team[1] = origin;
  const initial = fieldLineup(base, 4, team, 20, {
    [origin]: ["resistance", hybrid === "warden" ? "hp" : "speed"],
    ...(origin === "unit_monk" && { unit_fighter: ["attack", "resistance"] }),
  }, team.map(v => v === origin ? v + ":" + hybrid
    : v === "unit_fighter" && origin === "unit_monk" ? v + ":templar" : v));
  let gainedHit = false;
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
      const event = next.log.at(-1);
      const actor = state.units.find(u => u.id === play[0])!;
      if (event?.type === "attack" && actor.haste && event.secondDamage &&
          actor.haste.base <= state.units.find(u => u.id === event.targetId)!.exactSpeed) gainedHit = true;
      if (play[1] === "sacrifice unit_monk") {
        // The default five have no Silence. Friendly Smite supplied it on turn one.
        expect(state.units.find(u => u.id === "mage")!.silencePhases).toBeTruthy();
        expect(next.units.find(u => u.id === "mage")!.silencePhases).toBeUndefined();
      }
      if (play[1] === "time_slip mage") {
        expect(state.units.find(u => u.id === "mage")!.channel!.remaining).toBeGreaterThan(0);
        expect(event).toMatchObject({ type: "cast", skill: "Firestorm", released: true });
      }
      state = waitUnit(next);
    }
  }
  expect(state).toMatchObject({ outcome: "victory", turn: turns.length });
  if (origin === "unit_scout") expect(gainedHit).toBe(true);
  if (origin === "unit_acolyte" && hybrid === "warden") {
    const saved = state.log.some(e => (e.type === "attack" ? [e] : e.type === "cast" ? e.hits : [])
      .some(h => h.shared && h.targetHpAfter > 0 && h.targetHpAfter <= h.shared.damage + (h.shared.second ?? 0)));
    expect(saved).toBe(true);
  }
});
