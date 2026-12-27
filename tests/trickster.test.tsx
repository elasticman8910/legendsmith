import { expect, test } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { BattleActions } from "../components/BattleActions";
import { HitRow, BurnRow } from "../components/AreaHits";
import { UnitDetails } from "../components/UnitDetails";
import { castArea, previewArea, resolveArea } from "../src/engine/core/area";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnit, previewAttack, hitResult, dealDamage } from "../src/engine/core/combat";
import { beginChannel, channelMarks } from "../src/engine/core/channel";
import { moveLeft } from "../src/engine/core/ice";
import { dragMove, moveUnit, reachableTiles, undoMove } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { useSkill, useItem } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions, weaponsFor } from "../src/translate/promotions";
import { skillsById } from "../src/translate/skillRegistry";
import { fieldLineup, defaultTicks } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const team = defaultTicks(base);
const focus = ["speed", "magic"] as const;
const at = (column: number, row: number) => ({ column, row });
const unit = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const cast = (s: BattleState) => useSkill(s, "ice_illusion", s.selectedUnitId!);
const foe = "enemy_fighter";
const round = (s: BattleState) => endPhase(endPhase(s));

for (const [origin, variant, starting, kept] of [
  ["unit_scout", "unit_scout_attack", "daggers", "stealth"],
  ["unit_class_mage", "unit_mage_speed", "staff", "flame_cross"],
]) {
  const pair = [origin, variant];
  const choices = pair.map(key => key + ":trickster");
  const focuses = { [origin]: focus, [variant]: focus };
  test(origin + " and variant meet both requirements at 10 and keep the starting weapon", () => {
    expect(eligiblePromotions({ promotions: choices }, 9, focuses, base)).toEqual([]);
    expect(eligiblePromotions({ promotions: choices }, 10, focuses, base)).toEqual(choices);
    expect(weaponsFor({}, choices)).toEqual({ [origin]: starting, [variant]: starting });
    const s = fieldLineup(base, 4, pair, 10, focuses, choices);
    const before = fieldLineup(base, 4, pair, 10, focuses);
    expect(s.units.map(u => u.stats)).toEqual(before.units.map(u => u.stats));
    expect(s.units.slice(2)).toEqual(before.units.slice(2));
  });
  test.each(["daggers","staff"])(origin + " with %s", weapon => {
    const weapons = { [origin]: weapon, [variant]: weapon };
    expect(weaponsFor({ weapons }, choices)).toEqual(weapons);
    const s = fieldLineup(base, 4, pair, 10, focuses, choices, weapons);
    for (const u of s.units.slice(0, 2)) {
      expect(u.promotedLetters).toBe("TR");
      expect(u.attackType).toBe(weapon === "staff" ? "magic" : "physical");
      expect(u.stats.range).toBe(weapon === "staff" ? 2 : 1);
      expect(u.skills.map(k => k.id)).toEqual([kept, "ice_illusion"]);
      expect(u.unavailableSkills).toBeUndefined();
    }
  });
}

function lab(weapon = "daggers") {
  const s = fieldLineup(base, 4, team, 10, { unit_scout: focus }, ["unit_scout:trickster"], { unit_scout: weapon });
  s.phase = "ally";
  s.selectedUnitId = "scout";
  Object.assign(unit(s, "scout"), at(2, 5));
  Object.assign(unit(s, foe), at(3, 5), { exactSpeed: 8, hp: 200, maxHp: 200 });
  return s;
}

test("cast after a detour, no Undo through the cast, pass through a foe, undo only the remaining move", () => {
  const path = [at(2,5), at(2,6), at(3,6), at(4,6)];
  const s = cast(dragMove(lab(), path, path[3]));
  const caster = unit(s, "scout");
  expect(caster).toMatchObject({ iced: true, illusion: at(4,6), cooldowns: { ice_illusion: 1 } });
  expect(moveLeft(caster)).toBe(2);
  expect(undoMove(s)).toBe(s);
  expect(moveUnit(s, 7, 6)).toBe(s);
  const moved = moveUnit(s, 4, 5);
  expect(unit(moved, "scout")).toMatchObject(at(4,5));
  expect(undoMove(moved)).toEqual(s);
  const through = cast(lab());
  expect(moveUnit(through,3,5)).toBe(through);
  expect(unit(moveUnit(through,4,5),"scout")).toMatchObject(at(4,5));
});

test.each(["shield", "confronting"])("the second move stops at %s", stance => {
  const s = cast(lab());
  Object.assign(unit(s,"enemy_guard"), at(4,4), { facing: "down", [stance]: { holding: true, priorFacing: "down" } });
  const path = [at(2,5), at(3,5), at(4,5), at(5,5)];
  expect(dragMove(s, path, path[3])).toBe(s);
  expect(unit(dragMove(s, path.slice(0,3), path[2]), "scout")).toMatchObject(at(4,5));
});

test("only an ordinary attack remains, before or after moving, and the cast cools down", () => {
  const s = cast(lab());
  const user = unit(s,"scout");
  user.slots = ["healing_tonic", null];
  user.hp--;
  expect(useItem(s, "healing_tonic","scout")).toBe(s);
  expect(useSkill(s,"stealth","scout")).toBe(s);
  expect(cast(s)).toBe(s);
  expect(user.stealth).toBeUndefined();
  const attack = attackUnit(s,foe);
  expect(unit(attack,"scout").iced).toBeUndefined();
  expect(unit(moveUnit(attack,4,5),"scout")).toMatchObject({ ...at(4,5), hasActed:true });
  expect(unit(attackUnit(moveUnit(s,4,5),foe),"scout").hasActed).toBe(true);
  const next = selectUnit(round(s),"scout");
  expect(unit(next,"scout").iced).toBeUndefined();
  expect(unit(next,"scout").illusion).toBeUndefined();
  expect(cast(next)).toBe(next);
  const ready = selectUnit(round(next),"scout");
  expect(cast(ready)).not.toBe(ready);
});

test.each([false,true])("iced daggers split each hit, with Stealth %s and a frontal shield", stealth => {
  const s = lab();
  if (stealth) unit(s,"scout").stealth = { hidden:false, bonus:.5 };
  const target = unit(s,foe);
  target.shield = { fraction:.5, priorFacing:"left" };
  target.facing = "left";
  const ready = cast(s);
  const hit = previewAttack(ready,"scout",foe)!;
  const magic = stealth ? 14 : 9;
  // Speed 15.75 against 8 gives 0.96875 strength. 17.4375 rounds to 17, then half rounds to 9 before Stealth.
  const secondMagic = stealth ? 14 : 9;
  const physical = stealth ? 12 : 8;
  expect(hit).toMatchObject({ damage:physical, secondDamage:physical, iceDamage:magic, secondIceDamage:secondMagic });
  const html = renderToStaticMarkup(<HitRow preview={hit} rule="downed" />);
  expect(html).toContain(physical + " physical + " + magic + " magic");
  const result = unit(attackUnit(ready,foe),foe);
  expect(html).toContain(physical + " physical + " + secondMagic + " magic");
  expect(result.hp).toBe(200 - 2 * physical - magic - secondMagic);
  expect(result.chill).toBeUndefined();
});

test.each([[0,false,2],[1,false,3],[2,false,3],[0,true,2]] as const)("iced staff on %i stacks, shield %s", (stacks, shield, expected) => {
  const s = cast(lab("staff"));
  Object.assign(unit(s,foe), { chill: stacks, elementalShield:shield ? "fire" : undefined });
  const hit = previewAttack(s,"scout",foe)!;
  expect(hit.chillHits).toBe(2);
  expect(hit.damage).toBe(18);
  const html = renderToStaticMarkup(<HitRow preview={hit} rule="downed" />);
  expect(html.match(/\+1 Chill/g)).toHaveLength(hit.chillHits!);
  expect(html).toContain(["","Chilled","Frostbound","Frozen"][expected]);
  expect(unit(attackUnit(s,foe),foe).chill).toBe(expected);
});

test("a lone staff hit through Flame Shield adds chill, and a spent action cannot cast", () => {
  const s = lab("staff");
  Object.assign(unit(s,foe), { elementalShield:"fire", exactSpeed:30, chill:1 });
  const hit = previewAttack(cast(s),"scout",foe)!;
  expect(hit.damage).toBe(18);
  expect(hit.chillHits).toBe(1);
  expect(unit(attackUnit(cast(s),foe),foe).chill).toBe(2);
  const afterAttack = attackUnit(s,foe);
  expect(afterAttack.selectedUnitId).toBe("scout");
  expect(cast(afterAttack)).toBe(afterAttack);
});

test("iced dagger magic is still melee for Elemental Shield", () => {
  const s = lab();
  Object.assign(unit(s,foe), { elementalShield:"fire", exactSpeed:30 });
  const ready = cast(s);
  const hit = previewAttack(ready,"scout",foe)!;
  expect(hit).toMatchObject({ damage:16, iceDamage:9, burn:16 });
  const result = attackUnit(ready,foe);
  expect(unit(result,foe).hp).toBe(175);
  expect(unit(result,"scout").hp).toBe(unit(s,"scout").hp - 16);
});

test("Frostbound can attack and guard. Frozen can do neither and has no usable buttons", () => {
  const s = lab();
  s.selectedUnitId = "guard";
  const guard = unit(s,"guard");
  Object.assign(guard, at(4,5), { chill: 2 });
  expect(reachableTiles(s,guard.id)).toEqual([]);
  expect(unit(raiseShield(s,"up"),"guard").shield).toBeDefined();
  expect(attackUnit(s,foe)).not.toBe(s);
  expect(unit(waitUnit(s),"guard").chill).toBeUndefined();
  guard.chill = 3;
  expect(attackUnit(s,foe)).toBe(s);
  expect(raiseShield(s,"up")).toBe(s);
  expect(useSkill(s,"guard_bash",foe)).toBe(s);
  expect(waitUnit(s)).toBe(s);
  expect(renderToStaticMarkup(<UnitDetails unit={guard} inspecting={false}/>)).toContain("Frozen · Cannot move or act");
  const buttons = renderToStaticMarkup(<BattleActions state={s} selected={guard} sheet={false}
    canAttack={false} setFocus={()=>{}} apply={()=>{}}/>);
  expect(buttons.match(/disabled/g)).toHaveLength(5);
  expect(unit(endPhase(s),"guard").chill).toBeUndefined();
});

test("Frozen counts at phase end and never prevents a caster's deadline", () => {
  const s = fieldLineup(base,4,team,10,{},team);
  s.units = [unit(s,"mage"),unit(s,foe)];
  Object.assign(unit(s,foe), at(5,5), { chill: 3, exactSpeed: 10 });
  Object.assign(unit(s,"mage"), at(5,7));
  s.phase = "ally";
  s.selectedUnitId = "mage";
  const pending = round(beginChannel(s,"mage","archmage_firestorm",{kind:"area",centre:at(5,5)}));
  expect(channelMarks(pending)[0].turns).toBe(3);
  unit(pending,"mage").chill = 3;
  expect(endPhase(pending).log.at(-1)).toMatchObject({type:"cast",released:true});
});

for (const skillId of ["flame_cross","archmage_firestorm","firestorm","spellstrike"]) {
  test.each([1,2,3])(skillId + " melts %i stacks before landing, including on an ally", stacks => {
    const s = lab("staff");
    const caster = unit(s,"scout"), target = unit(s,foe);
    const skill = skillsById.get(skillId)!;
    const normal = resolveArea(s,caster,skill,target,true).hits.find(h => h.hit.id === foe)!;
    target.chill = stacks;
    target.faction = "ally";
    const result = resolveArea(s,caster,skill,target,true);
    const hit = result.hits.find(h => h.hit.id === foe)!;
    expect(hit.damage).toBe(Math.round(normal.damage*(1+stacks/2)));
    expect(unit(result.result,foe).chill).toBeUndefined();
    expect(renderToStaticMarkup(<HitRow preview={hit} rule="downed"/>)).toContain("Melt +" + (50*stacks) + "%");
  });
}

test.each([1,2,3])("retaliation and Imbued weapon each melt %i stacks once", stacks => {
  const s = lab();
  const user = unit(s,"scout"), target = unit(s,foe);
  user.chill = stacks;
  user.imbue = "fire";
  target.chill = stacks;
  target.elementalShield = "fire";
  // A Frozen unit cannot initiate. Test the impact for that stack count directly.
  const hit = hitResult(user,target,true);
  expect(hit.burn).toBe(Math.round(16*(1+stacks/2)));
  expect(hit.addedDamage).toBe(Math.round(Math.round(18*(1.5+stacks/2))/2));
  expect(renderToStaticMarkup(<BurnRow hits={[hit]} rule="downed" user={user}/>)).toContain("Melt +" + stacks*50 + "%");
  const result = dealDamage(s,user.id,target.id,hit);
  expect(unit(result,user.id).chill).toBeUndefined();
  expect(unit(result,target.id).chill).toBeUndefined();
});

test("two retaliating shields only spend the attacker's stacks once", () => {
  const s = lab();
  const attacker = unit(s,"fighter");
  Object.assign(attacker, at(3,6), { chill:1 });
  s.selectedUnitId = attacker.id;
  Object.assign(unit(s,foe), { elementalShield:"fire" });
  Object.assign(unit(s,"enemy_guard"), at(4,5), { elementalShield:"fire" });
  const { hits, result } = previewArea(s,attacker.id,"sweep",at(3,5))!;
  const burns = hits.filter(h => h.burn);
  expect(burns.map(h => h.burnMelt)).toEqual([50,undefined]);
  expect(burns.map(h => h.burn)).toEqual([24,16]);
  expect(unit(result,attacker.id).chill).toBeUndefined();
});

test("Flame Shield halves Fire after Melt", () => {
  const s = lab();
  const mage = unit(s,"mage");
  Object.assign(mage, at(4,5));
  s.selectedUnitId = mage.id;
  Object.assign(unit(s,foe), { chill: 2, elementalShield:"fire" });
  const preview = previewArea(s,mage.id,"flame_cross",at(3,5))!;
  expect(preview.hits.find(h=>h.hit.id===foe)).toMatchObject({ halved:"fire",melt:100,damage:mage.stats.magic-unit(s,foe).stats.resistance });
  expect(unit(castArea(s,mage.id,"flame_cross",at(3,5)),foe).chill).toBeUndefined();
});
