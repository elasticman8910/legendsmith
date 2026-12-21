import { expect, test } from "vitest";
import { castArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { formationTap, openFormation, startBattle } from "../src/engine/core/formation";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { moveUnit } from "../src/engine/core/movement";
import { prepareBattle } from "../src/translate/prepareBattle";

test("The Proving Ground can be won on turn 7 with Sweep, Stealth and two revives", () => {
  const initial = prepareBattle("the-proving-ground")!.initialState!;
  let formation = openFormation(initial);
  for (const [column, to, row] of [[3,3,8], [4,2,8], [5,3,9], [6,4,9]]) {
    formation = formationTap(formationTap(formation, { column, row: 9 }), { column: to, row });
  }
  let state = startBattle(initial, formation)!;
  expect(state).toMatchObject({ phase: "ally", rules: { second_hit: true, defeat_rule: "downed" } });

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

  function reviveFighter(column: number, row: number) {
    const moved = moveUnit(selectUnit(state, "guard"), column, row);
    expect(moved.units.find(u => u.id === "fighter")!.downed).toBe(true);
    state = useItem(moved, "smelling_salts", "fighter");
    expect(state.units.find(u => u.id === "fighter")!.hp).toBe(30);
  }

  state = raiseShield(selectUnit(state, "guard"), "up");
  state = useSkill(selectUnit(state, "scout"), "stealth", "scout");
  expect(state.log.at(-1)).toMatchObject({ type: "stealth", unitId: "scout" });
  state = waitUnit(state);
  nextTurn();
  act("mage", [4, 3], [4, 6]);
  state = raiseShield(selectUnit(state, "guard"), "up");
  act("fighter", [3, 5], [3, 4]);
  nextTurn();
  act("mage", "mage", [6, 5]);
  act("fighter", [4, 4]);
  act("guard", "scout", [3, 6]);
  act("scout", "mage", [4, 6]);
  nextTurn();
  act("mage", [5, 5], [6, 4]);
  act("scout", "fighter", [5, 7]);
  reviveFighter(3, 5);
  act("fighter", [5, 4], [4, 4]);
  nextTurn();
  act("guard", "monk", [3, 3]);
  act("mage", "guard");
  act("fighter", [5, 5], [4, 5]);
  act("scout", "monk", [5, 3]);
  nextTurn();
  reviveFighter(3, 5);
  act("mage", "monk");
  act("scout", "monk", [4, 3]);
  act("fighter", "monk");
  nextTurn();
  act("fighter", "monk", [5, 4]);
  act("mage", "monk", [5, 3]);
  act("guard", "monk", [4, 5]);
  expect(state).toMatchObject({ turn: 7, outcome: "victory", bag: [] });
});
