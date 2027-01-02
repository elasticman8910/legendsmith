import { expect, test, vi } from "vitest";
import raw from "./fixtures/ridge.json";
import { storySchema, type BattleInstruction } from "../src/story/schema";
import { buildEncounter } from "../src/translate/encounter";
import { scaledBattle } from "../src/translate/fixedBattle";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup } from "../src/translate/standaloneParty";
import rules from "../data/gear.json";

vi.mock("../data/gear.json", async importOriginal => {
  const {default: data} = await importOriginal<{default: typeof rules}>();
  return {default:{...data,enemy:{...data.enemy,enabled:true}}};
});

const encounter = (storySchema.parse(raw).scenes[0].next as BattleInstruction).encounter!;
const source = buildEncounter({...encounter,cast:[encounter.cast[0],{beast:"wolf"},
  {class:"unit_scout",promotion:"unit_scout:beastmaster"},
  {class:"unit_guard",promotion:"unit_guard:outrider"}]},10,4,"gear");

const ranks = [
  [4, undefined, undefined], [5, undefined, undefined], [7, undefined, undefined],
  [8, "sturdy", undefined], [9, "sturdy", "sturdy"], [11, "sturdy", "sturdy"], [12, "sturdy", "sturdy"],
  [13, "fine", "sturdy"], [14, "fine", "fine"], [18, "fine", "fine"],
  [19, "superior", "fine"], [20, "superior", "superior"], [26, "superior", "superior"],
  [27, "exquisite", "superior"], [28, "exquisite", "exquisite"], [35, "exquisite", "exquisite"],
  [36, "master", "exquisite"], [37, "master", "master"], [40, "master", "master"],
] as const;

test.each(ranks)(
  "enemy grades follow rank %i before either shift", (rank,grade,accessory)=>{
    for(const shift of [-2,0,2]){
      const field = scaledBattle(source,rank,4,shift)!;
      expect(field.units.some(u=>u.guest)).toBe(true);
      expect(field.units.some(u=>u.wild)).toBe(true);
      if(rank>=11){
        expect(field.units.some(u=>u.companion?.kind==="horse")).toBe(true);
        expect(field.units.some(u=>u.companion?.kind==="wolf")).toBe(true);
      }
      for(const unit of field.units){
        if(unit.faction==="ally" || !grade){
          expect(unit).not.toHaveProperty("gear");
          continue;
        }
        expect(unit.gear).toEqual({ weapon: grade, armor: { grade }, ...(accessory && {
          accessories: [{ kind: "power", grade: accessory }, { kind: "vigor", grade: accessory }],
        }) });
        const growth = 1 + (Math.min(40, rank + shift) - 1) / rules.growthDivisor;
        expect(unit.gearGains?.defense).toBeCloseTo(rules.points[grade] * growth);
        if (accessory) {
          expect(unit.gearGains?.hp).toBeCloseTo(rules.points[accessory] * growth * rules.accessoryFactor * rules.vigorHp);
        } else expect(unit.gearGains?.hp).toBeUndefined();
      }
    }
  });

test("practice opponents also equip gear when enabled",()=>{
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const field = fieldLineup(base,4,["unit_fighter"],20);
  expect(field.units.filter(u=>u.faction==="enemy").map(u=>u.gear?.weapon)).toContain("superior");
  expect(field.units[0].gear).toBeUndefined();
});

test("zero lag changes all four pieces together", async () => {
  vi.resetModules();
  vi.doMock("../data/gear.json", () => ({ default: { ...rules, enemy: { ...rules.enemy, accessoryLag: 0 } } }));
  const { enemyGear } = await import("../src/translate/gear");
  for (const [rank, grade] of ranks) {
    expect(enemyGear(rank)).toEqual(grade && {
      weapon: grade, armor: { grade }, accessories: [{ kind: "power", grade }, { kind: "vigor", grade }],
    });
  }
});
