import { priorityAction } from "./priorityAction";
import { test, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { shuffleEnemy } from "../components/LabPanels";
import { UnitSheet } from "../components/Prepare";
import { latestEvent } from "../components/latestEvent";
import { attackDestination } from "../src/engine/core/boardReach";
import { attackUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { candidates, defaultTicks, enemyFor, enemyPromotions, fieldLineup, togglePick } from "../src/translate/standaloneParty";
import { weaponsById } from "../src/translate/weapons";

const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const team = defaultTicks(base);
const defaults = [...team, "unit_monk"];
const fighter = "unit_fighter";
const variant = "unit_fighter_speed";

function lab(level: number, chosen: string[], weapons: Record<string, string> = {}) {
  const enemy = { ...enemyFor(base, level), chosen, weapons };
  return structuredClone(fieldLineup(base, 4, team, level, {}, team, {}, enemy));
}

test("picker enforces 1–5 unique members and a deterministic shuffle preserves all preferences", () => {
  const lineup = enemyFor(base, 10);
  expect(lineup.chosen).toEqual(defaults);
  expect(togglePick(defaults, variant, 5)).toEqual(defaults);
  expect(togglePick([fighter], fighter, 5)).toEqual([fighter]);
  expect(togglePick([fighter], variant, 5)).toEqual([fighter, variant]);
  lineup.weapons[fighter] = "lance";
  const shuffled = shuffleEnemy(lineup, () => .95);
  expect(shuffled.chosen).toEqual(candidates.slice(-5));
  expect(shuffled.focus).toEqual(lineup.focus);
  expect(shuffled.weapons).toEqual(lineup.weapons);
  expect(shuffleEnemy({ ...lineup, chosen: [variant] }, () => 0).chosen).toEqual([fighter]);
  for (const chosen of [[variant, variant], [], candidates, ["bad"]]) {
    expect(enemyFor(base, 10, { enemy: { chosen } }).chosen).toEqual(defaults);
  }
});

test.each([1,5,10,20,30,40])("default enemy selection preserves the full initial state at %i", level => {
  const initial = fieldLineup(base, 4, team, level, {}, team);
  expect(lab(level, defaults, enemyFor(base, level).weapons)).toEqual(initial);
  expect(initial.units.slice(4).map(u => [u.id, u.column, u.row]))
    .toEqual(base.units.slice(4).map(u => [u.id, u.column, u.row]));
});

test("enemy focus alone distinguishes variants and drives automatic promotion and opening order", () => {
  const enemy = { ...enemyFor(base, 10), chosen: [fighter, variant] };
  const deploy = () => fieldLineup(base, 4, [fighter], 10, {}, [], {}, enemy);
  expect(deploy().firstMover).toBe("enemy");
  expect(deploy().units[2].name).toBe("Enemy Speed Fighter");
  enemy.focus[variant] = ["attack"];
  const [player, plain, fast] = deploy().units;
  expect(plain.stats).toEqual(fast.stats);
  expect(fast).toMatchObject({ name: "Enemy Speed Slayer", id: "enemy_unit_fighter_speed", column: 5, row: 0 });
  expect(deploy().firstMover).toBe("ally");
  expect(player.name).toBe("Fighter");
});

test.each([["axe",1,["sunder"]],["sword",1,["sweep"]],["lance",2,[]]] as const)(
  "enemy Slayer uses %s without affecting the player", (weapon, range, skills) => {
    const s = lab(10, [fighter], { [fighter]: weapon });
    expect(s.units[4].stats.range).toBe(range);
    expect(s.units[4].skills.map(skill => skill.id)).toEqual(skills);
    expect(s.units[0].weapon?.id).toBe("axe");
  });

test("old and new saves, dropped eligibility and invalid weapons", () => {
  let raw = "";
  vi.stubGlobal("local" + "Storage", { getItem: () => raw, setItem: (_: string, value: string) => { raw = value; } });
  try {
    saveStandaloneLineup(id, team, 10);
    expect(enemyFor(base, 10, loadStandaloneLineup(id)).chosen).toEqual(defaults);
    const enemy = { ...enemyFor(base, 10), chosen: [variant] };
    enemy.focus[variant] = ["attack"];
    enemy.weapons[variant] = "lance";
    saveStandaloneLineup(id, team, 10, {}, [], {}, enemy);
    const saved = loadStandaloneLineup(id);
    expect(enemyFor(base, 10, saved)).toEqual(enemy);
    expect(enemyFor(base, 5, saved).weapons).toEqual({});
    enemy.focus[variant] = ["speed"];
    enemy.weapons[fighter] = "staff";
    expect(enemyFor(base, 10, { enemy }).weapons).toEqual({ [fighter]: "axe" });
  } finally { vi.unstubAllGlobals(); }
});

test("enemy promotion shows chips or automatic status, with no promotion controls and data-driven notes", () => {
  for (const level of [5,10]) {
    const active = enemyPromotions(level, enemyFor(base, level).focus).includes(fighter);
    const html = renderToStaticMarkup(<UnitSheet level={level} back={vi.fn()}
      member={{ id: fighter, unit: fighter, name: "Fighter", detail: "" }}
      choice={{ active, enemy: true, weapon: "lance" }} />);
    expect(html).not.toMatch(/Promote to|Undo/);
    expect(html).toContain(active ? "Enemies promote by themselves" : "needs 35");
    expect(html).toContain(active ? weaponsById.get("lance")!.note : "Axe (Sunder) or Lance");
  }
});

test.each([1,10,40])("all twelve units finish legal enemy turns at level %i", level => {
  for (const member of candidates) {
    let s = lab(level, [member]);
    s.phase = "enemy";
    for (let i = 0; i < 2 && !s.units[4].hasActed; i++) s = nextEnemyAction(s);
    expect(s.units[4].hasActed, member).toBe(true);
  }
});

function support(level: number) {
  const s = lab(level, ["unit_acolyte", "unit_monk", "unit_monk_defense"]);
  s.phase = "enemy";
  const [, , , mage, healer, one, two] = s.units;
  if (level === 1) mage.skills = lab(10, defaults).units[3].skills;
  mage.channel = { skillId: "archmage_firestorm", target: { kind: "area", centre: { column: 3, row: 4 } },
    remaining: 4, opponentTurns: true, started: 1, order: 1, priorMove: null, priorFacing: "up" };
  two.column = 7;
  return { s, healer, one, two };
}

test("a healer moves to the lowest HP share below half and ticks Firestorm exactly once", () => {
  const { s, healer, one, two } = support(1);
  one.hp = 30;
  two.hp = 10;
  const result = priorityAction(s);
  expect(result.log.at(-1)).toMatchObject({ type: "heal", targetId: two.id });
  expect(result.units[4].column).not.toBe(healer.column);
  expect(result.units[4].hasActed).toBe(true);
  expect(result.units[3].channel?.remaining).toBe(3);
});

test("a lethal attack takes precedence over healing, and exactly half HP does not qualify", () => {
  const { s, one } = support(1);
  one.hp = one.maxHp / 2;
  expect(priorityAction(s).log.some(e => e.type === "heal")).toBe(false);
  one.hp--;
  Object.assign(s.units[0], { row: 3, column: 3, hp: 1 });
  expect(priorityAction(s).units[0].hp).toBe(0);
});

test("Sanctuary or adjacent Mend finishes once, even with movement left", () => {
  const { s, one } = support(10);
  for (const injured of [false, true]) {
    if (injured) one.hp = 2;
    const result = priorityAction(s);
    expect(result.units[3].channel?.remaining).toBe(3);
    expect(result.units[4].hasActed).toBe(true);
    if (injured) expect(result.log.at(-1)?.type).toBe("heal");
    else expect(result.units[5].sanctuary).toBeGreaterThan(0);
  }
});

test("a safe two-target approach outranks a safe single, and Latest reports both totals", () => {
  const s = fieldLineup(base, 4, team, 10, {}, team, { [fighter]: "lance" });
  const [user, , , , first, second] = s.units;
  Object.assign(user, { column: 4, row: 7, exactSpeed: 30 });
  s.selectedUnitId = user.id;
  Object.assign(first, { column: 4, row: 4 });
  Object.assign(second, { column: 5, row: 4 });
  expect(attackDestination(s, first.id)).toEqual({ column: 3, row: 4 });
  Object.assign(user, { column: 3, row: 4 });
  const result = attackUnit(s, first.id);
  const amounts = [first,second].map(u => u.hp - result.units.find(t => t.id === u.id)!.hp);
  expect(latestEvent(result)).toBe("Slayer hit Enemy Slayer for " + amounts[0] + " and Enemy Guardian for " + amounts[1]);
});
