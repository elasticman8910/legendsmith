import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { ClassTree } from "../components/ClassTree";
import { statsAtLevel } from "../src/engine/core/battleState";
import { classes } from "../src/story/lineupBattle";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { earned, treeSteps } from "../src/translate/classTree";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions, savedSteps, selectedPromotion } from "../src/translate/promotions";
import { fieldLineup } from "../src/translate/standaloneParty";

const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const fighter = "unit_fighter", key = "unit_fighter:knight";
const knight = selectedPromotion(fighter,[key])!;
const focus = { unit_fighter: ["attack","defense"] as const };

test.each([
  [10,[],[]], [12,[],[]], [13,["attack"],[]], [16,["attack"],["retaliate"]],
  [19,["attack"],["retaliate","shieldbreaker"]], [20,["attack"],["retaliate","shieldbreaker"]],
  [22,["attack","attack"],["retaliate","shieldbreaker"]],
  [30,["attack","attack"],["retaliate","shieldbreaker"]],
  [40,["attack","attack"],["retaliate","shieldbreaker"]],
] as const)("earned at %i only when promoted", (level,stats,skills) => {
  const gains = earned(knight,level);
  expect(gains.stats).toEqual(stats);
  expect(gains.skills.map(s => s.id)).toEqual(skills);
  expect(earned(undefined,level)).toEqual({ stats: [], skills: [] });
  const plain = fieldLineup(base,4,[fighter],level,focus).units[0];
  expect(plain.stats).toEqual(statsAtLevel(classes.get(fighter)!,level,undefined,focus.unit_fighter).stats);
});

test.each([
  ["unit_fighter","attack",19], ["unit_guard","defense",9], ["unit_scout","speed",9],
  ["unit_class_mage","magic",19], ["unit_acolyte","resistance",9], ["unit_monk","hp",90],
] as const)("%s adds 12 sixtieths per step before rounding", (roster,stat,value) => {
  for (const level of [20,30,40]) {
    const ally = fieldLineup(base,4,[roster],level,{},[roster]).units[0];
    const expected = value * (60 + (level-1)*6 + (level === 20 ? 12 : 24)) / 60;
    expect(ally.stats[stat]).toBe(Math.round(expected));
    if (stat === "speed") expect(ally.exactSpeed).toBe(expected);
    if (stat === "hp") expect(ally.hp).toBe(ally.maxHp);
    const enemy = fieldLineup(base,4,[roster],level).units.find(u => u.rosterRef === roster && u.faction === "enemy");
    if (enemy) expect(enemy.stats).toEqual(ally.stats);
  }
});

test("stat steps use the starting class, including variants, with independent overrides", () => {
  const guard = selectedPromotion("unit_guard_hp",["unit_guard_hp:knight"])!;
  expect(earned(guard,30).stats).toEqual(["defense","defense"]);
  expect(earned(guard,30,{13:"attack"}).stats).toEqual(["attack","defense"]);
  expect(earned(guard,30,{22:"attack"}).stats).toEqual(["defense","attack"]);
  expect(earned(guard,30,{13:"attack",22:"attack"}).stats).toEqual(["attack","attack"]);
  const step = { [key]: {13:"defense",22:"attack"} };
  const user = fieldLineup(base,4,[fighter],30,focus,[key],{},undefined,undefined,step).units[0];
  expect(user.stats.attack).toBe(Math.round(19 * 217 / 60));
  expect(user.stats.defense).toBe(Math.round(6 * 217 / 60));
  expect(eligiblePromotions({promotions:[key],steps:step},10,{unit_fighter:["attack"]},base)).toEqual([]);
  expect(treeSteps(knight,20).map(s=>s.reached)).toEqual([true,true,true,false]);
});

test("picks round-trip under the lineup key, validating each level and falling back on old saves", () => {
  const steps = { [key]: {13:"defense",22:"attack"} };
  let raw = "";
  vi.stubGlobal("local" + "Storage", { setItem: (_:string,v:string) => raw=v, getItem:()=>raw });
  try {
    saveStandaloneLineup(id,[fighter],30,focus,[key],{},undefined,undefined,steps);
    expect(savedSteps(loadStandaloneLineup(id),[key])).toEqual(steps);
    expect(savedSteps({steps:{[key]:{13:"defense",22:"hp"}}},[key])).toEqual({ [key]:{13:"defense"} });
    expect(savedSteps({steps},[])).toEqual({});
    saveStandaloneLineup(id,[fighter],30,focus,[key]);
    const old = savedSteps(loadStandaloneLineup(id),[key]);
    expect(earned(knight,30,old[key]).stats).toEqual(["attack","attack"]);
  } finally { vi.unstubAllGlobals(); }
});

test("all six rows, buttons only on reached choices, pure class placeholders and locked final form", () => {
  const render = (rule:typeof knight,level:number) => renderToStaticMarkup(
    <ClassTree level={level} rule={rule} base={classes.get(fighter)!.stats} editor={{steps:{},change:vi.fn()}} />);
  const html = render(knight,20);
  for (const text of ["10 · Reached","Attack +4","Defense +1","Retaliate","Shieldbreaker","22 · Locked","25 · Locked"]) {
    expect(html).toContain(text);
  }
  expect(html.match(/<button/g)).toHaveLength(2);
  expect(render(knight,30).match(/<button/g)).toHaveLength(4);
  const pure = render(selectedPromotion(fighter,[fighter])!,40);
  expect(pure.match(/Not yet available/g)).toHaveLength(2);
  expect(pure).not.toContain("<button");
});
