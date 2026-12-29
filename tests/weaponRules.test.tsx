import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { BattleActions } from "../components/BattleActions";
import { SkillList } from "../components/BattleSkills";
import AreaPanel from "../components/AreaPanel";
import { WeaponPanel } from "../components/PromotionPanel";
import { castingMoves } from "../src/engine/core/actionReach";
import { areaCentres, areaTiles, previewArea, skillDescription } from "../src/engine/core/area";
import { endPhase, selectUnit, statsAtLevel, type BattleState } from "../src/engine/core/battleState";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { moveLeft } from "../src/engine/core/ice";
import { moveUnit, reachableTiles } from "../src/engine/core/movement";
import { cornerSnowflake, frostedFloor } from "../src/engine/scene/iceArt";
import { useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { loadRegistries } from "../src/translate/registries";
import { equippedSkills, gearReason, skillsById, skillsSchema } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";
import { equippedMove, weaponsById, weaponsSchema, weaponRegistry } from "../src/translate/weapons";

const base = prepareBattle("the-proving-ground")!.initialState!;
const tile = (column: number, row: number) => ({ column, row });
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const cross = skillsById.get("flame_cross")!;
const staff = weaponsById.get("staff")!;
const sword = weaponsById.get("sword")!;

test.each([
  ["sweep", "sword"], ["sunder", "axe"], ["backstab", "daggers"], ["guarded_strike", "sword"],
  ["guard_bash", "shield"], ["shield_bash", "shield"], ["raise_shield", "shield"], ["hold_the_line", "shield"],
])("%s checks for %s on the loadout", (id, need) => {
  const skill = skillsById.get(id)!;
  const missing = equippedSkills([skill], staff);
  expect(missing.skills).toEqual([]);
  expect(missing.unavailableSkills).toEqual([skill]);
  expect(gearReason(skill, staff)).toBe("Needs the " + need);
  const weapon = need === "shield" ? sword : weaponsById.get(need)!;
  expect(equippedSkills([skill], weapon, need === "shield" ? ["shield"] : []).skills).toEqual([skill]);
});

test("the lance Slayer can read both missing weapon reasons but use neither skill", () => {
  const state = fieldLineup(base,4,["unit_fighter"],10,{},["unit_fighter"],{unit_fighter:"lance"});
  const [user] = state.units;
  const actions = renderToStaticMarkup(<BattleActions state={state} selected={user} sheet={false}
    canAttack={false} setFocus={vi.fn()} apply={vi.fn()}/>);
  expect(actions.split("</button>")[1]).not.toContain("disabled");
  const list = renderToStaticMarkup(<SkillList state={state} user={user} choose={vi.fn()} cancel={vi.fn()}/>);
  expect(list).toContain("Needs the sword");
  expect(list).toContain("Needs the axe");
  expect(user.skills).toEqual([]);
});

test("old weapon keys, alternatives, exclusions and strict gear validation", () => {
  const parse = (fields: object) => skillsSchema.safeParse({
    schema_version: "1.18", skills: [{ ...skillsById.get("stealth"), ...fields }],
  });
  const legacy = parse({ weapon: "daggers" }).data!.skills[0];
  expect(gearReason(legacy, staff)).toBe("Needs the daggers");
  expect(gearReason(legacy, weaponsById.get("daggers"))).toBeUndefined();
  expect(gearReason(skillsById.get("stealth")!,staff)).toBeUndefined();
  expect(gearReason(cross,sword)).toBeUndefined();
  const skill = parse({ requires: ["axe", "shield"], cannot_use_with: ["staff"] }).data!.skills[0];
  expect(gearReason(skill, sword, ["shield"])).toBeUndefined();
  expect(gearReason(skill, weaponsById.get("axe"))).toBeUndefined();
  expect(gearReason(skill, staff, ["shield"])).toBe("Cannot use with the staff");
  for (const bad of [{requires:[]}, {requires:["staff","staff"]}, {cannot_use_with:["unknown"]}]) {
    expect(parse(bad).success).toBe(false);
  }
  expect(weaponsSchema.safeParse({ ...weaponRegistry, weapons: [{...staff,move:-1.5}] }).success).toBe(false);
  expect(equippedMove(4,staff,["shield"])).toBe(2);
  expect(skillsById.get("ice_illusion")?.infusion).toEqual({element:"ice",percent:50});
  expect(skillsById.get("elemental_shield")?.requires).toEqual(["shield"]);
  expect(equippedSkills([skillsById.get("shield_bash")!]).skills).toHaveLength(1);
});

test.each([1,10])("every starter keeps its old Move with default equipment at level %i", level => {
  const { roster } = loadRegistries();
  for (const entry of roster.units) {
    const original = entry.weapons?.includes("staff") || entry.equipment ? 3 : entry.weapons?.includes("daggers") ? 5 : entry.stats.move;
    expect(statsAtLevel(entry, level).stats.move, entry.id).toBe(original);
  }
  expect(roster.units.filter(r => r.equipment).map(r => r.id)).toEqual(["unit_guard","unit_guard_hp"]);
});

test.each(["unit_guard", "unit_guard_hp"])("every promotion of %s keeps the shield", id => {
  for (const suffix of ["",":knight",":sentinel",":paladin",":runeknight"]) {
    const [guard] = fieldLineup(base,4,[id],40,{},[id+suffix]).units;
    expect(guard.promotedLetters).toBeTruthy();
    expect(guard).toMatchObject({ equipment:["shield"],stats:{move:3} });
    const html = renderToStaticMarkup(<WeaponPanel weapon={guard.weapon!} options={["sword"]} equipment={guard.equipment}/>);
    expect(html).toContain("Shield · Move −1");
  }
  const [knight] = fieldLineup(base,4,["unit_fighter"],10,{unit_fighter:["attack","defense"]},["unit_fighter:knight"]).units;
  expect(knight).toMatchObject({ promotedLetters:"KN", stats:{move:4} });
  expect(knight.equipment).toBeUndefined();
});

function hybrid(id: string, promotion: string, weapon: string) {
  const state = fieldLineup(base,4,[id,"unit_guard"],10,
    { [id]: promotion === "trickster" ? ["speed","magic"] : ["attack","magic"] },
    [id + ":" + promotion], { [id]:weapon });
  const user = state.units.find(u => u.rosterRef === id && u.faction === "ally")!;
  state.phase = "ally";
  state.selectedUnitId = user.id;
  Object.assign(user,tile(4,5));
  return state;
}

test.each([
  ["unit_fighter","battlemage","staff",3], ["unit_class_mage","battlemage","sword",4],
  ["unit_scout","trickster","staff",3], ["unit_class_mage","trickster","daggers",5],
] as const)("%s with %s and %s has Move %i before chill", (id, promotion, weapon, move) => {
  const state = hybrid(id,promotion,weapon);
  const user = state.units.find(u => u.rosterRef === id && u.faction === "ally")!;
  expect(user.stats.move).toBe(move);
  expect(moveLeft({...user,chill:1})).toBe(Math.floor(move/2));
  if (id === "unit_fighter") {
    const list = renderToStaticMarkup(<SkillList state={state} user={user} choose={vi.fn()} cancel={vi.fn()}/>);
    expect(list).toContain("Needs the sword");
    expect(previewArea(state,user.id,"sweep",tile(4,4))).toBeNull();
  }
});

test("staff and unequipped legacy casters keep the complete cross and its old range", () => {
  const s = hybrid("unit_class_mage","trickster","staff");
  const mage = unit(s,"mage");
  expect(skillDescription(cross,mage.weapon)).toContain("range 4");
  expect(areaCentres(mage,cross)).toEqual(areaCentres(tile(4,5),cross));
  const far = previewArea(s,mage.id,cross.id,tile(4,1));
  expect(renderToStaticMarkup(<AreaPanel skill={cross} preview={far}/>)).toContain("range 4");
  expect(previewArea(s,mage.id,cross.id,tile(4,0))).toBeNull();
  expect(previewArea(s,mage.id,cross.id,tile(4,4))!.hits.some(h => h.hit === mage)).toBe(true);
});

test.each([["battlemage","sword"],["trickster","daggers"]])("Mage %s casts a short cross with %s", (promotion,weapon) => {
  const s = hybrid("unit_class_mage",promotion,weapon);
  const mage = unit(s,"mage");
  const guard = unit(s,"guard");
  const enemy = unit(s,"enemy_fighter");
  const centres = [tile(4,4),tile(3,5),tile(5,5),tile(4,6)];
  expect(areaCentres(mage,cross)).toEqual(centres);
  const approaches = castingMoves(s,cross.id);
  expect(approaches.length).toBeGreaterThan(0);
  for (const { target, from } of approaches) {
    expect(Math.abs(from.column-target.column) + Math.abs(from.row-target.row)).toBe(1);
  }
  for (const target of [mage,tile(5,4),tile(4,3)]) expect(previewArea(s,mage.id,cross.id,target)).toBeNull();
  for (const centre of centres) {
    const tiles = areaTiles(centre,cross.area!,mage);
    expect(tiles).toHaveLength(4);
    expect(tiles).toEqual(areaTiles(centre,cross.area!).filter(t => t.column !== 4 || t.row !== 5));
    expect(previewArea(s,mage.id,cross.id,centre)!.hits.some(h => h.hit === mage)).toBe(false);
  }
  Object.assign(guard,tile(5,4));
  Object.assign(enemy,tile(4,4),{elementalShield:"fire"});
  const p = previewArea(s,mage.id,cross.id,enemy)!;
  expect(p.friendly).toBe(true);
  expect(p.hits.find(h => h.hit === enemy)).toMatchObject({ halved:"fire", damage:Math.round((mage.stats.magic-enemy.stats.resistance)/2) });
  expect(unit(p.result,guard.id).hp).toBeLessThan(guard.hp);
  expect(unit(p.result,mage.id).hp).toBeLessThan(mage.hp);
  expect(unit(p.result,enemy.id).elementalShield).toBeUndefined();
  const html = renderToStaticMarkup(<AreaPanel skill={cross} preview={p}/>);
  expect(html).toContain("adjacent squares");
  expect(html).toContain("(yours)");
  expect(skillDescription(cross,mage.weapon)).toContain("adjacent squares");
});

test.each([false,true])("Scout can hide, pass through and strike with staff, iced %s", iced => {
  let s = hybrid("unit_scout","trickster","staff");
  Object.assign(unit(s,"enemy_fighter"),tile(5,5));
  s = useSkill(s,"stealth","scout");
  expect(unit(s,"scout").stealth?.hidden).toBe(true);
  s = selectUnit(endPhase(endPhase(s)),"scout");
  s = moveUnit(s,6,5);
  expect(unit(s,"scout").column).toBe(6);
  if (iced) {
    s = useSkill(s,"ice_illusion","scout");
    expect(moveLeft(unit(s,"scout"))).toBe(1);
    expect(reachableTiles(s,"scout")).toContainEqual(tile(7,5));
    expect(reachableTiles(s,"scout")).not.toContainEqual(tile(8,5));
  }
  const hit = previewAttack(s,"scout","enemy_fighter")!;
  expect(hit).toMatchObject({ damage:27,secondDamage:18 });
  expect(hit.iceDamage).toBeUndefined();
  const after = attackUnit(s,"enemy_fighter");
  expect(unit(after,"enemy_fighter").chill ?? 0).toBe(iced ? 2 : 0);
});

test.each([[17,9,6,30],[10,16,10,41]])("iced daggers against Defense %i", (defense,first,second,total) => {
  const s = hybrid("unit_scout","trickster","daggers");
  const enemy = Object.assign(unit(s,"enemy_fighter"),tile(5,5));
  enemy.stats.defense = defense;
  const ready = useSkill(s,"ice_illusion","scout");
  expect(previewAttack(ready,"scout",enemy.id)).toMatchObject({
    damage:first,iceDamage:9,secondDamage:second,secondIceDamage:6,targetHpAfter:enemy.hp-total,
  });
  expect(unit(attackUnit(ready,enemy.id),enemy.id).hp).toBe(enemy.hp-total);
});

test.each([false,true])("illusion floor omits the ghost when occupied (%s) and never draws letters", occupied => {
  const ctx = {
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), rotate: vi.fn(),
    beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), setLineDash: vi.fn(),
    fill: vi.fn(), stroke: vi.fn(), strokeRect: vi.fn(), fillRect: vi.fn(), fillText: vi.fn(),
  };
  const canvas = ctx as unknown as CanvasRenderingContext2D;
  vi.stubGlobal("Path2D", class {});
  try {
    const square = tile(4,4);
    frostedFloor(canvas,square,occupied);
    expect(ctx.fillRect).toHaveBeenCalledWith(0,0,120,120);
    expect(ctx.strokeRect).toHaveBeenCalledOnce();
    expect(ctx.setLineDash).toHaveBeenCalledWith([10,6]);
    expect(ctx.fill).toHaveBeenCalledTimes(occupied ? 0 : 1);
    if (occupied) cornerSnowflake(canvas,square);
    expect(ctx.rotate).toHaveBeenCalledTimes(6);
    expect(ctx.fillText).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
