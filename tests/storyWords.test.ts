import { expect, test } from "vitest";
import { goals } from "../components/battleGoals";
import { latestEvent } from "../components/latestEvent";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { attackText, deathText, label, lethalText, recovery, skillsTitle, skillText, wasDefeated } from "../src/translate/battleWords";

test("You as attacker, aim, interceptor, skill user, patient and key character", () => {
  expect(attackText("You", "Bandit", "Bandit", false)).toBe("You attack Bandit");
  expect(attackText("You", "Mira", "Ser Aldric", true)).toBe("Your shot at Mira will hit Ser Aldric instead");
  expect(attackText("Mira", "You", "Ser Aldric", true)).toBe("Mira's shot at you will hit Ser Aldric instead");
  expect(attackText("Mira", "Bandit", "You", true)).toBe("Mira's shot at Bandit will hit you instead");
  expect(attackText("Mira", "You", "You", false)).toBe("Mira attacks you");
  expect(lethalText("You", "Bandit", false, 3)).toBe("you defeat the target");
  expect(lethalText("Mira", "You", false, 3)).toBe("defeats you");
  expect(lethalText("Mira", "You", true, 2)).toBe("knocks you down");
  expect(lethalText("Mira", "You", true, 1)).toBe("kills you immediately");
  expect(lethalText("You", "Bandit", true, 1)).toBe("you kill the target immediately");
  expect(lethalText("You", "Bandit", true, 2)).toBe("you knock the target down");
  expect(skillsTitle("You")).toBe("Your skills");
  expect(skillText("You", "Second Wind", "You", true)).toBe("You use Second Wind on yourself");
  expect(skillText("You", "Field Dressing", "Mira", false)).toBe("You use Field Dressing on Mira");
  expect(skillText("Mira", "Field Dressing", "You", false)).toBe("Mira uses Field Dressing on you");
  expect(recovery("You", false)).toBe("You heal");
  expect(recovery("You", true)).toBe("You get up");
  expect(deathText("You", true)).toBe("You have died. The story cannot go on without you.");
  expect(wasDefeated("You")).toBe("You were defeated");
  expect(label("A very long character name")).toBe("A very long ch…");
});

test("player goals use the correct pronoun and verb", () => {
  const s = prepareBattle("hold-the-pass")!.initialState!;
  s.units[0].name = "You";
  expect(goals(s, "lose")).toBe("you are defeated");
  expect(goals({ ...s, rules: { ...s.rules, defeat_rule: "death" } }, "lose")).toBe("you die");
  const target = [{ type: "defeat_target" as const, target_id: "hero" }];
  const other = { ...s, objectives: { win: target, lose: target } };
  expect(goals(other, "win")).toBe("defeat you");
  expect(goals(other, "lose")).toBe("you are defeated or flee");
});

test("latest and summary distinguish You, you, and Your", () => {
  const s = prepareBattle("hold-the-pass")!.initialState!;
  s.units[0].name = "You";
  s.units[1].name = "Ser Aldric";
  const hit = { type: "attack" as const, turn: 1, attackerId: "hero", targetId: "grunt_1",
    targetHpAfter: 0, damage: 6, defeated: true };
  expect(latestEvent({ ...s, log: [hit] })).toBe("You defeated Bandit 1");
  expect(latestEvent({ ...s, log: [{ ...hit, aimedId: "knight" }] })).toBe("Your shot at Ser Aldric defeated Bandit 1");
  const loss = { ...hit, attackerId: "grunt_2", targetId: "hero" };
  expect(latestEvent({ ...s, log: [loss] })).toBe("Bandit 2 defeated you");
  expect(latestEvent({ ...s, log: [{ ...loss, defeated: false, targetHpAfter: 24 }] })).toBe("Bandit 2 hit you for 6 (24 HP left)");
  expect(latestEvent({ ...s, log: [{ ...loss, defeated: false, downCount: 2 }] })).toBe("Bandit 2 struck you down (down count 2 of 3)");
  expect(latestEvent({ ...s, log: [{ type: "revive", unitId: "knight", targetId: "hero", turn: 2,
    hpAfter: 8, skill: "Field Dressing" }] })).toBe("Ser Aldric revived you with 8 HP");
  s.units[0].defeated = true;
  s.log = [hit, loss];
  expect(summarizeBattle({ ...s, outcome: "defeat" })).toMatchObject({ summary: {
    key_events: [{ detail: "You were defeated by Bandit 2 on turn 1" }, { detail: "defeated by you on turn 1" }],
  } });
});
