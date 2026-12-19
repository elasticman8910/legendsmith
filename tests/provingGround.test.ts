import { expect, test } from "vitest";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";

test("The Proving Ground can be won on turn 13 from a left-side formation", () => {
  const initial = prepareBattle("the-proving-ground")!.initialState!;
  let formation = openFormation(initial);
  for (const [column, to, row] of [[3,2,8], [4,3,8], [5,2,9], [6,4,9]]) {
    formation = formationTap(formationTap(formation, { column, row: 9 }), { column: to, row });
  }
  let state = startBattle(initial, formation)!;
  expect(state).toMatchObject({ phase: "ally", rules: { second_hit: true, defeat_rule: "fainted" } });

  function nextTurn() {
    state = endPhase(state);
    for (let i = 0; i <= state.units.length * 2; i++) {
      const next = nextEnemyAction(state);
      if (next === state) {
        state = endPhase(state);
        expect(state.outcome).toBeNull();
        return;
      }
      state = next;
    }
    throw Error("Enemy phase did not finish");
  }

  function act(id: string, target: string | [number, number], tile?: [number, number]) {
    state = selectUnit(state, id);
    expect(state.selectedUnitId).toBe(id);
    if (tile) {
      const moved = moveUnit(state, ...tile);
      expect(moved).not.toBe(state);
      state = moved;
    }
    const after = typeof target === "string"
      ? attackUnit(state, "enemy_" + target)
      : castArea(state, id, "flame_cross", { column: target[0], row: target[1] });
    expect(after).not.toBe(state);
    state = waitUnit(after);
  }

  nextTurn();
  act("mage", [5,5], [4,7]);
  act("guard", "scout", [4,6]);
  act("fighter", "scout", [3,5]);
  nextTurn();
  act("guard", "scout", [5,5]);
  act("fighter", "mage", [3,3]);
  act("mage", "guard", [2,6]);
  act("scout", "fighter", [3,5]);
  nextTurn();
  act("guard", "monk", [4,4]);
  act("mage", [2,4], [4,6]);
  act("scout", "mage", [1,4]);
  nextTurn();
  act("mage", "guard", [2,7]);
  act("guard", "monk", [3,4]);
  nextTurn();
  act("mage", [2,7], [1,9]);
  act("guard", "fighter", [3,6]);
  nextTurn();
  act("guard", "monk", [1,7]);
  act("mage", "monk", [0,9]);
  nextTurn();
  act("guard", "monk", [1,8]);
  for (let turn = 9; turn <= 12; turn++) {
    nextTurn();
    act("guard", "monk");
  }
  nextTurn();
  act("guard", "monk", [0,7]);
  expect(state).toMatchObject({ turn: 13, outcome: "victory" });
});
