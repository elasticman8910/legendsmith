import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { UnitDetails } from "../components/UnitDetails";
import { gearGains, gearSchema, type Gear } from "../src/translate/gear";
import { prepareBattle } from "../src/translate/prepareBattle";
import { classes, fieldMembers, memberChoices, starters, type FieldMember } from "../src/translate/storyField";
import { openingSide, statsAtLevel, type BattleUnit } from "../src/engine/core/battleState";
import { hitResult, skillImpact } from "../src/engine/core/impact";
import { elementDamage, fireDefense, half } from "../src/engine/core/runes";
import { devotionPercent, judgmentCap } from "../src/engine/core/paladin";
import { startStatuses } from "../src/engine/core/status";
import { fortifyBonus, useSkill } from "../src/engine/core/skills";
import rules from "../data/gear.json";

const full: Gear = { weapon:"master", armor:{grade:"master",element:"fire"},
  accessories:[{kind:"power",grade:"master"},{kind:"swift",grade:"superior"}] };
const base = prepareBattle("hold-the-pass","story",4,5)!.initialState!;
function member(unit: string, level: number, gear?: Gear, setup?: FieldMember["setup"]): FieldMember {
  const focus = setup?.focus ?? classes.get(unit)!.focus!;
  return { id:"hero", unit, gear, setup, progress:{level,growth:[{from:1,focus}]} };
}
function field(m: FieldMember) {
  return fieldMembers(base,{ members:[m],guests:[],stash:[] }).units[0];
}

test("only distinct known accessories and graded pieces are valid",()=>{
  expect(gearSchema.parse(full)).toEqual(full);
  for (const bad of [{weapon:"plain"},{armor:{grade:"fine",element:"earth"}},{extra:1},
    {armor:{grade:"fine",extra:1}}, {accessories:[{kind:"luck",grade:"fine"}]},
    {accessories:[...full.accessories!,{kind:"guard",grade:"fine"}]},
    {accessories:[full.accessories![0],{kind:"power",grade:"fine"}]}]) {
    expect(gearSchema.safeParse(bad).success).toBe(false);
  }
});

test.each(starters)("%s gets each exact piece bonus at the wearer's level",unit=>{
  for (const level of [1,10,20,40]) {
    const bare = field(member(unit,level));
    expect(bare).not.toHaveProperty("gear");
    const stat = bare.weapon?.id==="staff" ? "magic" : "attack";
    const amount = rules.points.superior * (1+(level-1)/rules.growthDivisor);
    const accessory = amount*rules.accessoryFactor;
    const armor = amount*rules.elementArmorFactor;
    const cases: [Gear,NonNullable<BattleUnit["gearGains"]>][] = [
      [{weapon:"superior"},{[stat]:amount}],
      [{armor:{grade:"superior"}},{defense:amount,resistance:amount}],
      [{armor:{grade:"superior",element:"lightning"}},{defense:armor,resistance:armor}],
      [{accessories:[{kind:"power",grade:"superior"}]},{[stat]:accessory}],
      [{accessories:[{kind:"guard",grade:"superior"}]},{defense:accessory,resistance:accessory}],
      [{accessories:[{kind:"swift",grade:"superior"}]},{speed:accessory*rules.swiftFactor}],
      [{accessories:[{kind:"vigor",grade:"superior"}]},{hp:accessory*rules.vigorHp}],
    ];
    for (const [gear,gains] of cases) {
      const worn = field(member(unit,level,gear));
      expect(worn.gearGains).toEqual(gains);
      expect(worn.gear).toEqual(gear);
      expect(worn.hp).toBe(worn.maxHp);
      expect(worn.hp).toBe(worn.stats.hp);
      expect(worn.exactSpeed).toBe(bare.exactSpeed+(gains.speed??0));
      expect(worn.level).toBe(level);
    }
  }
});

test("growth, tree points and gear round together before multipliers",()=>{
  const entry = classes.get("unit_fighter")!;
  const build = statsAtLevel(entry,10,{attack:2},["defense"],undefined,["attack"],[],full);
  // 30.4 grown + 3.8 tree + 9 worn = 43.2, rounded to 43 before doubling.
  expect(build.gearGains?.attack).toBeCloseTo(9);
  expect(build.stats.attack).toBe(86);
});

test("the final weapon determines Power, both accessories appear in details",()=>{
  const unit = field(member("unit_class_mage",10,full));
  expect(unit.gearGains?.magic).toBeCloseTo(9);
  expect(unit.gearGains?.attack).toBeUndefined();
  const panel = renderToStaticMarkup(<UnitDetails unit={unit} inspecting />);
  for(const text of ["Master staff · Magic +6.0","Master Mage&#x27;s robe (Fire) · Defense +3.0 · Resistance +3.0",
    "Master power ring · Magic +3.0","Superior swift band · Speed +0.9"]) expect(panel).toContain(text);
  const sword = field(member("unit_class_mage",20,full,{promotion:"unit_class_mage:runeknight",weapon:"sword"}));
  expect(sword.weapon?.id).toBe("sword");
  expect(sword.gearGains?.attack).toBeGreaterThan(0);
});

test("gear alone cannot unlock Slayer, a qualified Slayer keeps gear",()=>{
  for (const focus of ["defense","attack"] as const) {
    const fighter = member("unit_fighter",10,full,{focus:[focus],promotion:"unit_fighter"});
    const unit = field(fighter);
    expect(unit.stats.attack).toBeGreaterThanOrEqual(35);
    expect(unit.promotedLetters).toBe(focus==="attack"?"SL":undefined);
    expect(memberChoices(fighter,5).promotion?.letters).toBe(unit.promotedLetters);
  }
});

test("Swift breaks an exact Speed tie for a second hit and opening side",()=>{
  const plain = field(member("unit_fighter",1));
  const swift = field(member("unit_fighter",1,{accessories:[{kind:"swift",grade:"fine"}]}));
  const rival = {...plain,id:"rival",faction:"enemy",stats:{...plain.stats,defense:1}};
  expect(plain.stats.speed).toBe(swift.stats.speed);
  expect(openingSide([plain,rival])).toBe("ally");
  expect(openingSide([plain,{...swift,faction:"enemy"}])).toBe("enemy");
  expect(hitResult(plain,rival,true).secondDamage).toBeUndefined();
  expect(hitResult(swift,rival,true).secondDamage).toBeGreaterThan(0);
});

test("Fire armor halves hits, imbuement, ground and status once, even after a shield answers",()=>{
  const wearer = field(member("unit_guard",10,{armor:{grade:"fine",element:"fire"}}));
  const plain = {...wearer,gear:undefined};
  const user = {...field(member("unit_fighter",20)),faction:"enemy",column:wearer.column+1,imbue:"fire" as const};
  const spell = (u:BattleUnit,element:"fire"|"ice")=>skillImpact(user,u,{type:"damage",magic:true,power:1},u,"ranged",element);
  const hit = hitResult(user,plain,true);
  for(const unit of [wearer,{...wearer,elementalShield:"fire" as const,rune:"fire" as const}]){
    expect(spell(unit,"fire").damage).toBe(half(spell(plain,"fire").damage));
    expect(spell(unit,"ice").damage).toBe(spell(plain,"ice").damage);
    const guarded = hitResult(user,unit,true);
    expect(guarded.damage).toBe(hit.damage);
    expect(guarded.addedDamage).toBe(half(hit.addedDamage!));
    expect(guarded.secondAddedDamage).toBe(half(hit.secondAddedDamage!));
    for(const source of ["ground","status"] as const) {
      expect(elementDamage(unit,"fire",13,source)).toBe(7);
      expect(elementDamage(unit,"ice",13,source)).toBe(13);
      expect(elementDamage({...plain,elementalShield:"fire"},"fire",13,source)).toBe(13);
    }
  }
});

test("Devotion, Judgment, Fortify, Wellspring, Mend and Fire rune use equipped stats",()=>{
  const build = (unit:string,path:string)=>field(member(unit,20,full,{promotion:unit+":"+path}));
  const paladin = build("unit_acolyte","paladin");
  expect(devotionPercent(paladin)).toBe(paladin.stats.resistance/2);
  expect(judgmentCap(paladin)).toBe(paladin.stats.defense+paladin.stats.resistance);
  expect(fortifyBonus(paladin,0.5)).toBe(Math.round(paladin.stats.defense/2));
  const knight = build("unit_class_mage","runeknight");
  expect(fireDefense(knight)).toBe(Math.round(knight.stats.magic/4));
  const patient = {...build("unit_monk","warden"),id:"patient",hp:1,column:paladin.column+1};
  const state = {...base,phase:"ally" as const,selectedUnitId:paladin.id,units:[paladin,patient,...base.units.filter(u=>u.faction==="enemy")]};
  expect(startStatuses(state).units[1].hp).toBe(1+Math.round(patient.maxHp*patient.stats.resistance/200));
  expect(useSkill(state,"mend","patient").units[1].hp).toBe(1+paladin.stats.magic);
});

test("shifts start from the visible rank at either boundary, enemy gear defaults off",()=>{
  expect(rules.enemy.enabled).toBe(false);
  const fight = {title:"Boundary",description:"Hold the road.",goal:{type:"defeat_all" as const},
    cast:[{class:"unit_guard" as const,leader:true as const}],ambush:false,guests:[]};
  const enemy = (level:number,shift?:number)=>prepareBattle({...fight,difficulty:level===1?"easy":"boss"},
    "story",1,level,undefined,undefined,shift)!.initialState!.units.find(u=>u.faction==="enemy")!;
  expect(enemy(1,1).level).toBe(2);
  expect(enemy(1,2).level).toBe(3);
  expect(enemy(40,-1).level).toBe(39);
  for(const level of [1,40]){
    expect(enemy(level,0)).toEqual(enemy(level));
    expect(enemy(level).level).toBe(level);
    expect(enemy(level)).not.toHaveProperty("gear");
  }
});

test.each([
  ["sturdy",    [0.75, 0.95, 1.7, 2.7]],
  ["fine",      [1.5, 1.9, 3.4, 5.4]],
  ["superior",  [2.25, 2.85, 5.1, 8.1]],
  ["exquisite", [3, 3.8, 6.8, 10.8]],
  ["master",    [3.75, 4.75, 8.5, 13.5]],
] as const)("%s exact gains before stat rounding at levels 1, 5, 20 and 40", (grade, amounts) => {
  for (const [i, level] of [1, 5, 20, 40].entries()) {
    const points = amounts[i], half = points / 2;
    const gains = (gear: Gear, weapon = "sword") => gearGains(gear, level, weapon);
    const power = { kind: "power" as const, grade };
    expect(gains({ weapon: grade })).toEqual({ attack: expect.closeTo(points, 12) });
    expect(gains({ armor: { grade } })).toEqual({
      defense: expect.closeTo(points, 12), resistance: expect.closeTo(points, 12),
    });
    const defense = { defense: expect.closeTo(half, 12), resistance: expect.closeTo(half, 12) };
    expect(gains({ armor: { grade, element: "ice" } })).toEqual(defense);
    expect(gains({ accessories: [{ kind: "guard", grade }] })).toEqual(defense);
    expect(gains({ accessories: [power] })).toEqual({ attack: expect.closeTo(half, 12) });
    expect(gains({ accessories: [{ kind: "vigor", grade }] })).toEqual({ hp: expect.closeTo(half * 5, 12) });
    expect(gains({ accessories: [{ kind: "swift", grade }] })).toEqual({ speed: expect.closeTo(half / 2, 12) });
    expect(gains({ weapon: grade, accessories: [power] }, "staff")).toEqual({ magic: expect.closeTo(points + half, 12) });
  }
});

test("a Sturdy weapon and Exquisite armor show individual one-decimal gains", () => {
  const unit = field(member("unit_fighter", 6, { weapon: "sturdy", armor: { grade: "exquisite" } }));
  const panel = renderToStaticMarkup(<UnitDetails unit={unit} inspecting />);
  expect(panel).toContain("Sturdy sword · Attack +1.0");
  expect(panel).toContain("Exquisite Fighter&#x27;s mail · Defense +4.0 · Resistance +4.0");
});
