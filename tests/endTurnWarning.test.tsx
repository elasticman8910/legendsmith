import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { EndTurnQuestion, unfinishedCount } from "../components/EndTurn";
import { allAlliesFinished, waitUnitById } from "../src/engine/core/battleState";
import { prepareBattle } from "../src/translate/prepareBattle";

function opening() {
  const state = prepareBattle("the-proving-ground")!.initialState!;
  return { ...state, phase: "ally" as const };
}

test.each([1, 2, 3])("warns for %i unfinished allies without spending a turn", count => {
  let state = opening();
  for (const ally of state.units.filter(u => u.faction === "ally").slice(count)) {
    state = { ...waitUnitById(state, ally.id), phase: "ally" };
  }
  const before = structuredClone(state);
  expect(unfinishedCount(state)).toBe(count);
  const markup = renderToStaticMarkup(<EndTurnQuestion count={count} stay={vi.fn()} end={vi.fn()} />);
  expect(markup).toContain("Are you sure?");
  expect(markup).toContain(count === 1 ? "1 unit still has actions remaining." : count + " units still have actions remaining.");
  expect(markup).toMatch(/autofocus="">Keep playing<\/button>.*>End turn</);
  expect(state).toEqual(before);
});

test("finished, frozen, down, departed and move-blocked spent units do not warn", () => {
  const state = opening();
  const allies = state.units.filter(u => u.faction === "ally");
  const done = { ...state, units: state.units.map(u => ({ ...u, hasActed: true })) };
  expect(allAlliesFinished(done)).toBe(true);
  expect(unfinishedCount(done)).toBe(0);
  expect(unfinishedCount({ ...state, phase: "enemy" })).toBe(0);
  expect(unfinishedCount({ ...state, units: [
    { ...allies[0], chill: 3 }, { ...allies[1], hp: 0, downed: true },
    { ...allies[2], fled: true }, { ...allies[3], hasAttacked: true, chill: 2 },
  ] })).toBe(0);
});
