import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit } from "../src/engine/core/movement";
import { useSkill } from "../src/engine/core/skills";

test("The Rearguard can be won after the Archer falls", () => {
  let state = prepareBattle("the-rearguard")!.initialState!;
  expect(state.rules.defeat_rule).toBe("downed");
  function endTurn() {
    state = endPhase(state);
    for (let i = 0; i < 2 * state.units.length; i++) {
      const next = nextEnemyAction(state);
      if (next === state) break;
      state = next;
    }
    state = endPhase(state);
  }
  function strike(id: string, target: string, tile?: [number, number]) {
    state = selectUnit(state, id);
    if (tile) state = moveUnit(state, ...tile);
    expect(state.selectedUnitId).toBe(id);
    const next = attackUnit(state, target);
    expect(next).not.toBe(state);
    state = waitUnit(next);
  }
  endTurn();
  state = waitUnit(useSkill(selectUnit(state, "archer"), "aimed_shot", "grunt_4"));
  endTurn();
  strike("archer", "grunt_4");
  endTurn();
  strike("archer", "grunt_1");
  strike("hero", "grunt_3");
  strike("knight", "grunt_3", [2, 8]);
  endTurn();
  expect(state.units.find(u => u.id === "archer")).toMatchObject({ downed: true, downCount: 2 });
  strike("hero", "grunt_1");
  strike("knight", "grunt_1", [4, 8]);
  endTurn();
  strike("hero", "grunt_2");
  strike("knight", "grunt_2", [2, 8]);
  endTurn();
  strike("hero", "grunt_5");
  strike("knight", "grunt_5");
  endTurn();
  // Hold the line until both defenders can reach the shooter.
  endTurn();
  strike("hero", "shooter_1", [3, 7]);
  strike("knight", "shooter_1", [2, 6]);
  endTurn();
  strike("hero", "shooter_1", [3, 3]);
  expect(state).toMatchObject({ turn: 10, outcome: "victory" });
});
