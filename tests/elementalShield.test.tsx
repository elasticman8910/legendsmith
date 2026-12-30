import { priorityAction } from "./priorityAction";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { AttackPanel } from "../components/AttackPanel";
import { AreaHits } from "../components/AreaHits";
import { latestEvent } from "../components/latestEvent";
import { previewArea } from "../src/engine/core/area";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { attackUnitById, hitResult, previewAttack } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { canRaiseShield, raiseShield } from "../src/engine/core/shield";
import { previewSkillById, useItem, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { weaponsById } from "../src/translate/weapons";

const base = prepareBattle("the-proving-ground")!.initialState!;
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const pos = (column: number, row: number) => ({ column, row });

function lab() {
  const state = fieldLineup(base,4,defaultTicks(base),10,{
    unit_guard:["defense","magic"], unit_class_mage:["defense","magic"],
  },["unit_guard:runeknight","unit_class_mage:runeknight"]);
  Object.assign(get(state,"guard"),pos(4,4));
  state.phase = "ally";
  state.selectedUnitId = "guard";
  return state;
}

function defended(id = "enemy_fighter", raise = false) {
  const cast = useSkill(lab(),"elemental_shield","guard");
  const s = endPhase(raise ? raiseShield(cast,"up") : cast);
  const rune = get(s,"guard"), attacker = get(s,id);
  Object.assign(attacker,pos(4,3));
  return { s, rune, attacker };
}

test("a melee strike still lands, burns once and may down both combatants", () => {
  const { s, rune, attacker } = defended();
  const preview = previewAttack(s,attacker.id,rune.id)!;
  expect(preview).toMatchObject({ damage:20, burn:18 });
  const html = renderToStaticMarkup(<AttackPanel selected={attacker} focused={rune} preview={preview} downed />);
  expect(html).toContain("You take 18 back");
  const result = attackUnitById(s,attacker.id,rune.id);
  expect(get(result,rune.id).hp).toBe(rune.hp - 20);
  expect(get(result,rune.id).elementalShield).toBeUndefined();
  expect(get(result,attacker.id).hp).toBe(attacker.hp - 18);
  expect(latestEvent(result)).toContain("Uldreth");
  expect(latestEvent(result)).toContain("18 back");
  attacker.hp = rune.hp = 1;
  const mutual = attackUnitById(s,attacker.id,rune.id);
  expect(get(mutual,rune.id).downed).toBe(true);
  expect(get(mutual,attacker.id).downed).toBe(true);
});

test("the frontal shield still halves melee damage, while Sunder and an unblocked push still work", () => {
  const { s, rune, attacker } = defended("enemy_fighter",true);
  const hit = previewSkillById(s,attacker.id,"sunder",rune.id)!;
  expect(hit.damage).toBe(10);
  expect(get(hit.result,attacker.id).hp).toBe(attacker.hp - 18);
  expect(get(hit.result,rune.id).sunderedUntil).toBe("enemy");
  const bash = defended("enemy_guard");
  const pushed = previewSkillById(bash.s,bash.attacker.id,"guard_bash","guard")!.result;
  expect(get(pushed,"guard")).toMatchObject(pos(4,5));
  expect(get(pushed,bash.attacker.id).hp).toBeLessThan(bash.attacker.hp);
});

test("a thrust strikes both units but only the near shield answers", () => {
  const { s, rune, attacker } = defended();
  Object.assign(attacker,pos(4,2),{weapon:weaponsById.get("lance"),stats:{...attacker.stats,range:2}});
  Object.assign(get(s,"scout"),pos(4,3),{elementalShield:"fire"});
  const result = attackUnitById(s,attacker.id,rune.id);
  expect(get(result,rune.id).hp).toBe(rune.hp - 20);
  expect(get(result,rune.id).elementalShield).toBe("fire");
  expect(get(result,"scout").elementalShield).toBeUndefined();
  expect(get(result,attacker.id).hp).toBe(attacker.hp - (get(s,"scout").stats.magic - attacker.stats.resistance));
  expect(get(result,"scout").hp).toBeLessThan(get(s,"scout").hp);
});

test("an adjacent staff lands both hits, the first triggers Flame Shield", () => {
  const { s, rune, attacker } = defended("enemy_mage");
  Object.assign(attacker,{exactSpeed:2*rune.exactSpeed});
  const preview = previewAttack(s,attacker.id,rune.id)!;
  expect(preview).toMatchObject({damage:26,secondDamage:26});
  const html = renderToStaticMarkup(<AttackPanel selected={attacker} focused={rune} preview={preview} downed />);
  expect(html).toContain("18 back");
  expect(html).toContain("−52 (26 + 26)");
  const result = attackUnitById(s,attacker.id,rune.id);
  expect(get(result,rune.id).hp).toBe(rune.hp - 52);
  expect(get(result,attacker.id).hp).toBe(attacker.hp-18);
  expect(get(result,rune.id).elementalShield).toBeUndefined();
});

test("a physical double burns only on the first hit, using the magic quarter floor", () => {
  const { s, rune, attacker } = defended();
  Object.assign(attacker,{exactSpeed:2*rune.exactSpeed,stats:{...attacker.stats,resistance:99}});
  const result = attackUnitById(s,attacker.id,rune.id);
  expect(get(result,rune.id).hp).toBe(rune.hp - 40);
  expect(get(result,attacker.id).hp).toBe(attacker.hp - 7);
});

test("Silencing Shot hits and silences through a raised Flame Shield", () => {
  const { s, rune, attacker } = defended();
  attacker.skills = [skillsById.get("silencing_shot")!];
  const result = previewSkillById(s,attacker.id,"silencing_shot",rune.id)!.result;
  const hit = get(result,rune.id);
  expect(hit.hp).toBe(rune.hp-17);
  expect(hit.silencePhases).toBe(1);
  expect(hit.elementalShield).toBeUndefined();
});

test("Flame Shield halves the adjacent spell and answers it", () => {
  const { s, rune, attacker } = defended("enemy_mage");
  const preview = previewArea(s,attacker.id,"flame_cross",rune)!;
  expect(preview.hits.find(h => h.hit === rune)).toMatchObject({damage:13,halved:"fire"});
  expect(get(preview.result,rune.id).hp).toBe(rune.hp - 13);
  expect(get(preview.result,rune.id).elementalShield).toBeUndefined();
  expect(get(preview.result,attacker.id).hp).toBeLessThan(attacker.hp);
});

test("friendly fire triggers retaliation too", () => {
  const { s, rune } = defended();
  s.phase = "ally";
  Object.assign(get(s,"fighter"),pos(3,4));
  const result = attackUnitById(s,"fighter",rune.id);
  expect(get(result,"fighter").hp).toBeLessThan(get(s,"fighter").hp);
  expect(get(result,rune.id).hp).toBeLessThan(rune.hp);
});

test("an unspent shield becomes an imbue, carried on both hits of a double", () => {
  const s = lab();
  const cast = useSkill(s,"elemental_shield","guard");
  expect(canRaiseShield(get(cast,"guard"))).toBe(true);
  expect(get(cast,"guard").cooldowns.elemental_shield).toBe(1);
  const next = endPhase(endPhase(raiseShield(cast,"up")));
  const rune = get(next,"guard");
  expect(rune.imbue).toBe("fire");
  expect(rune.elementalShield).toBeUndefined();
  const target = get(next,"enemy_fighter");
  Object.assign(target,pos(4,3));
  Object.assign(rune,{exactSpeed:target.exactSpeed*2});
  const hit = hitResult(rune,target,true);
  expect(hit).toMatchObject({damage:16,secondDamage:16,addedDamage:27,secondAddedDamage:27});
  const preview = previewAttack(next,rune.id,target.id)!;
  const html = renderToStaticMarkup(<AttackPanel selected={rune} focused={target} preview={preview} downed />);
  expect(html).toContain("−86");
  expect(html.match(/16 physical \+ 27 Fire/g)).toHaveLength(2);
  const result = attackUnitById(next,rune.id,target.id);
  expect(get(result,target.id).hp).toBe(target.hp-86);
  expect(get(result,rune.id).imbue).toBeUndefined();
});

test("Flame Cross leaves an imbue alone with or without victims", () => {
  const s = lab();
  s.selectedUnitId = "mage";
  const mage = get(s,"mage");
  Object.assign(mage,pos(4,7),{imbue:"fire"});
  Object.assign(get(s,"enemy_guard"),pos(4,3));
  const empty = previewArea(s,mage.id,"flame_cross",pos(6,7))!;
  expect(get(empty.result,mage.id).imbue).toBe("fire");
  const cast = previewArea(s,mage.id,"flame_cross",pos(4,4))!;
  expect(cast.hits).toHaveLength(2);
  expect(renderToStaticMarkup(<AreaHits preview={cast}/>)).not.toContain("Imbued weapon");
  for (const hit of cast.hits) {
    expect(hit.addedDamage).toBeUndefined();
    expect(get(cast.result,hit.hit.id).hp).toBe(hit.hit.hp-23);
  }
  expect(get(cast.result,mage.id).imbue).toBe("fire");
});

test("imbue survives healing, item use, raising a shield and a second unused shield without stacking", () => {
  const s = lab();
  const user = get(s,"guard");
  user.imbue = "fire";
  user.skills.push(skillsById.get("mend")!);
  const friend = get(s,"fighter");
  Object.assign(friend,pos(5,4),{hp:5,elementalShield:"fire"});
  const heal = useSkill(s,"mend",friend.id);
  const item = useItem(s,"healing_tonic",friend.id);
  for (const result of [heal,item]) {
    expect(get(result,friend.id).hp).toBeGreaterThan(5);
    expect(get(result,friend.id).elementalShield).toBe("fire");
    expect(get(result,user.id).imbue).toBe("fire");
  }
  const next = endPhase(endPhase(raiseShield(useSkill(s,"elemental_shield","guard"),"right")));
  expect(get(next,user.id).imbue).toBe("fire");
  expect(hitResult(get(next,user.id),friend).addedDamage).toBe(14);
});

test("enemy avoids lethal retaliation unless its blow downs the Runeknight", () => {
  const { s, rune, attacker } = defended();
  attacker.hp = 1;
  attacker.skills = [];
  s.units = [attacker,rune,get(s,"scout")];
  expect(get(priorityAction(s),rune.id).hp).toBe(rune.hp);
  rune.hp = 1;
  expect(get(priorityAction(s),rune.id).hp).toBe(0);
});

test.each(["enemy_mage","enemy_fighter"])("%s prefers a safe attack over one that would take damage back", id => {
  const { s, rune, attacker } = defended(id);
  if (id === "enemy_mage") attacker.pinned = true;
  const other = get(s,"scout");
  Object.assign(other,pos(3,3),{stats:{...other.stats,defense:20,resistance:20}});
  s.units = [attacker,rune,other];
  attacker.skills = [];
  expect(get(nextEnemyAction(s),other.id).hp).toBeLessThan(other.hp);
});

test("Sweep is melee, and the enemy avoids a lethal burn even on a multi-target Sweep", () => {
  const { s, rune, attacker } = defended();
  attacker.skills = [skillsById.get("sweep")!];
  Object.assign(get(s,"scout"),pos(3,4));
  const sweep = previewArea(s,attacker.id,"sweep",rune)!;
  expect(get(sweep.result,attacker.id).hp).toBe(attacker.hp - 18);
  expect(sweep.hits).toHaveLength(2);
  attacker.hp = 1;
  const planned = nextEnemyAction(s);
  expect(get(planned,attacker.id).hp).toBe(1);
  expect(get(planned,rune.id).hp).toBe(rune.hp);
});

test("an imbue waits through a halved spell and a bash without changing the push", () => {
  const s = lab();
  const mage = get(s,"mage");
  const target = get(s,"enemy_monk");
  Object.assign(mage,pos(7,5),{imbue:"fire"});
  Object.assign(target,pos(7,3),{elementalShield:"fire"});
  s.selectedUnitId = mage.id;
  const stopped = previewArea(s,mage.id,"flame_cross",target)!;
  expect(stopped.hits).toHaveLength(1);
  expect(get(stopped.result,mage.id).imbue).toBe("fire");
  const guard = get(s,"guard");
  guard.imbue = "fire";
  Object.assign(target,pos(4,3),{elementalShield:undefined});
  s.selectedUnitId = guard.id;
  const result = useSkill(s,"guard_bash",target.id);
  expect(get(result,target.id)).toMatchObject({row:2,hp:target.hp - 8});
  expect(get(result,guard.id).imbue).toBe("fire");
});

test.each(["fire","lightning"] as const)("enemy Mage picks a safe firing distance against %s", element => {
  const {s,rune,attacker}=defended("enemy_mage");
  rune.elementalShield=element;
  attacker.skills=[];
  s.units=[rune,attacker];
  const next=priorityAction(s);
  const mage=get(next,attacker.id);
  expect(get(next,rune.id).hp).toBeLessThan(rune.hp);
  expect(get(next,rune.id).elementalShield).toBe(element);
  expect(mage.hp).toBe(attacker.hp);
  const gap=Math.max(Math.abs(mage.column-rune.column),Math.abs(mage.row-rune.row));
  expect(gap).toBe(element==="fire"?2:1);
});

test("enemy avoids lethal Ice damage back on a physical strike",()=>{
  const {s,rune,attacker}=defended();
  rune.elementalShield="ice";
  attacker.hp=1;
  attacker.skills=[];
  s.units=[rune,attacker];
  const next=nextEnemyAction(s);
  expect(get(next,rune.id).hp).toBe(rune.hp);
  expect(get(next,attacker.id).hp).toBe(1);
});
