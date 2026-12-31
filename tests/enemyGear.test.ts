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

test.each([[4,undefined],[5,"fine"],[11,"fine"],[12,"superior"],[19,"superior"],[20,"master"]] as const)(
  "enemy grades follow rank %i before either shift", (rank,grade)=>{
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
        expect(unit.gear).toEqual({weapon:grade,armor:{grade},accessories:[{kind:"power",grade},{kind:"vigor",grade}]});
        const amount = rules.points[grade]*(1+(rank+shift-1)/rules.growthDivisor);
        expect(unit.gearGains?.defense).toBeCloseTo(amount);
        expect(unit.gearGains?.hp).toBeCloseTo(amount*rules.accessoryFactor*rules.vigorHp);
      }
    }
  });

test("practice opponents also equip gear when enabled",()=>{
  const base = prepareBattle("the-proving-ground")!.initialState!;
  const field = fieldLineup(base,4,["unit_fighter"],20);
  expect(field.units.filter(u=>u.faction==="enemy").map(u=>u.gear?.weapon)).toContain("master");
  expect(field.units[0].gear).toBeUndefined();
});
