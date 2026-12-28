import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { endPhase } from "../src/engine/core/battleState";
import { openFormation, startBattle } from "../src/engine/core/formation";
import { nextEnemyAction } from "../src/engine/core/enemy";

// Hash every ordered log event, including the outcome, after the stats and damage update.
test.each(["bandit-ambush","hold-the-pass","protect-the-villager","slay-the-brute","the-rearguard","the-burning-ford","the-ember-circle","the-night-riders","the-proving-ground"])(
  "full idle log %s", id => {
    const { initialState, deployment } = prepareBattle(id)!;
    const formation = openFormation(initialState!, deployment);
    let state = startBattle(initialState!, formation, deployment)!;
    expect(state).toEqual(initialState);
    if (state.rules.enemy_ai === "scored") state = { ...state, enemySeed: 22 };
    for (let i = 0; i < 500 && !state.outcome; i++) {
      const next = nextEnemyAction(state);
      state = next === state ? endPhase(state) : next;
    }
    expect(state.outcome).toBe("defeat");
    expect([state.outcome, state.turn, createHash("sha256").update(JSON.stringify(state.log)).digest("hex")]).toMatchSnapshot();
  },
);
