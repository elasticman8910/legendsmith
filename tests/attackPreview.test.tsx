import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { attackTap, type TargetTap } from "../components/actionTap";
import { AttackPanel } from "../components/AttackPanel";
import { SkillPanel } from "../components/BattleSkills";
import { ApproachBox } from "../components/ChannelPanels";
import { selectUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { previewItem, previewSkill, useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";

const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
function setup(id = "scout") {
  const s = selectUnit(prepareBattle("the-proving-ground")!.initialState!, id);
  Object.assign(unit(s, "enemy_mage"), { column: 5, row: 8 });
  Object.assign(unit(s, "enemy_guard"), { column: 6, row: 9 });
  Object.assign(unit(s, "mage"), { column: 7, row: 9 });
  return s;
}

function attackRows(s: BattleState, id: string) {
  const selected = unit(s, s.selectedUnitId!);
  const focused = unit(s, id);
  const preview = previewAttack(s, selected.id, id)!;
  const rule = s.rules.defeat_rule;
  const hp = unit(attackUnit(s, id), preview.hit.id).hp;
  return [
    <AttackPanel selected={selected} focused={focused} preview={preview} rule={rule} downed={rule === "downed"} />,
    <ApproachBox user={selected} target={focused} preview={preview} rule={rule} attack={() => {}} back={() => {}} />,
  ].map(panel => {
    const html = renderToStaticMarkup(panel);
    const rows = html.split('class="hit-row"');
    expect(rows).toHaveLength(2);
    expect(rows[1]).toContain(preview.hit.hp + " → " + hp);
    return rows[1];
  });
}

test("attack and approach show both boosted hits and the combined HP loss", () => {
  const s = setup();
  unit(s, "scout").stealth = { hidden: false, bonus: .5 };
  for (const row of attackRows(s, "enemy_mage")) {
    expect(row).toContain("Hestrin");
    expect(row).toContain("50 → 27<strong>−23 (15 + 8)");
    expect(row).toContain("width:46%");
  }
});

test("both shielded amounts match the attack result", () => {
  const s = setup();
  Object.assign(unit(s, "enemy_guard"), { facing: "left", shield: { fraction: .5, priorFacing: "up" } });
  for (const row of attackRows(s, "enemy_guard")) expect(row).toContain("60 → 54<strong>−6 (4 + 2)");
});

test.each([["downed", "Downed"], ["fainted", "Fainted"], ["death", "Defeated"]] as const)(
  "lethal attack shows zero and %s wording", (defeat_rule, word) => {
    const s = setup();
    unit(s, "enemy_mage").hp = 5;
    const state = { ...s, rules: { ...s.rules, defeat_rule } };
    for (const row of attackRows(state, "enemy_mage")) expect(row).toContain("5 → 0 " + word + "<strong>−10<");
  });

test("the row belongs to the interceptor", () => {
  const s = setup("mage");
  for (const row of attackRows(s, "scout")) {
    expect(row).toContain("Selith");
    expect(row).toContain("60 → 47");
  }
});

test.each([
  ["guard_bash", false, 60, 55, "−5"],
  ["mend", false, 58, 60, "+2"],
  ["healing_draught", true, 20, 32, "+12"],
  ["smelling_salts", true, 0, 30, "+30"],
] as const)("%s shows the resolved change in the single hit row", (actionId, item, hp, after, amount) => {
  const s = setup("guard");
  const user = unit(s, "guard");
  if (item) s.bag = [{ id: actionId, count: 1 }];
  else user.skills = [skillsById.get(actionId)!];
  Object.assign(unit(s, "fighter"), { hp, downed: !hp });
  const preview = (item ? previewItem : previewSkill)(s, actionId, "fighter");
  const html = renderToStaticMarkup(<SkillPanel {...{ user, item, actionId, preview }} state={s} />);
  const row = html.split('class="hit-row"')[1];
  const result = (item ? useItem : useSkill)(s, actionId, "fighter");
  expect(unit(result, "fighter").hp).toBe(after);
  expect(row).toContain(hp + " → " + after);
  expect(row).toContain(amount + "</strong>");
  expect(row.includes('<span class="gain"')).toBe(after > hp);
});

test.each(["attack", "shortcut", "approach"] as const)("%s consumes each pair and confirms only a preview", kind => {
  const s = setup();
  let previous: TargetTap | null = null;
  let id: string | null = kind === "approach" ? "enemy_mage" : null;
  function tap(target: string, time: number) {
    const { column, row } = unit(s, target);
    const next = attackTap(s, kind, id, target, { column, row, time }, previous);
    previous = next.previousTap;
    id = next.focus?.id ?? null;
    return next.state;
  }
  if (!id) {
    for (const time of [0, 60, 120]) expect(tap("enemy_mage", time)).toBe(s);
    expect(id).toBe("enemy_mage");
  }
  expect(tap("enemy_guard", 170)).toBe(s);
  expect(tap("enemy_guard", 230)).toBe(s);
  expect(id).toBe("enemy_guard");
  expect(tap("enemy_guard", 290)).toBe(s);
  expect(tap("enemy_guard", 350)).toEqual(attackUnit(s, "enemy_guard"));
  expect(previous).toBeNull();
  expect(id).toBeNull();
});
