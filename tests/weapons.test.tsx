import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { AttackPanel } from "../components/AttackPanel";
import { ApproachBox } from "../components/ChannelPanels";
import { attackDestination, inspectionArea } from "../src/engine/core/boardReach";
import { attackOptions, attackUnit, hitResult, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { enemyReach } from "../src/engine/core/enemyReach";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { weaponsFor } from "../src/translate/promotions";
import { loadRegistries } from "../src/translate/registries";
import { candidates, defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { weaponsById, weaponsSchema } from "../src/translate/weapons";

const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const promoted = ["unit_fighter"];
function battle(weapon = "lance") {
  const s = structuredClone(fieldLineup(base, 4, defaultTicks(base), 10, {}, promoted, { unit_fighter: weapon }));
  const [user, guard, scout, mage, near, far] = s.units;
  Object.assign(user, { column: 4, row: 5 });
  Object.assign(near, { column: 4, row: 4 });
  Object.assign(far, { column: 4, row: 3 });
  s.selectedUnitId = user.id;
  return { s, user, near, far, guard, scout, mage };
}

test("strict registry and all twelve starting weapons preserve class ranges", () => {
  const { weapons, roster } = loadRegistries();
  const first = weapons.weapons[0];
  for (const bad of [{ range: 0 }, { pattern: "circle" }, { bonus: 1 }]) {
    expect(weaponsSchema.safeParse({ ...weapons, weapons: [{ ...first, ...bad }] }).success).toBe(false);
  }
  expect(weaponsSchema.safeParse({ ...weapons, weapons: [first, first] }).success).toBe(false);
  for (const key of candidates) {
    const entry = roster.units.find(u => u.id === key)!;
    expect(weaponsById.get(entry.weapons![0])!.range).toBe(entry.stats.range);
  }
});

test.each([["sword", ["sweep"]], ["axe", ["sunder"]], ["lance", []]] as const)(
  "%s gates skills independently of the enemy Slayer", (weapon, skills) => {
    const { user, near } = battle(weapon);
    expect(user.skills.map(s => s.id)).toEqual(skills);
    expect(near.weapon?.id).toBe("axe");
    expect(near.skills.map(s => s.id)).toEqual(["sunder"]);
  });

test("weapons round trip in the lineup, default on old saves, and clear on losing promotion", () => {
  let value = "";
  vi.stubGlobal("local" + "Storage", {
    setItem: (key: string, data: string) => { value = data; }, getItem: () => value,
  });
  try {
    const weapons = { unit_fighter: "lance" };
    saveStandaloneLineup(id, defaultTicks(base), 10, {}, promoted, weapons);
    const stored = loadStandaloneLineup(id);
    expect(weaponsFor(stored, promoted)).toEqual(weapons);
    expect(weaponsFor(stored, [])).toEqual({});
    expect(weaponsFor({ promotions: promoted }, promoted)).toEqual({ unit_fighter: "axe" });
    expect(fieldLineup(base, 4, defaultTicks(base), 5, {}, promoted, weapons).units[0].weapon?.id).toBe("sword");
  } finally {
    vi.unstubAllGlobals();
  }
});

test("both aims pierce the line, resolve near first then the faster unit's second hit, and spend one action", () => {
  const { s, user, near, far } = battle();
  Object.assign(user, { exactSpeed: 12 });
  Object.assign(near, { exactSpeed: 12 });
  Object.assign(far, { exactSpeed: 6 });
  for (const aim of [near, far]) {
    const preview = previewAttack(s, user.id, aim.id)!;
    expect(preview.hit).toBe(aim);
    const after = attackUnit(s, aim.id);
    expect(after.log.filter(e => e.type === "attack").map(e => e.targetId)).toEqual([near.id, far.id, far.id]);
    for (const h of preview.hits!) expect(after.units.find(u => u.id === h.hit.id)?.hp).toBe(h.targetHpAfter);
    expect(after.units[0].hasAttacked).toBe(true);
  }
});

test("no diagonal aim, hidden units can only be collateral, and downed units are skipped", () => {
  const { s, user, near, far } = battle();
  near.stealth = { hidden: true, bonus: .5 };
  far.column++;
  expect(attackOptions(s, user.id)).toEqual([]);
  expect(attackUnit(s, near.id)).toBe(s);
  far.column--;
  expect(attackUnit(s, far.id).units[4].hp).toBeLessThan(near.hp);
  near.downed = true;
  near.hp = 0;
  expect(attackUnit(s, far.id).log).toHaveLength(1);
});

test("friendly fire, one or two hit rows, and the approach box agree", () => {
  const { s, user, near, far } = battle();
  near.faction = "ally";
  for (const on of [true, false]) {
    const state = { ...s, rules: { ...s.rules, friendly_fire: on } };
    const preview = previewAttack(state, user.id, far.id)!;
    const after = attackUnit(state, far.id);
    expect(after.units[4].hp < near.hp).toBe(on);
    expect(after.units[5].hp).toBeLessThan(far.hp);
    for (const panel of [
      <AttackPanel selected={user} focused={far} preview={preview} downed />,
      <ApproachBox user={user} target={far} preview={preview} attack={vi.fn()} back={vi.fn()} />,
    ]) {
      const html = renderToStaticMarkup(panel);
      expect(html.match(/class="hit-row"/g)).toHaveLength(on ? 2 : 1);
      expect(html.includes("(yours)")).toBe(on);
    }
  }
});

test("a frontal shield halves only its owner's damage, including Fortify before Sunder", () => {
  const { s, user, near, far } = battle();
  far.facing = "down";
  far.fortifyBonus = 6;
  far.sunderedUntil = "ally";
  const normal = hitResult(user, far).damage;
  far.shield = { fraction: .5, priorFacing: "up" };
  const result = attackUnit(s, near.id);
  expect(result.units[4].hp).toBe(near.hp - hitResult(user, near).damage);
  expect(result.units[5].hp).toBe(far.hp - Math.round(normal / 2));
});

test("approach avoids an ally even at the cost of a shorter thrust", () => {
  const { s, user, near, far } = battle();
  user.row = 8;
  near.faction = "ally";
  expect(attackDestination(s, far.id)).toEqual({ column: 4, row: 5 });
  user.row = 6;
  expect(attackDestination(s, far.id)).toEqual({ column: 3, row: 3 });
});

test("inspection and combined Reach use straight lines from each origin", () => {
  const { s, user } = battle();
  user.faction = "enemy";
  user.stats.move = 0;
  const state = { ...s, units: [user] };
  for (const tiles of [inspectionArea(state, user.id)!.attack, enemyReach(state)]) {
    expect(tiles).toHaveLength(8);
    expect(tiles).toContainEqual({ column: 4, row: 3 });
    expect(tiles).not.toContainEqual({ column: 3, row: 4 });
  }
});

test("enemy maximises total thrust damage but refuses friendly fire", () => {
  const { s, user, near, far, guard } = battle();
  user.faction = "enemy";
  user.hasMoved = true;
  near.faction = far.faction = "ally";
  Object.assign(guard, { row: 5, column: 5 });
  guard.stats.defense = 1;
  const state = { ...s, phase: "enemy" as const, selectedUnitId: null, units: [user, near, far, guard] };
  expect(nextEnemyAction(state).log).toMatchObject([{ targetId: near.id }, { targetId: far.id }]);
  far.faction = "enemy";
  expect(nextEnemyAction(state).log).toMatchObject([{ targetId: guard.id }]);
});
