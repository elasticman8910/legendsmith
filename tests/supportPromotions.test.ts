import { expect, test, vi } from "vitest";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { eligiblePromotions, qualifies, selectedPromotion, weaponsFor } from "../src/translate/promotions";
import { fieldLineup, focusForParty } from "../src/translate/standaloneParty";
import { prepareBattle } from "../src/translate/prepareBattle";

const base = prepareBattle("the-proving-ground")!.initialState!;

test.each([
  ["unit_acolyte", "warden", "staff", 3, "mend", "lifelink", 16, 88],
  ["unit_monk", "warden", "fists", 3, "recovery", "lifelink", 155, 11],
  ["unit_scout", "chronomancer", "daggers", 5, "stealth", "haste", 16, 11],
  ["unit_acolyte", "chronomancer", "staff", 3, "mend", "haste", 16, 11],
] as const)("%s to %s, both thresholds, weapons, inherited skills and saved choice", (id, hybrid, weapon, move, inherited, signature, a, b) => {
  const choice = id + ":" + hybrid;
  const rule = selectedPromotion(id, [choice])!;
  const needs = rule.needs;
  expect(needs.stats.map(n => n.value)).toEqual([a, b]);
  const pair = { [id]: needs.stats.map(n => n.stat) };
  const user = fieldLineup(base, 4, [id], 10, pair, [choice]).units[0];
  expect(user).toMatchObject({ weapon: { id: weapon }, stats: { move }, name: rule.name });
  expect(user.skills.map(s => s.id)).toEqual([inherited, signature]);
  expect(qualifies(needs, 9, user.stats)).toBe(false);
  for (const n of needs.stats) {
    expect(qualifies(needs, 10, { ...user.stats, [n.stat]: n.value - 1 })).toBe(false);
  }
  const other = weapon === "daggers" ? "staff" : "daggers";
  expect(rule.weapons).toEqual(hybrid === "chronomancer" ? [other] : undefined);
  const weapons = rule.weapons ? { [id]: other } : {};
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_: string, v: string) => raw = v, getItem: () => raw });
  try {
    saveStandaloneLineup("the-proving-ground", [id], 20, pair, [choice], weapons);
    const saved = loadStandaloneLineup("the-proving-ground");
    const picked = eligiblePromotions(saved, 20, focusForParty(saved), base);
    expect(picked).toEqual([choice]);
    const equipped = weaponsFor(saved, picked);
    expect(equipped).toEqual(weapons);
    const again = fieldLineup(base, 4, [id], 20, pair, picked, equipped).units[0];
    expect(again.stats.move).toBe(weapons[id] ? 4 : move);
    expect(again.skills.map(s => s.id)).toEqual(expect.arrayContaining(hybrid === "chronomancer"
      ? ["quickening", "time_slip"] : ["wellspring", "sacrifice"]));
  } finally { vi.unstubAllGlobals(); }
});
