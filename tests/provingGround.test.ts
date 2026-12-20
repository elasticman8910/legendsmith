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

test("The Proving Ground can be won on turn 6 with Sweep, Stealth and two revives", () => {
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

  function reviveMage(column: number, row: number) {
    const moved = moveUnit(selectUnit(state, "guard"), column, row);
    expect(moved.units.find(u => u.id === "mage")!.downed).toBe(true);
    state = useItem(moved, "smelling_salts", "mage");
    expect(state.units.find(u => u.id === "mage")!.hp).toBe(25);
  }

  state = raiseShield(selectUnit(state, "guard"), "up");
  state = useSkill(selectUnit(state, "scout"), "stealth", "scout");
  expect(state.log.at(-1)).toMatchObject({ type: "stealth", unitId: "scout" });
  state = waitUnit(state);
  nextTurn();
  state = raiseShield(selectUnit(state, "guard"), "up");
  act("fighter", [4, 5], [4, 6]);
  act("scout", "guard", [3, 4]);
  act("mage", [4, 3], [4, 7]);
  nextTurn();
  act("guard", "scout", [3, 6]);
  act("scout", "mage", [5, 6]);
  act("mage", "mage", [3, 5]);
  act("fighter", "scout", [4, 7]);
  nextTurn();
  reviveMage(2, 5);
  act("mage", [4, 4], [3, 2]);
  act("scout", "fighter", [4, 6]);
  act("fighter", [4, 4], [5, 4]);
  nextTurn();
  reviveMage(2, 2);
  act("scout", "monk", [4, 3]);
  act("mage", "scout", [2, 4]);
  act("fighter", "monk", [3, 2]);
  nextTurn();
  act("guard", "monk", [4, 1]);
  act("scout", "monk");
  act("mage", [5, 2], [3, 4]);
  act("fighter", "monk");
  expect(state).toMatchObject({ turn: 6, outcome: "victory", bag: [] });
});
