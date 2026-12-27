import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ShieldChoice, WardChoice } from "../components/Shield";
import { allyDoubleTap, autoRuneChoice, shieldTap } from "../components/gridTap";
import { endPhase, waitUnit, type BattleUnit } from "../src/engine/core/battleState";
import { attackUnit, effectiveDefense } from "../src/engine/core/combat";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { cleanse } from "../src/engine/core/purify";
import { canChill, canChooseRune } from "../src/engine/core/runes";
import { canRaiseShield, chooseRune, hasWaitChoice } from "../src/engine/core/shield";
import { previewSkillById, useSkill } from "../src/engine/core/skills";
import { silence } from "../src/engine/core/status";
import { prepareBattle } from "../src/translate/prepareBattle";
import { weaponsFor } from "../src/translate/promotions";
import { gearReason, skillsById } from "../src/translate/skillRegistry";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const roles = ["unit_guard:runeknight", "unit_class_mage:runeknight"];
const shield = "elemental_shield";
function lab(id = "guard", level = 20, weapons = {}) {
  const s = fieldLineup(base,4,defaultTicks(base),level,
    {unit_guard:["defense","magic"], unit_class_mage:["magic","defense"]},roles,weapons);
  s.phase = "ally";
  s.selectedUnitId = id;
  const actor = s.units.find(u => u.id === id)!;
  const foe = s.units.find(u => u.id === "enemy_guard")!;
  Object.assign(actor,{column:4,row:5});
  Object.assign(foe,{column:4,row:3});
  return {s,actor,foe};
}

test("a legacy lineup keeps both starting weapons and adds the shield to both", () => {
  const weapons = weaponsFor({promotions:roles},roles);
  expect(weapons).toEqual({unit_guard:"sword",unit_class_mage:"staff"});
  expect(gearReason(skillsById.get(shield)!)).toBe("Needs the shield");
  expect(gearReason(skillsById.get(shield)!,undefined,["shield"])).toBeUndefined();
  const alternate = {unit_guard:"staff",unit_class_mage:"sword"};
  expect(weaponsFor({weapons:alternate},roles)).toEqual(alternate);
  for (const choice of [weapons,alternate]) {
    for (const id of ["guard","mage"]) {
      const {actor} = lab(id,20,choice);
      const weapon = choice[id === "guard" ? "unit_guard" : "unit_class_mage"];
      expect(actor.equipment).toEqual(["shield"]);
      expect(actor.weapon?.id).toBe(weapon);
      expect(actor.stats).toMatchObject(weapon === "sword" ? {move:3,range:1} : {move:2,range:2});
      expect(actor.attackType).toBe(weapon === "sword" ? "physical" : "magic");
      expect(actor.skills.map(s=>s.id)).toEqual(id === "guard"
        ? ["guard_bash","raise_shield",shield,"rune_mastery"] : ["flame_cross",shield,"rune_mastery"]);
    }
  }
});

test("before mastery only Flame is available, and there is no rune", () => {
  const {s,actor} = lab("mage",15);
  expect(actor.rune).toBeUndefined();
  expect(actor.skills.find(s=>s.id===shield)?.description).toContain("Raise a Flame Shield");
  expect(lab("mage",16).actor.skills.find(s=>s.id===shield)?.description).toContain("Raise an elemental shield.");
  expect(hasWaitChoice(actor)).toBe(false);
  expect(useSkill(s,shield,actor.id,"ice")).toBe(s);
  const cast = useSkill(s,shield,actor.id);
  expect(cast.units[3].elementalShield).toBe("fire");
  expect(cast.units[3].rune).toBeUndefined();
  expect(lab("mage",16).actor.rune).toBe("fire");
});

test("Fire is own Defense before the best bonus and Sunder, None turns it off", () => {
  const {s,actor} = lab();
  expect(actor.rune).toBe("fire");
  expect(effectiveDefense(actor)).toBe(actor.stats.defense + 10);
  actor.fortifyBonus = 6;
  expect(effectiveDefense(actor)).toBe(actor.stats.defense + 16);
  actor.aegis = 13;
  actor.sunderedUntil = "enemy";
  expect(effectiveDefense(actor)).toBe(Math.round((actor.stats.defense + 23) / 2));
  expect(effectiveDefense(chooseRune(s,"none").units[1])).toBe(Math.round((actor.stats.defense+13)/2));
});

test("Ice prevents new chill and Pin without removing old effects or passing Confront", () => {
  const {s,actor,foe} = lab();
  actor.chill = 1;
  actor.pinned = true;
  const ice = chooseRune(s,"ice").units[1];
  expect(ice).toMatchObject({chill:1,pinned:true});
  delete actor.chill;
  delete actor.pinned;
  actor.rune = "ice";
  Object.assign(foe, {column:5,row:4});
  expect(moveUnit(s,4,3).units[1].row).toBe(3);
  foe.confronting = {priorFacing:"down"};
  expect(canChill(actor)).toBe(false);
  expect(moveUnit(s,4,3)).toBe(s);
  expect(moveUnit(s,4,4).units[1].row).toBe(4);
  foe.column = 4;
  s.phase = "enemy";
  foe.skills = [skillsById.get("pin")!];
  const struck = previewSkillById(s,foe.id,"pin",actor.id)!.result.units[1];
  expect(struck.hp).toBeLessThan(actor.hp);
  expect(struck.pinned).toBeUndefined();
  actor.rune = "none";
  expect(previewSkillById(s,foe.id,"pin",actor.id)!.result.units[1].pinned).toBe(true);
});

test("Lightning prevents new Silence and does not cure an existing Silence", () => {
  const {s,actor,foe} = lab();
  const silenced = silence(s,foe.id,actor.id);
  expect(chooseRune(silenced,"lightning").units[1].silencePhases).toBe(2);
  expect(silence(chooseRune(s,"lightning"),foe.id,actor.id).units[1].silencePhases).toBeUndefined();
});

test.each(["fire","ice","lightning"] as const)("casting %s sets the rune and closes the rune row", element => {
  const {s,actor} = lab();
  const guard = useSkill(s,shield,actor.id,element).units[1];
  expect(guard).toMatchObject({rune:element,elementalShield:element});
  expect(canChooseRune(guard)).toBe(false);
  expect(canRaiseShield(guard)).toBe(true);
  expect(card(guard)).not.toContain("rune-row");
  const cleared = cleanse({...guard,imbue:"fire"},"helpful");
  expect(cleared.rune).toBe(element);
  expect(cleared.imbue).toBeUndefined();
  expect(cleared.elementalShield).toBeUndefined();
  const mage = useSkill(lab("mage").s,shield,"mage",element).units[3];
  expect(hasWaitChoice(mage)).toBe(false);
});

const noop = () => {};
function card(unit: BattleUnit) {
  return renderToStaticMarkup(<ShieldChoice unit={unit} wait={noop} aim={noop} cancel={noop}/>);
}
test.each(["guard","mage"])("%s opens the rune row on wait, double tap and last action", id => {
  const {s,actor,foe} = lab(id);
  expect(hasWaitChoice(actor)).toBe(true);
  expect(allyDoubleTap(s,actor)?.focus?.kind).toBe("wait");
  expect(card(actor).includes("Raise Shield")).toBe(id==="guard");
  expect(card(actor)).toContain("rune-row");
  const moved = moveUnit(s,4,4);
  const next = attackUnit(moved,foe.id);
  expect(autoRuneChoice(moved,next)).toEqual({kind:"wait",id});
  const spent = next.units.find(u=>u.id===id)!;
  expect(card(spent)).not.toContain("Raise Shield");
  const waited = waitUnit(chooseRune(next,"lightning"));
  expect(waited.units.find(u=>u.id===id)?.rune).toBe("lightning");
  expect(undoMove(waited).units.find(u=>u.id===id)).toMatchObject({rune:"fire",hasAttacked:true,hasMoved:true});
  expect(endPhase(next).units.find(u=>u.id===id)?.rune).toBe("fire");
});

test("a pending rune only changes on direction confirmation, Undo restores both", () => {
  const {s,actor} = lab();
  const tap = {column:4,row:4,time:200};
  const first = shieldTap(s,actor,"down",null,tap,false,"ice")!;
  expect(first.state).toBe(s);
  expect(first.focus?.rune).toBe("ice");
  const confirmed = shieldTap(s,actor,"up",tap,{...tap,time:330},false,"ice")!.state;
  expect(confirmed.units[1]).toMatchObject({rune:"ice",hasActed:true,shield:{fraction:.5}});
  expect(undoMove(confirmed).units[1]).toMatchObject({rune:"fire",hasActed:false});
  const html = renderToStaticMarkup(<WardChoice cancel={noop} choose={noop}/>);
  for (const name of ["Flame Shield","Ice Shield","Lightning Shield","Cancel"]) expect(html).toContain(name);
});

test("running out of actions on a move opens a rune card, an available cast leaves it closed", () => {
  const {s,actor} = lab("mage");
  expect(autoRuneChoice(s,moveUnit(s,3,5))).toBeNull();
  actor.silencePhases=1;
  actor.slots=[null,null];
  const exhausted = moveUnit(s,3,5);
  expect(autoRuneChoice(s,exhausted)).toEqual({kind:"wait",id:actor.id});
});
