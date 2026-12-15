import { expect, test } from "vitest";
import { latestEvent } from "../components/latestEvent";

const units = ["Archer", "Knight", "Bandit 1"].map((name, index) => ({ name, id: String(index) }));
const attack = {
  type: "attack" as const, turn: 2, attackerId: "0", targetId: "1",
  damage: 1, targetHpAfter: 33, defeated: false,
};

test.each([
  [undefined, false, "Archer hit Knight for 1 (33 HP left)"],
  [undefined, true, "Archer defeated Knight"],
  ["2", false, "Archer's shot at Bandit 1 hit Knight for 1 (33 HP left)"],
  ["2", true, "Archer's shot at Bandit 1 defeated Knight"],
] as const)("aim %s, defeated %s", (aimedId, defeated, expected) => {
  const event = { ...attack, aimedId, defeated, targetHpAfter: defeated ? 0 : 33 };
  expect(latestEvent({ units, log: [event] })).toBe(expected);
});

test("flight remains visible when it ends the battle", () => {
  expect(latestEvent({ units, log: [
    { type: "fled", turn: 2, unitId: "2", hpAfter: 2 },
    { type: "outcome", turn: 2, outcome: "victory" },
  ] })).toBe("Bandit 1 fled the battle");
});
