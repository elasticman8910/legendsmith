import { expect, test } from "vitest";
import { latestEvent } from "../components/latestEvent";
import { previewArea } from "../src/engine/core/area";
import { endPhase, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { beginChannel, releasePreview } from "../src/engine/core/channel";
import { attackUnit, hitResult, previewAttack, skillImpact } from "../src/engine/core/combat";
import type { Element } from "../src/engine/core/creatures";
import { moveLeft } from "../src/engine/core/ice";
import { cleanse } from "../src/engine/core/purify";
import { useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const get = (s:BattleState,id:string) => s.units.find(u=>u.id===id)!;
const magic = {type:"damage", magic:true, power:0} as const;
const wards = ["fire","ice","lightning"] as const;
function lab(ward?: Element, staff = false) {
  const s = fieldLineup(base,4,defaultTicks(base),20,{unit_guard:["magic","defense"]},
    ["unit_guard:runeknight"],{unit_guard:staff?"staff":"sword"});
  const user = get(s,"guard"), target = get(s,"enemy_fighter");
  s.phase = "ally";
  s.selectedUnitId = user.id;
  Object.assign(user,{column:4,row:5,exactSpeed:10});
  Object.assign(target,{column:4,row:4,elementalShield:ward,exactSpeed:10});
  Object.assign(target.stats,{defense:14,resistance:14,magic:41});
  return {s,user,target};
}

for (const ward of wards) {
  test.each([
    ["sword",1,22], ["shot",1,25], ["shot",2,25], ["staff",1,27], ["staff",2,27],
  ] as const)(ward + " shield vs %s at distance %i", (attack, steps, damage) => {
    const {s,user,target} = lab(ward,attack==="staff");
    target.row = user.row - steps;
    const answered = ward==="fire" ? steps===1 : ward==="ice" ? attack!=="staff" : steps===2;
    user.skills.push(skillsById.get("aimed_shot")!);
    const result = attack==="shot" ? useSkill(s,"aimed_shot",target.id) : attackUnit(s,target.id);
    const after = get(result,user.id);
    expect(get(result,target.id).hp).toBe(target.hp-damage);
    expect(get(result,target.id).elementalShield).toBe(answered?undefined:ward);
    expect(after.chill).toBe(answered && ward==="ice" ? 1 : undefined);
    expect(after.dazzled).toBe(answered && ward==="lightning" ? 2 : undefined);
    expect(after.hp).toBe(user.hp-(answered?27:0));
    if (answered) {
      expect(latestEvent(result)).toContain("27 back");
      if (ward!=="fire") expect(latestEvent(result)).toContain(ward==="ice" ? "Chilled" : "Dazzled");
    }
  });
}

test.each(wards)("a diagonal is near for %s", ward => {
  const {user,target} = lab(ward);
  target.column++;
  expect(hitResult(user,target).answered).toBe(ward==="lightning" ? undefined : ward);
  expect(skillImpact(user,target,magic).answered).toBe(ward==="fire" ? ward : undefined);
});

test.each(wards)("sword Spellstrike tests the Fire before the sword against %s", ward => {
  const {s,user,target} = lab(ward);
  target.row = 2;
  // The charging unit is a sword Battlemage, without a rune choice on finish.
  delete user.rune;
  user.skills = [skillsById.get("spellstrike")!];
  const cast = previewArea(s,user.id,"spellstrike",target)!;
  expect(cast.hits[0]).toMatchObject({damage:ward==="fire"?14:27,secondDamage:22});
  expect(cast.result.log.find(e=>e.type==="cast")!.hits.map(h=>h.answered)).toEqual(ward==="lightning"?[ward,undefined]:[undefined,ward]);
  expect(get(cast.result,target.id).elementalShield).toBeUndefined();
  const after = get(cast.result,user.id);
  expect(after.hp).toBe(user.hp-27);
  expect(after.chill).toBe(ward==="ice"?1:undefined);
  expect(after.dazzled).toBe(ward==="lightning"?1:undefined);
});

test.each(wards)("resistance to matching %s only, including the answering hit", element => {
  const {user,target} = lab(element);
  for (const incoming of wards) {
    const hit = skillImpact(user,target,magic,target,"ranged",incoming);
    expect(hit.damage).toBe(element===incoming?14:27);
    expect(hit.answered).toBe(element==="fire"?element:undefined);
  }
  user.stats.magic=1;
  expect(skillImpact(user,target,magic,target,"ranged",element).damage).toBe(1);
});

test.each(wards)("%s sword imbue adds a separate scaled hit with the staff effect", element => {
  const {s,user,target} = lab();
  user.imbue=element;
  Object.assign(user,{exactSpeed:15});
  const first = element==="fire" ? 41 : 27, second = element==="fire" ? 21 : 14;
  expect(previewAttack(s,user.id,target.id)).toMatchObject({damage:22,addedDamage:first,secondDamage:11,secondAddedDamage:second});
  const after = attackUnit(s,target.id);
  expect(get(after,target.id).hp).toBe(target.hp-33-first-second);
  expect(latestEvent(after)).toContain("22 + " + first + " " + element[0].toUpperCase() + element.slice(1) + " and 11 + " + second);
  expect(get(after,target.id).chill).toBe(element==="ice"?2:undefined);
  expect(get(after,target.id).dazzled).toBe(element==="lightning"?1:undefined);
  expect(get(after,user.id).imbue).toBeUndefined();
  target.elementalShield=element;
  expect(hitResult(user,target,true)).toMatchObject({damage:22,addedDamage:Math.round(first/2),secondDamage:11,
    secondAddedDamage:element==="lightning"?7:second});
});

test.each(wards)("%s staff changes both hits and gives the staff effect", element => {
  const {s,user,target} = lab(undefined,true);
  user.imbue=element;
  Object.assign(user,{exactSpeed:20});
  const amount = element==="fire"?41:27;
  const preview = previewAttack(s,user.id,target.id)!;
  expect(preview).toMatchObject({damage:amount,secondDamage:amount});
  expect(preview.addedDamage).toBeUndefined();
  const after = get(attackUnit(s,target.id),target.id);
  expect(after.chill).toBe(element==="ice"?2:undefined);
  expect(after.dazzled).toBe(element==="lightning"?1:undefined);
  target.elementalShield=element;
  expect(hitResult(user,target,true)).toMatchObject({damage:Math.round(amount/2),
    secondDamage:element==="fire"?41:14});
});

test.each(["ice","lightning"] as const)("%s response survives just the attacker's current turn", ward => {
  const {s,user,target} = lab(ward,ward==="lightning");
  if (ward==="lightning") target.row=3;
  user.chill=1;
  const hit=attackUnit(s,target.id);
  const now=get(hit,user.id);
  expect(now.chill).toBe(ward==="ice"?2:1);
  expect(moveLeft(now)).toBe(ward==="ice"?0:1);
  expect(now.dazzled).toBe(ward==="lightning"?2:undefined);
  const next=endPhase(endPhase(waitUnit(hit)));
  const retained=get(next,user.id);
  expect(retained.chill).toBe(ward==="ice"?1:undefined);
  expect(retained.dazzled).toBe(ward==="lightning"?1:undefined);
  const clean=cleanse(now,"harmful");
  expect([clean.chill,clean.shieldChill,clean.dazzled]).toEqual([undefined,undefined,undefined]);
  const expired=get(endPhase(next),user.id);
  expect(expired.chill).toBeUndefined();
  expect(expired.dazzled).toBeUndefined();
});

test.each(["fire","lightning"] as const)("Firestorm outside the caster's phase gets one turn of %s", ward => {
  const {s,user,target} = lab(ward,true);
  user.skills.push(skillsById.get("archmage_firestorm")!);
  target.row=2;
  const cast=beginChannel(s,user.id,"archmage_firestorm",{kind:"unit",unitId:target.id});
  const enemy=endPhase(cast);
  get(enemy,target.id).elementalShield=ward;
  if (ward==="fire") get(enemy,user.id).row=3;
  const plan=releasePreview(enemy,get(enemy,user.id))!;
  expect(plan.hits.find(h=>h.hit.id===target.id)?.answered).toBe(ward);
  const result=plan.result;
  const caster=get(result,user.id);
  expect(caster.chill).toBeUndefined();
  expect(caster.dazzled).toBe(ward==="lightning"?1:undefined);
  expect(caster.shieldChill).toBeUndefined();
  const expired=get(endPhase(endPhase(result)),user.id);
  expect([expired.chill,expired.dazzled]).toEqual([undefined,undefined]);
});

test.each(wards)("a %s creature is immune to the answer but spends the shield", element => {
  const {s,user,target} = lab(element,element!=="ice");
  if (element==="lightning") target.row=3;
  // A physical fixture exercises Ice immunity to the answer.
  user.creature={element,ownerId:"mage",leash:3};
  const next=attackUnit(s,target.id);
  expect(get(next,target.id).elementalShield).toBeUndefined();
  const after=get(next,user.id);
  expect([after.hp,after.chill,after.dazzled]).toEqual([user.hp,undefined,undefined]);
});

test("Lightning back Conducts at range, can down, never triggers another shield", () => {
  const {s,user,target}=lab("lightning",true);
  target.row=3;
  user.elementalShield="ice";
  Object.assign(get(s,"scout"),{column:5,row:5});
  user.chill=1;
  const result=attackUnit(s,target.id);
  expect(get(result,"scout").chill).toBe(1);
  expect(get(result,user.id)).toMatchObject({hp:user.hp-27,elementalShield:"ice",dazzled:2,chill:1});
  expect(get(result,target.id).chill).toBeUndefined();
  user.hp=1;
  user.imbue="ice";
  const down=get(attackUnit(s,target.id),user.id);
  expect(down.downed).toBe(true);
  expect(down.imbue).toBeUndefined();
});

test("an ally's Fire melts the retained shield chill before completion", () => {
  const {s,user,target}=lab("ice");
  const chilled=attackUnit(s,target.id);
  const mage=get(chilled,"mage");
  Object.assign(mage,{column:4,row:7});
  const cast=previewArea({...chilled,selectedUnitId:mage.id},mage.id,"flame_cross",user)!;
  expect(get(cast.result,user.id).chill).toBeUndefined();
  expect(get(cast.result,user.id).shieldChill).toBeUndefined();
});

test("a Flame Shield left up after distant magic becomes an imbue that persists until replaced", () => {
  const {s,user,target}=lab();
  user.imbue="lightning";
  let state=endPhase(useSkill(s,"elemental_shield",user.id,"fire"));
  const mage=get(state,"enemy_mage");
  Object.assign(mage,{column:4,row:3});
  get(state,target.id).column=3;
  state=previewArea(state,mage.id,"flame_cross",user)!.result;
  expect(get(state,user.id).elementalShield).toBe("fire");
  for (let i=0;i<5;i++) state=endPhase(state);
  expect(get(state,user.id).imbue).toBe("fire");
  state=useSkill({...state,selectedUnitId:user.id},"elemental_shield",user.id,"ice");
  expect(get(endPhase(endPhase(state)),user.id).imbue).toBe("ice");
});

test("an immune imbued staff hit spends the imbue but leaves the shield in place", () => {
  const {s,user,target} = lab("ice",true);
  user.imbue = "ice";
  target.creature = {ownerId:"enemy_mage",element:"ice",leash:3};
  const result = attackUnit(s,target.id);
  expect(get(result,target.id)).toMatchObject({hp:target.hp,elementalShield:"ice"});
  expect(get(result,user.id).imbue).toBeUndefined();
  expect(get(result,user.id).chill).toBeUndefined();
});

test("removing an answered Lightning Shield on a double prevents a second reply", () => {
  const {s,user,target} = lab("lightning",true);
  target.row=3;
  Object.assign(user,{exactSpeed:20,imbue:"lightning"});
  const result=attackUnit(s,target.id);
  expect(get(result,target.id)).toMatchObject({hp:target.hp-14-27,dazzled:1});
  expect(get(result,target.id).elementalShield).toBeUndefined();
  expect(get(result,user.id)).toMatchObject({hp:user.hp-27,dazzled:2});
});

test("the Ice rune prevents a stack even when the Ice hit deals damage", () => {
  const {s,user,target} = lab("ice",true);
  target.rune="ice";
  user.imbue="ice";
  const result=attackUnit(s,target.id);
  expect(get(result,target.id).hp).toBe(target.hp-14);
  expect(get(result,target.id).chill).toBeUndefined();
  expect(get(result,user.id).chill).toBeUndefined();
  expect(latestEvent(result)).toContain("Blocked by rune");
});

test("a real Fire creature halves its matching spell attack without spending Flame Shield", () => {
  const {s,user,target} = lab("fire",true);
  target.row=3;
  user.creature={element:"fire",ownerId:"mage",leash:3};
  const owner=get(s,"mage");
  const result=attackUnit(s,target.id);
  expect(get(result,target.id)).toMatchObject({hp:target.hp-Math.round((owner.stats.magic-14)/2),elementalShield:"fire"});
  expect(get(result,user.id).hp).toBe(user.hp);
});

test("Ice answers a physical strike with damage and extends existing Dazzled", () => {
  const {s,user,target} = lab("ice");
  user.dazzled = 1;
  user.iced = true;
  const preview = previewAttack(s,user.id,target.id)!;
  expect(preview).toMatchObject({ damage:22, iceDamage:7, burn:27, backExtendsDazzle:true });
  const result = attackUnit(s,target.id);
  expect(get(result,user.id)).toMatchObject({hp:user.hp-27,dazzled:2,chill:1});
  expect(get(result,target.id).chill).toBeUndefined();
});

test.each(wards)("an immune target still takes the physical hit of a %s sword", element => {
  const {s,user,target}=lab();
  user.imbue=element;
  target.creature={element,ownerId:"enemy_mage",leash:3};
  const result=attackUnit(s,target.id);
  const victim=get(result,target.id);
  expect(victim.hp).toBe(target.hp-22);
  expect([victim.chill,victim.dazzled,get(result,user.id).imbue]).toEqual([undefined,undefined,undefined]);
});

test("Fire's sword bonus adds to Melt on the first elemental part only", () => {
  const {s,user,target}=lab();
  user.imbue="fire";
  Object.assign(user,{exactSpeed:20});
  target.chill=1;
  expect(previewAttack(s,user.id,target.id)).toMatchObject({damage:22,addedDamage:54,secondDamage:22,secondAddedDamage:41});
  expect(get(attackUnit(s,target.id),target.id).chill).toBeUndefined();
});

test.each([1,2])("a creature at distance %i takes any answer instead of its owner", steps => {
  const {s,user,target}=lab("fire",true);
  target.row=user.row-steps;
  user.creature={element:"ice",ownerId:"mage",leash:3};
  const result=attackUnit(s,target.id);
  expect(get(result,user.id).hp).toBe(user.hp-(steps===1 ? 27 : 0));
  expect(get(result,target.id).elementalShield).toBe(steps===1 ? undefined : "fire");
  expect(get(result,"mage").hp).toBe(get(s,"mage").hp);
});
