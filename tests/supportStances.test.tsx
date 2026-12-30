import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { unfinishedCount } from "../components/EndTurn";
import { remainingActions } from "../components/BattleActions";
import { ShieldChoice } from "../components/Shield";
import { previewArea } from "../src/engine/core/area";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { candidates } from "../src/engine/core/scoredTurn";
import { hasWaitChoice, raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { promotionKey } from "../src/translate/promotions";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const actor = (s: BattleState) => s.units[0];

function ready(sentinel = false) {
  const id = sentinel ? "unit_monk" : "unit_guard";
  const state = fieldLineup(base, 4, [id], 20, {}, [sentinel ? promotionKey(id, "sentinel") : id]);
  const user = actor(state);
  state.phase = "ally";
  state.selectedUnitId = user.id;
  Object.assign(user, { column: 4, row: 4, hp: user.maxHp - 12 });
  Object.assign(state.units.find(u => u.id === "enemy_monk")!, { column: 4, row: 3 });
  state.bag = [{ id: "bandage", count: 2 }];
  return state;
}

for (const [label, choice, key] of [
  ["Raise Shield", false, "raise_shield"],
  ["Hold the Line", true, "hold_the_line"],
  ["Confront", "confront", "confront"],
] as const) {
  const sentinel = choice === "confront";
  test.each(["item", "skill"])("%s leaves " + label + " usable after moving, with no second action", action => {
    const s = moveUnit(ready(sentinel), 3, 4);
    const id = actor(s).id;
    const spent = action === "item" ? useItem(s, "bandage", id)
      : sentinel ? useSkill(s, "recovery", id) : previewArea(s, id, "challenge", actor(s))!.result;
    const user = actor(spent);
    expect(user).toMatchObject({ hasMoved: true, hasAttacked: true, hasActed: false });
    expect(useItem(spent, "bandage", id)).toBe(spent);
    expect(hasWaitChoice(user)).toBe(true);
    expect(unfinishedCount(spent)).toBe(1);
    expect(remainingActions(spent, user, false)).toBe(sentinel ? "Can confront" : "Can raise shield");
    const card = renderToStaticMarkup(<ShieldChoice unit={user} wait={vi.fn()} aim={vi.fn()} cancel={vi.fn()} />);
    expect(card).toContain(label);
    const raised = raiseShield(spent, "left", id, choice);
    expect(actor(raised)).toMatchObject({ hasActed: true, facing: "left", cooldowns: { [key]: 0 } });
    if (sentinel) expect(actor(raised).confronting).toBeDefined();
    else expect(!!actor(raised).shield?.holding).toBe(choice);
    expect(actor(undoMove(raised))).toMatchObject({ hasMoved: true, hasAttacked: true, hasActed: false });
    expect(actor(endPhase(endPhase(raised))).stanceAfterAction).toBeUndefined();
  });

  test(label + " still respects attacks, cooldown, silence and frozen turns", () => {
    const s = ready(sentinel);
    const id = actor(s).id;
    const attacked = attackUnit(s, "enemy_monk");
    expect(actor(attacked).hasAttacked).toBe(true);
    expect(raiseShield(attacked, "left", id, choice)).toBe(attacked);
    for (const block of [{ cooldowns: { [key]: 1 } }, { silencePhases: 1 }, { chill: 3 }]) {
      const spent = useItem(s, "bandage", id);
      Object.assign(actor(spent), block);
      expect(raiseShield(spent, "left", id, choice)).toBe(spent);
    }
  });
}

test("enemy plans can Challenge and hold the line in the same turn", () => {
  const s = ready();
  s.phase = "enemy";
  s.selectedUnitId = null;
  const guard = s.units.find(u => u.id === "enemy_guard")!;
  Object.assign(guard, { column: 5, row: 4, hasMoved: true });
  expect([...candidates(s, guard)].some(plan => plan.skill?.id === "challenge" &&
    plan.result.units.find(u => u.id === guard.id)?.shield?.holding)).toBe(true);
});

test("undoing a stance after an item preserves the other stance's cooldown", () => {
  const s = ready();
  const user = actor(s);
  user.cooldowns.raise_shield = 1;
  const spent = useItem(s, "bandage", user.id);
  const held = raiseShield(spent, "up", user.id, true);
  expect(actor(held).shield?.holding).toBe(true);
  expect(actor(undoMove(held)).cooldowns).toEqual({ raise_shield: 1 });
});
