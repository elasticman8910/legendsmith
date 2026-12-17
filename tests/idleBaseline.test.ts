import { test, expect } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { endPhase } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { summarizeBattle } from "../src/translate/battleSummary";

// Summary snapshots complement the full idle log hashes.
test.each(["bandit-ambush", "hold-the-pass", "protect-the-villager", "slay-the-brute", "the-rearguard"])("idle %s", id => {
  let state = prepareBattle(id)!.initialState!;
  while (!state.outcome && state.turn < 50) {
    const next = nextEnemyAction(state);
    state = next === state ? endPhase(state) : next;
  }
  expect(state.outcome).toBeTruthy();
  expect(summarizeBattle(state)).toMatchSnapshot();
});
