import { expect, test } from "vitest";
import { moveAfterAction } from "../components/gridTap";
import { selectUnit, waitUnit } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

function opening() {
  const state = selectUnit(prepareBattle("the-proving-ground")!.initialState!, "guard");
  Object.assign(state.units.find(u => u.id === "guard")!, { column: 4, row: 4, hp: 10 });
  Object.assign(state.units.find(u => u.id === "enemy_fighter")!, { column: 4, row: 3 });
  state.bag = [{ id: "bandage", count: 1 }];
  return state;
}

test.each(["item", "skill", "attack"])("a %s opens the actor's move once, without spending it", action => {
  const state = opening();
  const next = action === "item" ? useItem(state, "bandage", "guard")
    : action === "skill" ? useSkill(state, "guard_bash", "enemy_fighter")
    : attackUnit(state, "enemy_fighter");
  const move = moveAfterAction(state, next)!;
  expect(move.actor.id).toBe("guard");
  expect(move.state.selectedUnitId).toBe("guard");
  expect(reachableTiles(move.state, "guard")).toContainEqual({ column: 5, row: 4 });
  expect(moveAfterAction(next, waitUnit(next))).toBeNull();
  expect(moveAfterAction(next, moveUnit(next, 5, 4))).toBeNull();
});

test("no move prompt without a legal destination", () => {
  const state = opening();
  state.units.find(u => u.id === "guard")!.chill = 2;
  expect(moveAfterAction(state, useItem(state, "bandage", "guard"))).toBeNull();
});

test("opening movement leaves a countdown start undoable", () => {
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const team = defaultTicks(base);
  const state = selectUnit(fieldLineup(base, 4, team, 10, {}, team), "mage");
  const next = beginChannel(state, "mage", "archmage_firestorm", { kind: "area", centre: { column: 5, row: 7 } });
  const move = moveAfterAction(state, next)!;
  expect(move.actor.channel).toBeDefined();
  const undone = undoMove(move.state);
  expect(undone.units.find(u => u.id === "mage")).toMatchObject({ hasAttacked: false, hasMoved: false });
  expect(undone.units.find(u => u.id === "mage")!.channel).toBeUndefined();
});
