import { createHash } from "node:crypto";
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
import { enemyFor, defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const party = defaultTicks(base);

type Square = [number, number];
// Act in order. A square target is Sweep or Flame Cross. The optional last square is the move before acting.
type Action = [unit: string, target: string | Square, move?: Square];
type Route = { idle?: number; enemies?: string[]; monk?: boolean; level: number; formation: Square[]; turns: Action[][] };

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
  { level: 10, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["mage", [4, 3], [4, 7]], ["guard", "hold"]],
    [["mage", "enemy_monk", [5, 6]], ["scout", "enemy_mage", [3, 5]]],
    [["mage", [5, 6], [6, 4]], ["guard", "revive scout", [3, 6]], ["scout", "enemy_guard", [4, 7]], ["fighter", "cut enemy_scout", [6, 7]]],
    [["fighter", "revive mage", [7, 4]], ["scout", "enemy_fighter", [4, 4]], ["guard", "enemy_fighter", [5, 5]], ["mage", "enemy_monk"]],
    [["fighter", "cut enemy_monk", [6, 6]], ["scout", "enemy_monk", [7, 5]]],
  ] },
  { level: 20, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [],
    [["mage", [3, 3], [4, 6]], ["guard", "fortify"], ["scout", "enemy_fighter", [3, 4]]],
    [["mage", "enemy_scout", [5, 6]], ["fighter", "cut enemy_scout", [4, 8]], ["guard", "enemy_scout", [3, 7]], ["scout", "enemy_mage", [4, 4]]],
    [["fighter", "revive mage", [5, 7]], ["guard", "enemy_scout", [4, 7]], ["mage", [3, 5], [6, 4]]],
    [["guard", "revive scout", [4, 5]], ["mage", "enemy_monk", [5, 6]], ["fighter", "cut enemy_monk", [6, 4]], ["scout", "enemy_monk"]],
  ] },
  { level: 30, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [],
    [["mage", [3, 3], [4, 6]], ["guard", "fortify"], ["scout", "enemy_fighter", [3, 4]]],
    [["scout", "enemy_monk", [5, 2]], ["fighter", "cut enemy_scout", [5, 7]], ["mage", "enemy_scout", [3, 7]], ["guard", "enemy_scout", [4, 8]]],
    [["guard", "revive mage", [3, 8]], ["mage", [4, 4], [2, 5]], ["scout", "enemy_fighter", [4, 6]], ["fighter", "enemy_mage", [4, 4]]],
    [["mage", "enemy_monk", [1, 4]], ["guard", "enemy_monk", [3, 5]], ["fighter", "cut enemy_monk"], ["scout", "enemy_monk", [3, 3]]],
  ] },
  { level: 40, formation: [[7, 9], [3, 9], [3, 8], [4, 9]], turns: [
    [["scout", "hide"], ["guard", "fortify"]],
    [["guard", "hold"], ["mage", [4, 3], [4, 7]]],
    [["mage", "enemy_monk", [5, 6]], ["scout", "enemy_mage", [3, 5]]],
    [["guard", "revive scout", [3, 6]], ["mage", [5, 6], [7, 5]], ["scout", "enemy_scout", [5, 6]]],
    [["scout", "revive mage", [8, 5]], ["fighter", "cut enemy_fighter", [6, 6]], ["mage", "enemy_fighter", [6, 4]], ["guard", "enemy_monk", [4, 5]]],
    [["scout", "enemy_monk", [7, 4]], ["fighter", "enemy_monk", [7, 6]], ["mage", "enemy_monk", [8, 5]]],
  ] },
  { monk: true, level: 10, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["unit_monk", "slam enemy_scout", [5, 8]], ["scout", "enemy_mage", [6, 6]], ["fighter", "cut enemy_scout", [6, 7]]],
    [["guard", "enemy_fighter", [4, 7]], ["unit_monk", "revive fighter", [7, 7]], ["scout", "enemy_monk", [8, 6]], ["fighter", "enemy_fighter"]],
    [["guard", "enemy_fighter", [5, 6]], ["unit_monk", "revive scout", [8, 5]], ["fighter", "cut enemy_fighter", [4, 7]], ["scout", "enemy_fighter", [5, 8]]],
    [["scout", "enemy_monk", [6, 5]], ["unit_monk", "enemy_monk"], ["guard", "enemy_monk", [7, 6]], ["fighter", "enemy_guard", [5, 8]]],
    [["guard", "enemy_monk"], ["unit_monk", "enemy_monk", [7, 4]], ["scout", "enemy_monk", [8, 5]]],
    [["guard", "enemy_guard", [6, 5]], ["scout", "enemy_guard", [5, 4]], ["unit_monk", "enemy_guard"]],
    [["guard", "enemy_guard"], ["unit_monk", "enemy_guard"]],
    [["guard", "enemy_guard", [5, 4]], ["unit_monk", "enemy_guard"]],
  ] },
  { monk: true, level: 20, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["unit_monk", "slam enemy_scout", [7, 8]], ["scout", "enemy_mage", [6, 6]], ["guard", "enemy_scout", [5, 8]], ["fighter", "cut enemy_fighter", [5, 6]]],
    [["guard", "revive fighter", [4, 6]], ["unit_monk", "enemy_scout", [8, 7]], ["fighter", "enemy_scout", [7, 8]], ["scout", "enemy_fighter", [7, 5]]],
    [["scout", "enemy_monk", [7, 3]], ["fighter", "cut enemy_guard"], ["unit_monk", "slam enemy_guard"], ["guard", "enemy_guard", [6, 7]]],
    [["guard", "enemy_monk", [5, 6]], ["fighter", "revive scout", [7, 4]], ["scout", "enemy_monk", [5, 4]]],
    [["scout", "enemy_monk"], ["fighter", "cut enemy_monk"], ["guard", "enemy_monk", [6, 5]]],
  ] },
  { monk: true, level: 30, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["unit_monk", "slam enemy_scout", [7, 8]], ["scout", "enemy_mage", [6, 6]], ["guard", "enemy_scout", [5, 8]], ["fighter", "cut enemy_fighter", [5, 6]]],
    [["unit_monk", "enemy_scout", [8, 7]], ["guard", "revive fighter", [4, 6]], ["scout", "enemy_scout", [9, 8]], ["fighter", "enemy_fighter", [6, 6]]],
    [["guard", "enemy_monk", [5, 7]], ["scout", "enemy_monk", [6, 8]], ["unit_monk", "slam enemy_monk", [7, 7]], ["fighter", "enemy_monk"]],
    [["guard", "revive fighter", [6, 5]], ["fighter", "cut enemy_guard", [5, 8]], ["unit_monk", "enemy_monk"], ["scout", "enemy_guard", [4, 9]]],
    [["unit_monk", "slam enemy_monk", [6, 9]], ["scout", "enemy_monk"], ["fighter", "enemy_monk"]],
  ] },
  { monk: true, level: 40, formation: [[6, 9], [3, 9], [5, 9], [7, 9]], turns: [
    [["guard", "fortify"], ["scout", "hide"]],
    [],
    [["unit_monk", "slam enemy_scout", [7, 8]], ["fighter", "cut enemy_fighter", [5, 6]], ["scout", "enemy_fighter", [4, 5]], ["guard", "enemy_scout", [6, 9]]],
    [["guard", "revive fighter", [5, 7]], ["fighter", "enemy_scout", [8, 7]], ["scout", "enemy_mage", [6, 4]], ["unit_monk", "enemy_scout"]],
    [["fighter", "revive scout", [7, 4]], ["scout", "enemy_monk", [5, 5]], ["unit_monk", "enemy_monk", [6, 6]], ["guard", "enemy_monk"]],
    [["fighter", "cut enemy_guard", [6, 4]], ["guard", "enemy_monk", [4, 6]], ["scout", "enemy_guard", [4, 4]], ["unit_monk", "enemy_monk", [5, 5]]],
    [["guard", "enemy_monk", [6, 6]], ["fighter", "enemy_monk", [7, 5]], ["unit_monk", "enemy_monk"], ["scout", "enemy_monk", [6, 4]]],
  ] },
  { idle: 11, enemies: ["unit_fighter", "unit_guard", "unit_acolyte"],
    level: 10, formation: [[2, 8], [6, 8], [3, 8], [4, 8]], turns: [
    [["mage", [4, 1], [4, 5]]],
    [["scout", "enemy_fighter", [2, 4]], ["fighter", "cut enemy_fighter", [3, 5]], ["mage", "enemy_fighter", [5, 4]]],
    [["guard", "fortify"], ["mage", [3, 3], [6, 3]], ["scout", "enemy_unit_acolyte", [3, 2]], ["fighter", "enemy_unit_acolyte", [4, 3]]],
    [["fighter", "cut enemy_guard", [1, 2]], ["guard", "hold"], ["scout", "enemy_guard", [2, 1]], ["mage", "enemy_guard", [4, 2]]],
  ] },
  { idle: 5, enemies: ["unit_guard_hp", "unit_scout_attack", "unit_class_mage", "unit_monk_defense"],
    level: 10, formation: [[6, 9], [5, 8], [4, 8], [2, 8]], turns: [
    [],
    [["scout", "enemy_mage", [5, 4]], ["mage", [4, 3], [4, 7]]],
    [["guard", "enemy_unit_scout_attack", [5, 6]], ["mage", "enemy_unit_guard_hp", [3, 5]], ["fighter", "cut enemy_unit_scout_attack", [4, 7]], ["scout", "enemy_unit_scout_attack", [4, 5]]],
    [["fighter", "enemy_unit_monk_defense", [2, 6]], ["mage", [2, 4], [3, 7]], ["guard", "enemy_unit_monk_defense", [3, 5]], ["scout", "enemy_unit_monk_defense", [1, 5]]],
    [["mage", "enemy_unit_monk_defense", [3, 4]], ["scout", "enemy_unit_monk_defense", [4, 5]], ["fighter", "cut enemy_unit_guard_hp", [2, 4]], ["guard", "enemy_unit_guard_hp", [1, 5]]],
  ] },
  { idle: 4, enemies: ["unit_fighter", "unit_guard", "unit_scout", "unit_class_mage", "unit_acolyte"],
    level: 10, formation: [[7, 9], [6, 9], [6, 8], [4, 9]], turns: [
    [],
    [["scout", "enemy_unit_acolyte", [6, 4]], ["guard", "fortify"], ["mage", [5, 5], [5, 9]]],
    [["fighter", "cut enemy_mage", [7, 5]], ["mage", "enemy_scout", [6, 8]], ["scout", "enemy_mage", [7, 3]], ["guard", "enemy_scout", [5, 9]]],
    [["scout", "enemy_fighter", [6, 6]], ["guard", "revive mage", [5, 8]], ["mage", [7, 7], [5, 9]], ["fighter", "enemy_fighter", [6, 8]]],
    [["fighter", "revive scout", [7, 6]], ["guard", "enemy_unit_acolyte", [5, 7]], ["scout", "enemy_unit_acolyte", [4, 6]], ["mage", "enemy_unit_acolyte", [4, 7]]],
    [["fighter", "cut enemy_guard", [5, 5]], ["scout", "enemy_guard", [4, 4]], ["guard", "enemy_guard", [4, 6]], ["mage", [3, 5], [2, 7]]],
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
  } else if (target === "fortify" || target === "hold") {
    const ready = target === "fortify" ? useSkill(state, "fortify", id) : state;
    if (target === "fortify") expect(ready).not.toBe(state);
    next = raiseShield(ready, "up", id, true);
    expect(next).not.toBe(ready);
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

const promoted = ["unit_fighter", "unit_monk", "unit_guard", "unit_scout", "unit_class_mage"];

test.each(routes)("winning route $level (Monk instead of Mage: $monk) $enemies", ({ level, formation, turns, monk, enemies }) => {
  const team = monk ? [...party.slice(0, 3), "unit_monk"] : party;
  const enemy = enemyFor(base, level);
  if (enemies) enemy.chosen = enemies;
  const initial = fieldLineup(base, 4, team, level, {}, promoted, {}, enemy);
  for (const unit of initial.units.filter(u => u.rosterRef === "unit_fighter")) {
    expect(unit.weapon?.id).toBe(level >= 10 ? "axe" : "sword");
  }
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

test.each([[1,5],[5,5],[10,4],[20,5],[30,4],[40,4]])("idle loss at level %i", (level, turn) => {
  let state = fieldLineup(base, 4, party, level, {}, promoted, {}, enemyFor(base, level));
  for (let i = 0; i < 20 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn });
  // Freeze both unpromoted logs against main before the caster promotions.
  if (level === 1 || level === 5) {
    const hash = createHash("sha256").update(JSON.stringify(state.log)).digest("hex");
    expect(hash).toBe(level === 1
      ? "d4b8f7814cc4bc19a34e4d324894e75cf3738fc16d78045c64ab6bcdb4c16b3b"
      : "977b3058b5a631a3abc0d771ff205f7da56a5547aa7efefe90655b31fdc5d29a");
  }
});

test.each(routes.filter(r => r.enemies))("idle against $enemies", ({ enemies, idle }) => {
  const enemy = { ...enemyFor(base, 10), chosen: enemies! };
  let state = fieldLineup(base, 4, party, 10, {}, promoted, {}, enemy);
  for (let i = 0; i < 30 && !state.outcome; i++) state = nextTurn(state);
  expect(state).toMatchObject({ outcome: "defeat", turn: idle });
});
