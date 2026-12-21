import { expect, test } from "vitest";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const party = defaultTicks(base);

type Square = [number, number];
// Act in order. A square target is Sweep or Flame Cross. The optional last square is the move before acting.
type Action = [unit: string, target: string | Square, move?: Square];
type Route = { monk?: boolean; level: number; formation: Square[]; turns: Action[][] };

const routes: Route[] = [
  { level: 1, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["guard", "raise"], ["scout", "enemy_mage", [6, 3]], ["mage", [5, 2], [5, 6]]],
    [["scout", "enemy_mage", [4, 4]], ["mage", "enemy_scout", [4, 5]], ["fighter", [5, 6], [4, 6]], ["guard", "enemy_scout", [5, 6]]],
    [["fighter", [5, 5], [6, 5]], ["mage", [5, 5], [4, 7]], ["scout", "enemy_fighter"], ["guard", "enemy_fighter", [6, 4]]],
    [["guard", "revive scout", [4, 3]], ["fighter", "enemy_guard", [7, 3]], ["mage", "enemy_monk"], ["scout", "enemy_guard", [5, 3]]],
    [["fighter", [6, 5], [7, 5]], ["guard", "revive mage", [4, 6]], ["mage", [6, 6], [4, 5]], ["scout", "enemy_guard", [6, 7]]],
    [["scout", "enemy_monk", [5, 6]], ["fighter", "enemy_monk", [6, 7]], ["guard", "enemy_monk", [5, 8]], ["mage", "enemy_monk", [4, 7]]],
  ] },
  { level: 5, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["guard", "raise"], ["scout", "enemy_mage", [6, 3]], ["mage", [5, 2], [5, 6]]],
    [["scout", "enemy_mage", [3, 5]], ["guard", "enemy_scout", [4, 5]], ["mage", "enemy_monk", [6, 4]], ["fighter", [5, 6], [4, 6]]],
    [["guard", "revive mage", [6, 5]], ["mage", [6, 4], [6, 7]], ["fighter", "enemy_scout", [6, 4]], ["scout", "enemy_monk", [5, 5]]],
    [["mage", "enemy_fighter", [8, 6]], ["scout", "enemy_fighter", [7, 6]], ["guard", "enemy_monk", [4, 5]], ["fighter", "enemy_guard", [8, 4]]],
    [["mage", [6, 4], [9, 5]], ["scout", "enemy_monk", [7, 3]], ["fighter", "enemy_monk", [6, 2]], ["guard", "enemy_guard", [6, 4]]],
  ] },
  { level: 10, formation: [[2, 8], [4, 9], [4, 8], [6, 9]], turns: [
    [],
    [["fighter", [2, 3], [2, 4]], ["mage", [5, 3], [5, 7]], ["scout", "enemy_mage", [4, 3]]],
    [["mage", "enemy_scout", [4, 5]], ["guard", "enemy_scout", [5, 7]], ["fighter", "cut enemy_scout", [5, 5]], ["scout", "enemy_mage", [5, 4]]],
    [["mage", [3, 4], [4, 7]], ["fighter", "revive scout"], ["guard", "enemy_fighter", [4, 5]], ["scout", "enemy_fighter"]],
    [["fighter", "enemy_fighter", [5, 6]], ["guard", "revive mage", [4, 8]], ["scout", "enemy_monk", [3, 6]], ["mage", "enemy_monk", [4, 5]]],
    [["mage", [2, 5], [3, 4]], ["guard", "enemy_monk", [4, 5]], ["scout", "enemy_monk"], ["fighter", [2, 5], [2, 6]]],
    [["scout", "enemy_guard", [1, 4]], ["guard", "enemy_guard", [2, 5]]],
  ] },
  { level: 20, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["mage", [5, 2], [5, 6]], ["scout", "enemy_mage", [6, 3]]],
    [["mage", "enemy_mage", [3, 5]], ["guard", "enemy_scout", [5, 6]], ["fighter", [5, 6], [4, 6]], ["scout", "enemy_fighter"]],
    [["guard", "revive scout", [6, 4]], ["mage", [4, 5], [2, 5]], ["fighter", [4, 5], [3, 5]], ["scout", "enemy_monk", [5, 4]]],
    [["mage", "enemy_guard", [3, 3]], ["guard", "enemy_monk", [5, 6]], ["fighter", "cut enemy_guard", [4, 3]], ["scout", "enemy_guard"]],
    [["guard", "revive scout", [4, 4]], ["mage", [3, 5], [3, 2]], ["fighter", "enemy_monk", [3, 5]], ["scout", "enemy_monk", [2, 4]]],
  ] },
  { level: 30, formation: [[2, 8], [4, 8], [6, 8], [5, 9]], turns: [
    [["guard", "raise"], ["scout", "hide"]],
    [["mage", [5, 2], [5, 6]], ["scout", "enemy_mage", [6, 3]]],
    [["mage", "enemy_scout", [6, 6]], ["guard", "enemy_scout", [5, 6]], ["fighter", "cut enemy_mage", [3, 5]], ["scout", "enemy_fighter"]],
    [["guard", "revive scout", [6, 4]], ["fighter", [5, 5], [5, 4]], ["mage", [7, 5]], ["scout", "enemy_monk", [4, 4]]],
    [["guard", "enemy_scout", [4, 5]], ["scout", "revive mage", [7, 6]], ["mage", "enemy_guard", [5, 7]], ["fighter", "cut enemy_guard", [6, 6]]],
    [["mage", [3, 4], [6, 5]], ["fighter", "enemy_monk", [5, 4]], ["guard", "enemy_monk", [3, 4]], ["scout", "enemy_monk", [4, 5]]],
  ] },
  { level: 40, formation: [[7, 8], [5, 9], [2, 9], [3, 9]], turns: [
    [],
    [["scout", "enemy_fighter", [2, 5]], ["mage", [3, 4], [3, 8]], ["guard", "raise"]],
    [["guard", "enemy_scout", [4, 7]], ["fighter", [4, 7], [4, 8]], ["mage", "enemy_scout", [1, 7]], ["scout", "enemy_fighter", [3, 4]]],
    [["fighter", "revive scout", [3, 5]], ["mage", [1, 6], [2, 7]], ["guard", "enemy_monk", [2, 6]], ["scout", "enemy_mage", [2, 2]]],
    [["mage", "enemy_guard", [1, 8]], ["scout", "enemy_mage"], ["guard", "enemy_mage", [2, 4]], ["fighter", [1, 6], [2, 6]]],
    [["guard", "enemy_monk", [3, 5]], ["scout", "enemy_monk", [2, 4]], ["fighter", "revive mage", [1, 7]], ["mage", [2, 6], [0, 8]]],
    [["scout", "enemy_monk", [0, 6]], ["fighter", "cut enemy_monk", [2, 6]], ["mage", "enemy_monk", [1, 7]]],
  ] },
  { level: 10, monk: true, formation: [[3, 9], [6, 8], [2, 8], [4, 8]], turns: [
    [],
    [["fighter", [3, 4], [3, 5]], ["scout", "enemy_fighter", [2, 5]]],
    [["fighter", [3, 4], [3, 3]], ["guard", "raise"], ["scout", "enemy_fighter"]],
    [["scout", "revive fighter", [3, 4]], ["unit_monk", "slam enemy_scout", [3, 7]], ["fighter", "cut enemy_monk", [1, 5]], ["guard", "enemy_scout", [4, 8]]],
    [["fighter", "revive scout", [4, 4]], ["scout", "enemy_mage", [5, 3]], ["unit_monk", "enemy_monk", [4, 5]], ["guard", "enemy_monk", [3, 6]]],
    [["guard", "enemy_monk", [2, 4]], ["fighter", "cut enemy_mage"], ["scout", "enemy_mage", [5, 3]], ["unit_monk", "slam enemy_monk", [3, 3]]],
    [["guard", "enemy_monk"], ["fighter", [4, 4], [4, 5]], ["unit_monk", "enemy_monk"]],
    [["unit_monk", "slam enemy_monk"], ["guard", "enemy_monk"]],
    [["guard", "enemy_guard", [4, 4]], ["unit_monk", "enemy_guard"]],
    [["unit_monk", "enemy_guard", [4, 2]], ["guard", "enemy_guard", [3, 3]]],
    [["unit_monk", "enemy_guard"], ["guard", "enemy_guard", [4, 4]]],
    [["guard", "enemy_guard", [5, 3]], ["unit_monk", "enemy_guard"]],
    [["unit_monk", "enemy_guard", [3, 3]], ["guard", "enemy_guard"]],
  ] },
  { level: 20, monk: true, formation: [[3, 8], [3, 9], [7, 9], [2, 8]], turns: [
    [],
    [["scout", "hide"], ["fighter", [4, 4], [4, 5]], ["guard", "raise"]],
    [["fighter", "cut enemy_mage", [6, 4]], ["scout", "enemy_mage", [7, 5]], ["unit_monk", "slam enemy_scout", [2, 5]], ["guard", "enemy_scout", [3, 6]]],
    [["guard", "enemy_scout", [4, 5]], ["scout", "revive fighter", [5, 4]], ["unit_monk", "enemy_guard", [5, 5]], ["fighter", [7, 3], [7, 2]]],
    [["unit_monk", "revive scout", [4, 4]], ["guard", "enemy_fighter", [4, 3]], ["scout", "enemy_fighter"], ["fighter", "cut enemy_fighter", [6, 3]]],
    [["unit_monk", "slam enemy_monk", [5, 2]], ["scout", "enemy_monk", [6, 1]]],
    [["guard", "enemy_monk", [6, 3]], ["scout", "enemy_monk"], ["unit_monk", "enemy_monk"]],
    [["guard", "enemy_monk"], ["unit_monk", "slam enemy_monk"], ["scout", "enemy_monk", [7, 2]]],
    [["scout", "enemy_guard", [5, 1]], ["guard", "enemy_guard", [7, 1]], ["unit_monk", "enemy_guard", [6, 0]]],
    [["unit_monk", "enemy_guard"], ["guard", "enemy_guard"]],
    [["unit_monk", "enemy_guard"], ["guard", "enemy_guard"]],
    [["guard", "enemy_guard"], ["unit_monk", "enemy_guard"]],
    [["guard", "enemy_guard", [6, 2]], ["unit_monk", "enemy_guard", [7, 1]]],
    [["guard", "enemy_guard"]],
  ] },
  { level: 30, monk: true, formation: [[3, 8], [3, 9], [7, 9], [2, 8]], turns: [
    [],
    [["scout", "hide"], ["fighter", [4, 4], [4, 5]], ["guard", "raise"]],
    [["fighter", "cut enemy_scout", [3, 6]], ["unit_monk", "slam enemy_scout", [2, 5]], ["scout", "enemy_mage", [7, 5]]],
    [["unit_monk", "revive fighter", [2, 6]], ["guard", "enemy_fighter", [4, 7]], ["fighter", "enemy_fighter", [4, 5]], ["scout", "enemy_fighter", [5, 6]]],
    [["guard", "revive scout", [5, 7]], ["fighter", "cut enemy_mage", [5, 4]], ["unit_monk", "slam enemy_guard", [4, 5]], ["scout", "enemy_mage", [6, 5]]],
    [["unit_monk", "enemy_guard"], ["scout", "enemy_guard"], ["guard", "enemy_guard", [5, 6]]],
    [["unit_monk", "slam enemy_monk", [6, 4]], ["scout", "enemy_monk", [8, 4]], ["guard", "enemy_monk", [7, 5]]],
    [["unit_monk", "enemy_monk"], ["guard", "enemy_monk"], ["scout", "enemy_monk"]],
    [["guard", "enemy_monk"], ["unit_monk", "enemy_monk"]],
    [["guard", "enemy_monk"], ["unit_monk", "enemy_monk"]],
    [["guard", "enemy_guard", [7, 3]], ["unit_monk", "enemy_guard", [5, 3]]],
    [["guard", "enemy_guard"], ["unit_monk", "enemy_guard"]],
    [["unit_monk", "enemy_guard", [6, 2]], ["guard", "enemy_guard"]],
    [["unit_monk", "enemy_guard"], ["guard", "enemy_guard"]],
  ] },
  { level: 40, monk: true, formation: [[3, 8], [3, 9], [7, 9], [2, 8]], turns: [
    [],
    [["scout", "hide"], ["fighter", [4, 4], [4, 5]], ["guard", "raise"]],
    [["guard", "enemy_scout", [3, 6]], ["fighter", "cut enemy_scout"], ["unit_monk", "enemy_scout", [2, 5]], ["scout", "enemy_mage", [7, 5]]],
    [["unit_monk", "revive fighter", [4, 6]], ["scout", "enemy_mage", [8, 4]], ["fighter", "enemy_fighter", [3, 3]], ["guard", "enemy_fighter", [4, 4]]],
    [["fighter", "cut enemy_fighter", [4, 5]], ["guard", "enemy_fighter", [5, 4]], ["unit_monk", "slam enemy_monk", [4, 3]]],
    [["fighter", "revive scout", [7, 4]], ["unit_monk", "enemy_monk", [3, 3]], ["scout", "enemy_guard", [6, 5]], ["guard", "enemy_monk", [4, 2]]],
    [["unit_monk", "enemy_monk", [5, 2]], ["scout", "enemy_guard", [5, 4]], ["fighter", "cut enemy_monk", [6, 1]], ["guard", "enemy_monk", [5, 0]]],
    [["guard", "enemy_monk", [5, 3]], ["fighter", "enemy_monk", [4, 2]], ["scout", "enemy_monk", [3, 3]], ["unit_monk", "enemy_guard", [5, 4]]],
    [["fighter", "cut enemy_guard", [5, 1]], ["scout", "enemy_guard", [6, 2]], ["unit_monk", "enemy_guard", [4, 2]]],
  ] },
];

function nextTurn(state: BattleState) {
  state = endPhase(state);
  for (let i = 0; i <= state.units.length * 2; i++) {
    const next = nextEnemyAction(state);
    if (state.outcome) return state;
    if (next === state) return endPhase(state);
    state = next;
  }
  throw Error("Enemy phase did not finish");
}

function act(state: BattleState, [id, target, move]: Action) {
  state = selectUnit(state, id);
  expect(state.selectedUnitId).toBe(id);
  if (move) {
    const moved = moveUnit(state, ...move);
    expect(moved).not.toBe(state);
    state = moved;
  }
  let next: BattleState;
  if (typeof target !== "string") {
    next = castArea(state, id, id === "fighter" ? "sweep" : "flame_cross", { column: target[0], row: target[1] });
  } else if (target === "raise") {
    next = raiseShield(state, "up");
  } else if (target === "hide") {
    next = useSkill(state, "stealth", id);
    expect(next.log.at(-1)).toMatchObject({ type: "stealth", unitId: id });
  } else if (target.startsWith("cut ") || target.startsWith("slam ")) {
    const [skill, enemy] = target.split(" ");
    next = useSkill(state, skill === "cut" ? "sunder" : "body_slam", enemy);
  } else if (target.startsWith("revive ")) {
    const ally = target.slice(7);
    const fallen = state.units.find(u => u.id === ally)!;
    expect(fallen.downed).toBe(true);
    next = useItem(state, "smelling_salts", ally);
    expect(next.units.find(u => u.id === ally)!.hp).toBe(Math.round(fallen.maxHp / 2));
  } else {
    next = attackUnit(state, target);
  }
  expect(next).not.toBe(state);
  return waitUnit(next);
}

const promoted = ["unit_fighter", "unit_monk"];

test.each(routes)("winning route $level (Monk instead of Mage: $monk)", ({ level, formation, turns, monk }) => {
  const team = monk ? [...party.slice(0, 3), "unit_monk"] : party;
  const initial = fieldLineup(base, 4, team, level, {}, promoted);
  let placing = openFormation(initial);
  formation.forEach(([column, row], i) => {
    const unit = placing.board.units[i];
    if (unit.column !== column || unit.row !== row) {
      placing = formationTap(formationTap(placing, unit), { column, row });
    }
  });
  let state = startBattle(initial, placing)!;
  expect(state).toMatchObject({ phase: "ally", rules: { second_hit: true, defeat_rule: "downed" } });
  for (const [i, actions] of turns.entries()) {
    if (i) state = nextTurn(state);
    expect(state.outcome).toBeNull();
    for (const action of actions) state = act(state, action);
  }
  expect(state).toMatchObject({ turn: turns.length, outcome: "victory" });
  if (level === 1) expect(state.bag).toEqual([]);
});

test.each([[1,5],[5,5],[10,6],[20,5],[30,5],[40,5]])("idle loss at level %i", (level, turn) => {
  let state = fieldLineup(base, 4, party, level, {}, promoted);
  for (let i = 0; i < 20 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn });
});
