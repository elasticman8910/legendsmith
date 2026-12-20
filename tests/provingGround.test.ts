import { expect, test } from "vitest";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { useSkill } from "../src/engine/core/skills";
import { moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";

test("The Proving Ground can be won on turn 15 with a Stealth opener", () => {
  const initial = prepareBattle("the-proving-ground")!.initialState!;
  let formation = openFormation(initial);
  for (const [column, to, row] of [[3,5,8], [4,4,8], [6,2,9]]) {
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

  state = useSkill(selectUnit(state, "scout"), "stealth", "scout");
  expect(state.log.at(-1)).toMatchObject({ type: "stealth", unitId: "scout" });
  state = waitUnit(state);
  nextTurn();
  act("scout", "mage", [5,4]);
  act("mage", [2,3], [2,7]);
  nextTurn();
  act("mage", "scout", [1,6]);
  act("fighter", "scout", [2,7]);
  act("guard", "scout", [3,6]);
  act("scout", "mage");
  nextTurn();
  act("mage", [2,5], [1,8]);
  act("guard", "fighter", [1,6]);
  act("fighter", "fighter", [0,5]);
  nextTurn();
  act("guard", "fighter");
  act("mage", "guard", [2,6]);
  act("fighter", "guard");
  nextTurn();
  act("guard", "guard", [2,4]);
  act("fighter", "monk");
  nextTurn();
  act("guard", "monk", [1,4]);
  act("fighter", "monk", [0,3]);
  for (let turn = 8; turn <= 14; turn++) {
    nextTurn();
    act("guard", "monk");
  }
  nextTurn();
  act("guard", "monk", [0,5]);
  expect(state).toMatchObject({ turn: 15, outcome: "victory" });
});
