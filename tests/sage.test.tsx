import { AttackPanel } from "../components/AttackPanel";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { actionTap, confirmAction, type ActionFocus } from "../components/actionTap";
import { DispelPanel, SkillList } from "../components/BattleSkills";
import { latestEvent } from "../components/latestEvent";
import { endPhase, selectUnit, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { channelMarks } from "../src/engine/core/channel";
import { attackUnit, previewAttack } from "../src/engine/core/combat";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { dispelTargets, previewDispel, skillStatus, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions } from "../src/translate/promotions";
import { skillsById } from "../src/translate/skillRegistry";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const pair = ["magic", "resistance"] as const;
const skill = skillsById.get("dispel")!;
const at = (column: number, row = 5) => ({ column, row });
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const aim: ActionFocus = { kind: "skill", id: null, actionId: "dispel" };
const enemy = "enemy_scout";

function battle() {
  const s = fieldLineup(base, 4, defaultTicks(base), 10, { unit_class_mage: pair }, ["unit_class_mage:sage"]);
  s.phase = "ally";
  s.selectedUnitId = "mage";
  Object.assign(get(s,"mage"), at(4));
  Object.assign(get(s,"fighter"), at(5));
  Object.assign(get(s,enemy), at(6));
  return s;
}

test.each([
  ["unit_class_mage", "flame_cross"], ["unit_mage_speed", "flame_cross"],
  ["unit_acolyte", "mend"], ["unit_acolyte_magic", "mend"],
])("%s qualifies at level 10, keeps its staff and gains only Dispel", (id, starter) => {
  const saved = { promotions: [id + ":sage"] };
  const focus = { [id]: pair };
  expect(eligiblePromotions(saved, 9, focus, base)).toEqual([]);
  const choices = eligiblePromotions(saved, 10, focus, base);
  expect(choices).toEqual(saved.promotions);
  const before = fieldLineup(base, 4, [id], 10, focus);
  const promoted = fieldLineup(base, 4, [id], 10, focus, choices);
  const [sage, ...opponents] = promoted.units;
  expect(sage).toMatchObject({ promotedLetters:"SG", weapon:{id:"staff"}, stats:before.units[0].stats });
  expect(sage.skills.map(s => s.id)).toEqual([starter, "dispel"]);
  expect(opponents).toEqual(before.units.slice(1));
  expect(opponents.some(u => u.skills.includes(skill))).toBe(false);
});

const harmful = { silencePhases:1, sunderedUntil:"enemy", chill:2 } as const;
const helpful = {
  fortifyBonus:8, sanctuary:9, aegis:14, elementalShield:true, fireCharge:true, iced:true,
  stealth:{hidden:true,bonus:.5},
} as const;

test.each([
  [{ silencePhases:1 }, "Silence"], [{ sunderedUntil:"enemy" }, "Sunder"],
  [{ chill:1 }, "Chilled"], [{ chill:2 }, "Frostbound"], [{ chill:3 }, "Frozen"],
  ...[1,2,3].map(chill => [{ ...harmful, chill }, "Silence, Sunder, " + ["","Chilled","Frostbound","Frozen"][chill]] as const),
] as const)("cleanse only harmful effects on an ally with %j", (effects, names) => {
  const s = battle();
  const ally = Object.assign(get(s,"fighter"), helpful, effects);
  const preview = previewDispel(s,skill.id,ally)!;
  expect(preview.removed.join(", ")).toBe(names);
  expect(renderToStaticMarkup(<DispelPanel preview={preview} />)).toContain("Removes: " + names);
  const result = get(preview.result,"fighter");
  expect(result).toMatchObject(helpful);
  for (const key of Object.keys(effects)) expect(result).not.toHaveProperty(key);
  expect(ally).toMatchObject(effects);
});

test("a Frozen and Silenced ally can move and use a skill immediately without resetting spent turns", () => {
  const s = battle();
  Object.assign(get(s,"scout"), at(4,4), { chill:3, silencePhases:1 });
  const next = selectUnit(waitUnit(useSkill(s,skill.id,"scout")),"scout");
  const moved = moveUnit(next,3,4);
  expect(moved).not.toBe(next);
  expect(get(useSkill(moved,"stealth","scout"),"scout").stealth?.hidden).toBe(true);
  get(s,"scout").hasActed = true;
  expect(get(useSkill(s,skill.id,"scout"),"scout").hasActed).toBe(true);
});

test("an enemy loses all helpful effects, keeps every harmful effect and takes no hit", () => {
  const s = battle();
  const target = Object.assign(get(s,enemy), helpful, harmful);
  const preview = previewDispel(s,skill.id,target)!;
  expect(preview.removed).toEqual(["Fortify","Sanctuary","Aegis","Elemental Shield","Fire charge","Iced weapon","Stealth"]);
  const cleared = get(preview.result,enemy);
  expect(cleared).toMatchObject({ ...harmful, hp:target.hp, stats:target.stats });
  for (const key of Object.keys(helpful)) expect(cleared).not.toHaveProperty(key);
  expect(get(preview.result,"mage").hp).toBe(get(s,"mage").hp);
  expect(preview.result.log.map(e=>e.type)).toEqual(["dispel"]);
});

test.each([true,false])("removes Stealth and its attack bonus, hidden %s", hidden => {
  const s = battle();
  get(s,enemy).stealth = { hidden, bonus:.5 };
  expect(!!previewAttack(s,"fighter",enemy)).toBe(!hidden);
  const next = useSkill(s,"dispel",enemy);
  expect(latestEvent(next)).toBe("Sage dispelled Stealth from Enemy Assassin");
  expect(get(next,enemy).stealth).toBeUndefined();
  const ally = selectUnit(waitUnit(next),"fighter");
  expect(get(attackUnit(ally,enemy),enemy).hp).toBeLessThan(get(s,enemy).hp);
});

test.each(["scout",enemy])("clears an illusion owned by %s on empty or occupied ground", owner => {
  const s = battle();
  const caster = get(s,owner);
  for (const occupied of [false,true]) {
    caster.illusion = occupied ? at(5) : at(4,3);
    get(s,"fighter").chill = 1;
    const preview = previewDispel(s,skill.id,caster.illusion)!;
    expect(preview.removed).toEqual(occupied ? ["Chilled","Ice Illusion"] : ["Ice Illusion"]);
    expect(get(preview.result,owner).illusion).toBeUndefined();
    expect(caster.illusion).toBeDefined();
    expect(latestEvent(preview.result)).toContain("Ice Illusion");
  }
});

test.each([false,true])("keeps stances, spell, cooldowns and down count, unit countdown %s", counted => {
  const s = battle();
  const u = get(s,"enemy_mage");
  Object.assign(u, at(4,3));
  const spell = skillsById.get(counted ? "archmage_firestorm" : "firestorm")!;
  u.skills = [spell];
  u.channel = { skillId:spell.id, order:1, started:1, remaining:2, priorMove:null,
    priorFacing:"up", target:{kind:"area",centre:at(2)}, ...(counted && {opponentTurns:true}) };
  u.recovery = .2;
  u.confronting = {priorFacing:"left"};
  u.shield = {fraction:.5, priorFacing:"left", ...(counted && {holding:true})};
  u.downCount = 2;
  u.cooldowns = { [spell.id]:2 };
  expect(previewDispel(s,skill.id,u)).toBeNull();
  const before = structuredClone(u);
  u.fireCharge = true;
  const result = previewDispel(s,skill.id,u)!.result;
  expect(get(result,u.id)).toEqual(before);
  expect(channelMarks(result)[0].turns).toBe(2);
});

test("a fallen unit on a dispelled mark stays down with the same count", () => {
  const s = battle();
  const u = Object.assign(get(s,"fighter"), {downed:true,hp:0,downCount:2});
  get(s,enemy).illusion = at(5);
  expect(get(previewDispel(s,skill.id,u)!.result,u.id)).toEqual(u);
});

test("only meaningful squares within three steps, including self, can be chosen", () => {
  const s = battle();
  const user = get(s,"mage");
  get(s,"fighter").fireCharge = true;
  get(s,enemy).chill = 2;
  get(s,enemy).illusion = at(8);
  expect(dispelTargets(s,user,skill)).toEqual([]);
  expect(skillStatus(s,user,skill)).toBe("No target in range");
  const html = renderToStaticMarkup(<SkillList state={s} user={user} choose={()=>{}} cancel={()=>{}} />);
  expect(html).toContain("No target in range");
  expect(previewDispel(s,skill.id,at(8))).toBeNull();
  user.sunderedUntil = "enemy";
  get(s,"scout").illusion = at(7);
  expect(dispelTargets(s,user,skill).map(t=>t.square)).toEqual([at(4),at(7)]);
  const result = previewDispel(s,skill.id,at(4))!.result;
  expect(get(result,"mage")).toMatchObject({ hasAttacked:true, hasActed:false, cooldowns:{dispel:1} });
  expect(get(result,"mage").sunderedUntil).toBeUndefined();
  expect(undoMove(result)).toBe(result);
  expect(previewAttack(result,"mage",enemy)).toBeNull();
  expect(moveUnit(result,3,5)).not.toBe(result);
  const next = selectUnit(endPhase(endPhase(result)),"mage");
  expect(skillStatus(next,get(next,"mage"),skill)).toBe("Ready next turn");
  const ready = selectUnit(endPhase(endPhase(next)),"mage");
  get(ready,"mage").chill = 1;
  expect(skillStatus(ready,get(ready,"mage"),skill)).toBe("Ready");
});

test("casting after moving commits the move even on a ground-only target", () => {
  const s = battle();
  get(s,"scout").illusion = at(0);
  get(s,"mage").cooldowns = {flame_cross:1};
  get(s,"mage").slots = [null,null];
  const moved = moveUnit(s,3,5);
  const result = previewDispel(moved,skill.id,at(0))!.result;
  expect(get(result,"mage").hasActed).toBe(true);
  expect(undoMove(result)).toBe(result);
});

test.each(["ally","hidden","ground"])("preview, then double tap or Confirm on %s", kind => {
  const s = battle();
  const tile = kind === "ally" ? at(5) : kind === "hidden" ? at(6) : at(7);
  get(s,"fighter").silencePhases = 1;
  get(s,enemy).stealth = { hidden:true, bonus:.5 };
  get(s,"scout").illusion = at(7);
  let step = actionTap(s,aim,{...tile,time:100});
  for (const time of [180,260]) {
    step = actionTap(step.state,step.focus!,{...tile,time},step.previousTap);
    expect(step.state).toBe(s);
    expect(step.focus).toMatchObject({ square:tile });
  }
  const done = actionTap(s,step.focus!,{...tile,time:340},step.previousTap);
  expect(done).toEqual(confirmAction(s,step.focus!));
  expect(done.state.log.at(-1)).toMatchObject({ type:"dispel",square:tile });
  expect(done.previousTap).toBeNull();
});

function icedDuel() {
  const s = fieldLineup(base,4,defaultTicks(base),10,{unit_scout:["speed","magic"]},["unit_scout:trickster"]);
  s.phase = "ally";
  s.selectedUnitId = "scout";
  const attacker = Object.assign(get(s,"scout"),at(4),{iced:true as const});
  const target = Object.assign(get(s,"enemy_guard"),at(5));
  return {s,attacker,target};
}

test.each([
  [false,false,9,18,6,12],
  [true,false,14,27,9,18],
  [false,true,5,18,3,12],
] as const)("iced second hit scales before Stealth %s and directional shield %s",
  (stealth, shield, physical, magic, second, ice) => {
    const {s,attacker,target} = icedDuel();
    expect(attacker).toMatchObject({exactSpeed:15.75,stats:{ attack:26,magic:28 }});
    expect(target).toMatchObject({exactSpeed:9.6,stats:{ defense:17,resistance:10 }});
    if (stealth) attacker.stealth = {hidden:false,bonus:.5};
    if (shield) {
      target.shield = {fraction:.5,priorFacing:"up"};
      target.facing = "left";
    }
    const preview = previewAttack(s,attacker.id,target.id)!;
    expect(preview).toMatchObject({damage:physical,iceDamage:magic,secondDamage:second,secondIceDamage:ice});
    const total = physical + magic + second + ice;
    const result = attackUnit(s,target.id);
    expect(get(result,target.id).hp).toBe(target.hp - total);
    const html = renderToStaticMarkup(<AttackPanel preview={preview} selected={attacker} focused={target} downed />);
    expect(html).toContain(total + " damage");
    expect(html).toContain(second + " physical + " + ice + " magic");
    expect(latestEvent(result)).toContain(physical + " + " + magic + " Ice and " + second + " + " + ice + " Ice");
  });

test("rounding to zero suppresses only the second magic amount, including in Latest", () => {
  const {s,attacker,target} = icedDuel();
  Object.assign(target,{exactSpeed:14});
  target.stats.resistance = 27;
  const preview = previewAttack(s,attacker.id,target.id)!;
  expect(preview).toMatchObject({damage:9,iceDamage:7,secondDamage:1});
  expect(preview.secondIceDamage).toBeUndefined();
  const html = renderToStaticMarkup(<AttackPanel preview={preview} selected={attacker} focused={target} downed />);
  expect(html).toContain("1 physical");
  expect(html).not.toContain("0 magic");
  const result = attackUnit(s,target.id);
  expect(latestEvent(result)).toMatch(/9 \+ 7 Ice and 1$/);
  expect(get(result,target.id).hp).toBe(target.hp - 17);
});
