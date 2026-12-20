import { expect, test } from "vitest";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { useSkill } from "../src/engine/core/skills";
import { moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";

test("The Proving Ground can be won on turn 9 with Sweep and Stealth", () => {
  const initial = prepareBattle("the-proving-ground")!.initialState!;
  let formation = openFormation(initial);
  for (const [column, to, row] of [[3,3,8], [4,2,8], [5,3,9], [6,4,9]]) {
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
      : castArea(state, id, id === "fighter" ? "sweep" : "flame_cross", { column: target[0], row: target[1] });
    expect(after).not.toBe(state);
    state = waitUnit(after);
  }

  nextTurn();
  act("mage", [4, 5]);
  state = useSkill(selectUnit(state, "scout"), "stealth", "scout");
  expect(state.log.at(-1)).toMatchObject({ type: "stealth", unitId: "scout" });
  state = waitUnit(state);
  act("fighter", [4, 6], [5, 6]);
  nextTurn();
  act("mage", "scout", [3, 8]);
  act("fighter", "scout", [4, 7]);
  act("guard", "fighter", [1, 8]);
  act("scout", "fighter", [0, 7]);
  nextTurn();
  act("mage", [2, 2], [2, 6]);
  act("guard", "fighter", [3, 8]);
  act("fighter", [4, 7], [4, 6]);
  act("scout", "monk", [1, 3]);
  nextTurn();
  act("fighter", "mage", [5, 3]);
  act("guard", "guard", [3, 5]);
  act("scout", "mage", [3, 3]);
  nextTurn();
  act("scout", "monk", [4, 4]);
  act("fighter", [3, 3], [3, 4]);
  act("guard", "monk", [3, 3]);
  nextTurn();
  act("fighter", "monk", [5, 6]);
  act("guard", "monk", [4, 5]);
  act("scout", "monk", [6, 5]);
  nextTurn();
  act("scout", "guard", [4, 3]);
  act("guard", "guard");
  act("fighter", "guard", [5, 4]);
  nextTurn();
  act("scout", "guard");
  act("guard", "guard");
  expect(state).toMatchObject({ turn: 9, outcome: "victory" });
});
