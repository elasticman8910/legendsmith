import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { endPhase } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";

// Hash every ordered log event, including the outcome, from main fd3e471.
test.each(["bandit-ambush","hold-the-pass","protect-the-villager","slay-the-brute","the-rearguard","the-burning-ford"])(
  "full idle log %s", id => {
    let state = prepareBattle(id)!.initialState!;
    for (let i = 0; i < 500 && !state.outcome; i++) {
      const next = nextEnemyAction(state);
      state = next === state ? endPhase(state) : next;
    }
    expect(state.outcome).toBeTruthy();
    expect([state.outcome, state.turn, createHash("sha256").update(JSON.stringify(state.log)).digest("hex")]).toMatchSnapshot();
  },
);
