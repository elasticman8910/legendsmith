import { expect, test, vi } from "vitest";
import { allyDoubleTap, DOUBLE_TAP_MS, isDoubleTap, shieldTap } from "../components/gridTap";
import { endPhase, selectUnit, waitUnit, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { attackUnit } from "../src/engine/core/combat";
import { moveUnit } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useItem, useSkill } from "../src/engine/core/skills";
import { drawToken } from "../src/engine/scene/token";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup } from "../src/translate/standaloneParty";

const initial = () => prepareBattle("the-proving-ground")!.initialState!;
const ready = () => selectUnit(initial(), "guard");
const unit = (s: BattleState, id = "guard") => s.units.find(u => u.id === id)!;

test("a double tap opens Wait for a ready Guard even if the first tap deselected it", () => {
  const selected = ready();
  const deselected = selectUnit(selected, "guard");
  expect(deselected.selectedUnitId).toBeNull();
  for (const state of [selected, deselected, moveUnit(selected, 4, 7)]) {
    const next = allyDoubleTap(state, unit(state))!;
    expect(next.focus).toEqual({ kind: "wait", id: "guard" });
    expect(next.state.selectedUnitId).toBe("guard");
    expect(unit(next.state)).toEqual(unit(state));
  }
});

test("a double tap after an attack waits immediately but an item keeps the stance card", () => {
  const injured = ready();
  injured.bag = [{ id: "bandage", count: 1 }];
  unit(injured).hp -= 5;
  const attacked = attackUnit(ready(), "fighter");
  for (const state of [attacked, useSkill(ready(), "guard_bash", "fighter")]) {
    expect(unit(state)).toMatchObject({ hasAttacked: true, hasActed: false });
    expect(allyDoubleTap(state, unit(state))).toEqual({ state: waitUnit(state), focus: null });
  }
  const healed = useItem(injured, "bandage", "guard");
  expect(allyDoubleTap(healed, unit(healed))?.focus).toEqual({ kind: "wait", id: "guard" });
  // After attacking, moving to the double-tapped destination already finishes the Guard.
  const moved = moveUnit(attacked, 4, 7);
  expect(unit(moved)).toMatchObject({ row: 7, hasActed: true });
  expect(allyDoubleTap(moved, unit(moved))).toBeNull();
});

test("double-tapping a Fighter or its destination waits without a card", () => {
  const fighter = selectUnit(initial(), "fighter");
  const moved = moveUnit(fighter, 3, 8);
  expect(unit(moved, "fighter").row).toBe(8);
  for (const state of [fighter, moved]) {
    expect(allyDoubleTap(state, unit(state, "fighter"))).toEqual({ state: waitUnit(state), focus: null });
  }
});

test("a double tap cannot switch away from a committed ally to open Wait", () => {
  const locked = attackUnit(selectUnit(initial(), "fighter"), "guard");
  expect(allyDoubleTap(locked, unit(locked))).toBeNull();
});

const left = { column: 3, row: 9, time: 100 };
const right = { column: 5, row: 9, time: 200 };

test("an arrow previews immediately, then a second tap raises in that direction and consumes the tap", () => {
  const state = ready();
  const first = shieldTap(state, unit(state), "up", null, left)!;
  expect(first.state).toBe(state);
  expect(first.focus?.facing).toBe("left");
  const next = shieldTap(state, unit(state), first.focus!.facing, first.previousTap, { ...left, time: 200 })!;
  expect(next.state).toEqual(raiseShield(state, "left"));
  expect(next.focus).toBeNull();
  // The left arrow lies on the Fighter. A third tap selects it as usual.
  expect(isDoubleTap(next.previousTap, { ...left, time: 201 }, DOUBLE_TAP_MS)).toBe(false);
  expect(selectUnit(next.state, "fighter").selectedUnitId).toBe("fighter");
});

test("two different arrows or two taps at the time limit only change the preview", () => {
  const state = ready();
  for (const tap of [right, { ...left, time: left.time + DOUBLE_TAP_MS }]) {
    const next = shieldTap(state, unit(state), "left", left, tap)!;
    expect(next.state).toBe(state);
    expect(next.focus?.facing).toBe(tap === right ? "right" : "left");
  }
});

test("double-tapping the Guard confirms the previewed direction", () => {
  const state = ready();
  const self = { column: 4, row: 9, time: 200 };
  const first = shieldTap(state, unit(state), "left", left, self)!;
  expect(first.focus?.facing).toBe("left");
  const next = shieldTap(state, unit(state), first.focus!.facing, first.previousTap, { ...self, time: 300 })!;
  expect(next).toEqual({ state: raiseShield(state, "left"), focus: null, previousTap: null });
});

function hasGreenRing(monk: BattleUnit) {
  const strokes: string[] = [];
  const noop = () => {};
  const ctx = {
    beginPath: noop, roundRect: noop, save: noop, restore: noop, translate: noop, scale: noop,
    strokeText: noop, fillText: noop, fill: noop, fillRect: noop, arc: noop,
    createLinearGradient: () => ({ addColorStop: noop }),
    strokeStyle: "",
    stroke() { strokes.push(this.strokeStyle); },
  };
  drawToken(ctx as unknown as CanvasRenderingContext2D, monk, monk.hasActed, false);
  return strokes.includes("#6fd08a");
}

test("the Recovery ring stays on either side through Wait and disappears when the stance ends", () => {
  vi.stubGlobal("Path2D", class {});
  try {
    const before = selectUnit(fieldLineup(initial(), 4, ["unit_scout", "unit_monk"]), "unit_monk");
    const active = useSkill(before, "recovery", "unit_monk");
    const waiting = waitUnit(active);
    const next = selectUnit(endPhase(endPhase(waiting)), "unit_monk");
    const attacked = attackUnit(next, "scout");
    expect(hasGreenRing(unit(before, "unit_monk"))).toBe(false);
    for (const state of [active, waiting, next]) {
      const monk = unit(state, "unit_monk");
      expect(hasGreenRing(monk)).toBe(true);
      expect(hasGreenRing({ ...monk, faction: "enemy" })).toBe(true);
    }
    expect(hasGreenRing(unit(attacked, "unit_monk"))).toBe(false);
  } finally {
    vi.unstubAllGlobals();
  }
});
