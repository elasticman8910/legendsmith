import { UnitDetails } from "../components/UnitDetails";
import { stepUnits, type Stat } from "../src/engine/core/focus";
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
  expect(user.stats.defense).toBe(Math.round((6 * 205 + 114) / 60));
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

test("all six rows, buttons only on reached choices, pure class skills and locked final form", () => {
  const render = (rule:typeof knight,level:number) => renderToStaticMarkup(
    <ClassTree level={level} rule={rule} base={classes.get(fighter)!.stats} editor={{steps:{},change:vi.fn()}} />);
  const html = render(knight,20);
  for (const text of ["10 · Reached","Attack +3.8","Defense +1.9","Retaliate","Shieldbreaker","22 · Locked","25 · Locked"]) {
    expect(html).toContain(text);
  }
  expect(html.match(/<button/g)).toHaveLength(2);
  expect(render(knight,30).match(/<button/g)).toHaveLength(4);
  const pure = render(selectedPromotion(fighter,[fighter])!,40);
  expect(pure).toContain("Executioner");
  expect(pure).toContain("Whirlwind");
  expect(pure).not.toContain("<button");
  expect(pure.match(/Attack \+3\.8</g)).toHaveLength(2);
});

const origins = [
  ["unit_fighter", "knight", { attack:3.8, defense:1.9 }],
  ["unit_guard", "knight", { defense:1.8, attack:3.2 }],
  ["unit_guard", "sentinel", { defense:1.8, hp:12 }],
  ["unit_monk", "sentinel", { hp:18, defense:1.8 }],
  ["unit_guard", "paladin", { defense:1.8, resistance:1.2 }],
  ["unit_acolyte", "paladin", { resistance:1.8, defense:1.2 }],
  ["unit_class_mage", "runeknight", { magic:3.8, defense:1.9 }],
  ["unit_guard", "runeknight", { defense:1.8, magic:3.2 }],
  ["unit_fighter", "battlemage", { attack:3.8, magic:3.2 }],
  ["unit_class_mage", "battlemage", { magic:3.8, attack:3.2 }],
  ["unit_scout", "trickster", { speed:1.8, magic:3.2 }],
  ["unit_class_mage", "trickster", { magic:3.8, speed:1.9 }],
  ["unit_class_mage", "sage", { magic:3.8, resistance:1.9 }],
  ["unit_acolyte", "sage", { magic:3.2, resistance:1.8 }],
  ["unit_class_mage", "summoner", { magic:3.8, hp:10 }],
  ["unit_monk", "summoner", { magic:3.2, hp:18 }],
] as const;

test.each(origins)("%s to %s balances both choices for either variant", (id,hybrid,expected) => {
  const rule = selectedPromotion(id,[id+":"+hybrid])!;
  const pair = rule.needs.stats.map(n => n.stat);
  for (const roster of [id,rule.variant]) {
    const entry = classes.get(roster)!;
    const tree = renderToStaticMarkup(<ClassTree level={30} rule={rule} base={entry.stats}
      editor={{steps:{},change:vi.fn()}} />);
    for (const stat of pair) {
      const amount = (expected as Partial<Record<Stat, number>>)[stat]!;
      expect(stepUnits(entry.stats,stat,pair)/60).toBe(amount);
      const label = stat === "hp" ? "HP" : stat[0].toUpperCase() + stat.slice(1);
      expect(tree.split(">" + label + " +" + amount + "</button>")).toHaveLength(3);
      const choice = roster+":"+hybrid;
      const saved = savedSteps({steps:{[choice]:{13:stat,22:stat}}},[choice]);
      const unit = fieldLineup(base,4,[roster],30,{[roster]:pair},[choice],{},undefined,undefined,saved).units[0];
      const exact = entry.stats[stat]*205/60 + amount*2;
      expect(unit.stats[stat]).toBe(Math.round(exact));
      if (stat==="speed") expect(unit.exactSpeed).toBeCloseTo(exact);
    }
  }
});

test("the enemy Slayer sheet shows both stat grants and both abilities", () => {
  const rule = selectedPromotion(fighter, [fighter])!;
  const tree = renderToStaticMarkup(<ClassTree level={30} rule={rule} base={classes.get(fighter)!.stats} />);
  expect(tree.match(/Attack \+3\.8</g)).toHaveLength(2);
  expect(tree).toContain("Sunder");
  expect(tree).toContain("Executioner");
  expect(tree).toContain("Whirlwind");
});

test("inspecting an enemy Guardian lists its passive and Challenge with their descriptions", () => {
  const team = ["unit_guard", fighter];
  const state = fieldLineup(base, 4, team, 20, {}, team);
  const unit = state.units.find(u => u.id === "enemy_guard")!;
  const sheet = renderToStaticMarkup(<UnitDetails unit={unit} state={state} inspecting />);
  expect(sheet).toContain("Enemy skills");
  expect(sheet).toContain("Stalwart");
  expect(sheet).toContain("second hits against it do half damage");
  expect(sheet).toContain("Challenge");
  expect(sheet).toContain("Enemies within 2 squares can attack only you");
});
