import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SkillPanel } from "../components/BattleSkills";
import { previewArea } from "../src/engine/core/area";
import { endPhase, selectUnit, type BattleState } from "../src/engine/core/battleState";
import { beginChannel } from "../src/engine/core/channel";
import { moveUnit } from "../src/engine/core/movement";
import { previewSkill, skillStatus, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsSchema } from "../src/translate/skillRegistry";

function setup() {
  const state = selectUnit(prepareBattle("the-rearguard")!.initialState!, "knight");
  const user = state.units.find(u => u.id === "knight")!;
  const bash = user.skills.find(s => s.id === "shield_bash")!;
  Object.assign(state.units.find(u => u.id === "grunt_1")!, { column: 4, row: 8 });
  return { state, user, bash };
}

function nextTurn(state: BattleState) {
  return selectUnit(endPhase(endPhase(state)), "knight");
}

test("Shield Bash rests on turn two, including at zero, then returns on turn three", () => {
  const { state, bash } = setup();
  const used = useSkill(state, bash.id, "grunt_1");
  const count = (s: BattleState) => s.units.find(u => u.id === "knight")!.cooldowns[bash.id];
  expect(count(used)).toBe(1);
  const second = nextTurn(used);
  expect(second.turn).toBe(2);
  expect(count(second)).toBe(0);
  expect(useSkill(second, bash.id, "grunt_1")).toBe(second);
  expect(count(endPhase(second))).toBe(0);
  const third = nextTurn(second);
  expect(third.turn).toBe(3);
  expect(count(third)).toBeUndefined();
  expect(previewSkill(third, bash.id, "grunt_1")?.damage).toBe(5);
});

test("a zero cooldown is stored on use and clears at the next own phase", () => {
  const { state, user, bash } = setup();
  const [skill] = skillsSchema.parse({
    schema_version: "1.8", skills: [{ ...bash, id: "test_bash", cooldown: 0 }],
  }).skills;
  user.skills = [skill];
  const used = useSkill(state, skill.id, "grunt_1");
  expect(used.units.find(u => u.id === user.id)!.cooldowns).toEqual({ test_bash: 0 });
  const next = nextTurn(used);
  expect(next.turn).toBe(2);
  expect(previewSkill(next, skill.id, "grunt_1")?.damage).toBe(5);
});

test("zero blocks both area skills and lets the Mage finish automatically after moving", () => {
  const state = selectUnit(prepareBattle("the-ember-circle")!.initialState!, "mage");
  const mage = state.units.find(u => u.id === "mage")!;
  const centre = { column: mage.column, row: mage.row - 1 };
  mage.cooldowns = { flame_cross: 0, firestorm: 0 };
  expect(previewArea(state, mage.id, "flame_cross", centre)).toBeNull();
  expect(beginChannel(state, mage.id, "firestorm", { kind: "area", centre })).toBe(state);
  expect(moveUnit(state, centre.column, centre.row).units.find(u => u.id === mage.id)?.hasActed).toBe(true);
});

test.each([[0, "Ready next turn"], [1, "Ready in 2 turns"], [2, "Ready in 3 turns"]] as const)(
  "skill list for stored count %i", (count, expected) => {
    const { state, user, bash } = setup();
    user.cooldowns[bash.id] = count;
    expect(skillStatus(state, user, bash)).toBe(expected);
  },
);

test.each([
  [0, "Ready again next turn."],
  [1, "Unavailable for 1 turn after this."],
  [2, "Unavailable for 2 turns after this."],
] as const)("skill preview for cooldown %i", (cooldown, expected) => {
  const { state, user, bash } = setup();
  user.skills = [{ ...bash, cooldown }];
  const preview = previewSkill(state, bash.id, "grunt_1");
  const html = renderToStaticMarkup(
    <SkillPanel state={state} user={user} actionId={bash.id} item={false} preview={preview} />,
  );
  expect(html).toContain(expected);
});
