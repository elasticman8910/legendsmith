import { renderToStaticMarkup as render } from "react-dom/server";
import { expect, test } from "vitest";
import { AttackPanel } from "../components/AttackPanel";
import { AreaHits } from "../components/AreaHits";
import { SkillPanel } from "../components/BattleSkills";
import { latestEvent } from "../components/latestEvent";
import { attackUnit, attackUnitById, previewAttack } from "../src/engine/core/combat";
import { previewSkill } from "../src/engine/core/skills";
import { ranger } from "./rangerSetup";

function setup() {
  const duel = ranger("fighter");
  const { s, foe, other } = duel;
  s.exit_triggers = [foe, other].map(target => ({
    condition: "hp_below_pct", target_id: target.id, threshold: .25, action: "flee_battle",
  }));
  return duel;
}

test.each([76,75,74,0])("flight forecast with %i HP left uses the resolved attack", hp => {
  const { s, user, foe } = setup();
  Object.assign(user, { exactSpeed: foe.exactSpeed });
  foe.hp = previewAttack(s, user.id, foe.id)!.damage + hp;
  const preview = previewAttack(s, user.id, foe.id)!;
  const result = attackUnit(s, foe.id);
  const html = render(<AttackPanel selected={user} focused={foe} preview={preview} result={result} downed />);
  const flees = hp === 74;
  expect(result.units.find(u => u.id === foe.id)).toMatchObject({ hp, fled: flees });
  expect(html.includes(", will flee")).toBe(flees);
  if (!hp) expect(html).toContain("Downed");
  if (flees) {
    expect(latestEvent(result)).toContain("hit " + foe.name + " for " + preview.damage);
    expect(latestEvent(result)).toContain(foe.name + " fled the battle.");
  }
});

test("Volley marks each actual departure and Latest names both runners", () => {
  const { user, foe, other, volley } = setup();
  user.column--;
  Object.assign(other, { column: foe.column + 1, row: foe.row });
  foe.hp = 80;
  const first = volley();
  const rows = render(<AreaHits preview={first} />).split('class="hit-row"').slice(1);
  expect(rows).toHaveLength(2);
  for (const row of rows) expect(row.includes(", will flee")).toBe(row.includes(foe.name));
  other.hp = 80;
  const both = volley();
  expect(render(<AreaHits preview={both} />).match(/will flee/g)).toHaveLength(2);
  const line = latestEvent(both.result);
  expect(line).toContain("Volley: 2 hit");
  expect(line).toContain(foe.name + " and " + other.name + " fled the battle.");
});

test("the enemy's hit and a fleeing ally stay together", () => {
  const { s, user, foe } = setup();
  s.phase = "enemy";
  s.selectedUnitId = null;
  s.exit_triggers[0].target_id = user.id;
  user.hp = 80;
  const line = latestEvent(attackUnitById(s, foe.id, user.id));
  expect(line).toContain(foe.name + " hit " + user.name);
  expect(line).toContain(user.name + " fled the battle.");
});

test("Piercing Shot shows total damage first with the two different hits", () => {
  const { s, user, foe } = setup();
  foe.stats.defense = 20;
  foe.hp = 120;
  const preview = previewSkill(s, "piercing_shot", foe.id)!;
  const html = render(<SkillPanel state={s} user={user} actionId="piercing_shot" item={false} preview={preview} />);
  expect(html).toContain("94 damage (44 + 50)");
  expect(html).toContain("−94 (44 + 50)");
  expect(html).toContain(", will flee");
});

test("Charged Shot projects both hits and flight at the current positions", () => {
  const { foe, cast } = setup();
  foe.hp = 120;
  const shot = cast();
  const html = render(<AreaHits preview={shot} />);
  const [first, second] = shot.hits[0].strikes!;
  expect(html).toContain(`−${first + second} (${first} + ${second})`);
  expect(html).toContain(", will flee");
  expect(shot.result.units.find(u => u.id === foe.id)?.fled).toBe(false);
});

test("the action's flight stays in Latest through follow-ups but not through the next action", () => {
  const { s, user, foe } = setup();
  foe.hp = 120;
  const result = attackUnit(s, foe.id);
  const after = { ...result, log: [...result.log, {
    type: "devotion" as const, turn: s.turn, unitId: user.id, healed: 3, targetId: user.id,
  }] };
  const message = latestEvent(after, s.log.length);
  expect(message).toContain("twice for");
  expect(message).toContain(foe.name + " fled the battle.");
  expect(latestEvent(after, result.log.length)).not.toContain("fled");
});
