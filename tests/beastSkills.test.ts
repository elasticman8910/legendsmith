import { expect, test } from "vitest";
import { at, get, skill } from "./lightningSetup";
import { prepareBattle } from "../src/translate/prepareBattle";
import { beastBuild, beasts } from "../src/translate/beastChoice";
import { type WildKind, wildKind } from "../src/translate/registries";
import { type Encounter } from "../src/translate/encounter";
import { battleSummarySchema, summarizeBattle } from "../src/translate/battleSummary";
import { castArea, previewArea } from "../src/engine/core/area";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { syncBeasts } from "../src/engine/core/beasts";
import { attackUnitById, hitResult, previewAttack, pushPlan, skillImpact } from "../src/engine/core/combat";
import { checkBonds, endGroup, groupId } from "../src/engine/core/creatures";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { scoredTurn } from "../src/engine/core/scoredTurn";
import { cleanse } from "../src/engine/core/purify";
import { isInBattle, resolveBattle } from "../src/engine/core/resolution";
import { previewSkill, skillStatus, useSkill } from "../src/engine/core/skills";
import { activeEffects, endStatuses, startStatuses } from "../src/engine/core/status";
import { blocksStatus } from "../src/engine/core/statusEffects";

const encounter: Encounter = { title: "Pass", description: "A narrow trail.", goal: { type: "defeat_all" },
  difficulty: "even", cast: [{class:"unit_guard"}], ambush:false, guests:[] };

function team(beast: WildKind, mode: "easy" | "standard" = "standard", wild = false) {
  const s = prepareBattle(wild ? {...encounter, cast:[{beast}]} : encounter, "story", 2, 22, {
    members:[{id:"hero",unit:"unit_scout",setup:{promotion:"unit_scout:beastmaster",beast}}],
    guests:[],stash:[],mode,
  })!.initialState!;
  const pet = s.units.find(u => u.companion)!;
  const owner = get(s,"hero"), foe = get(s,"enemy_1"), other = get(s,"enemy_2");
  s.phase = "ally";
  s.selectedUnitId = pet.id;
  s.enemySeed = 22;
  Object.assign(owner, at(3));
  Object.assign(pet, at(4));
  Object.assign(foe, at(5));
  Object.assign(other, at(6));
  return {s, pet, owner, foe, other};
}

const unlocks = {
  wolf: ["rend","pounce","pack_tactics","howl"],
  boar: ["fury","gore","thick_skull","rampage"],
  hawk: ["keen_eyes","dive","harry","stoop"],
  spider: ["lurk","web","venom","brood"],
  bear: ["thick_hide","maul","roar","unstoppable"],
};

test.each(wildKind.options)("%s unlocks on unshifted rank and lends every step while standing", beast => {
  const entry = beasts.find(b => b.id === beast)!;
  for (const [level,count] of [[1,2],[12,2],[13,3],[21,3],[22,4],[40,4]]) {
    const kit = beastBuild(entry,level).skills;
    expect(kit.map(k => k.id)).toEqual(unlocks[beast].slice(0,count));
    for (const shift of [-2,2]) {
      const shifted = prepareBattle({...encounter,cast:[{beast}]}, "story", 1, level, undefined, undefined, shift)!;
      expect(get(shifted.initialState!,"enemy_1").skills).toEqual(kit);
    }
  }
  const {s, pet, owner} = team(beast);
  expect(owner.borrowed?.skills).toEqual(pet.skills);
  expect(pet.skills).toHaveLength(4);
  expect(owner.skills).toEqual(expect.arrayContaining(pet.skills));
  pet.downed = true;
  const down = syncBeasts(s);
  expect(get(down,owner.id).skills.filter(k => pet.skills.includes(k))).toEqual([]);
  get(down,pet.id).downed = false;
  expect(get(syncBeasts(down),owner.id).skills).toEqual(owner.skills);
});

test("Pack Tactics checks adjacency at impact. Howl grants Haste only to allies", () => {
  const {s, pet, owner, foe} = team("wolf");
  const hit = previewAttack(s,pet.id,foe.id)!;
  expect(hit.packBonus).toBe(.2);
  expect(get(attackUnitById(s,pet.id,foe.id),foe.id).hp).toBe(hit.targetHpAfter);
  const cast = previewSkill(s,"howl",pet.id)!;
  const result = useSkill(s,"howl",pet.id);
  expect(result).toEqual(cast.result);
  expect(get(result,owner.id).exactSpeed).toBe(owner.exactSpeed + pet.exactSpeed / 4);
  expect(get(result,pet.id).haste).toBeUndefined();
  expect(get(result,pet.id).cooldowns.howl).toBe(3);
  expect(get(result,owner.id).cooldowns.howl).toBeUndefined();
  expect(get(startStatuses(result),owner.id).exactSpeed).toBe(owner.exactSpeed);
  owner.column = 1;
  expect(previewAttack(s,pet.id,foe.id)!.damage).toBeLessThan(hit.damage);
  expect(previewSkill(s,"howl",pet.id)).toBeNull();
});

test("Thick Skull rejects pin and push. Rampage pierces a second enemy before Gore pushes", () => {
  const {s,pet,foe,other} = team("boar");
  expect(blocksStatus(pet,"pinned")).toBe(true);
  expect(pushPlan(s,foe,pet).blocked).toBe(true);
  const p = previewArea(s,pet.id,"gore",foe)!;
  expect(p.hits.map(h=>h.hit.id)).toEqual([foe.id,other.id]);
  expect(p.hits[1].damage).toBe(Math.round(hitResult(pet,other).damage / 2));
  expect(castArea(s,pet.id,"gore",foe)).toEqual(p.result);
  expect(get(p.result,other.id).hp).toBe(p.hits[1].targetHpAfter);
  expect(get(p.result,foe.id).column).toBe(5);
  other.faction = "ally";
  expect(previewArea(s,pet.id,"gore",foe)!.hits).toHaveLength(1);
});

test("Stoop reaches five. Harry uses Silence including rune and ward prevention", () => {
  const {s,pet,foe} = team("hawk");
  for (const gap of [3,4,5]) {
    foe.column = pet.column + gap;
    const cast = previewSkill(s,"dive",foe.id)!;
    expect(cast.damage).toBe(hitResult(pet,foe,false,foe,gap >= 4 ? .25 : 0).damage);
    expect(useSkill(s,"dive",foe.id)).toEqual(cast.result);
    expect(get(cast.result,foe.id).silencePhases).toBe(1);
  }
  pet.column--;
  expect(previewSkill(s,"dive",foe.id)).toBeNull();
  pet.column++;
  foe.rune = "lightning";
  expect(get(useSkill(s,"dive",foe.id),foe.id).silencePhases).toBeUndefined();
  foe.rune = undefined;
  foe.ward = true;
  expect(get(useSkill(s,"dive",foe.id),foe.id)).toMatchObject({ward:false});
});

test("Venom renews one harmful effect, reduces hits and spells, expires on the recipient turn", () => {
  const {s:initial,pet,foe} = team("spider");
  const s = {...initial,rules:{...initial.rules,second_hit:false}};
  const hit = previewAttack(s,pet.id,foe.id)!;
  const after = attackUnitById(s,pet.id,foe.id);
  const victim = get(after,foe.id);
  expect(hit.weakened).toBe(.2);
  expect(victim.weakened).toBe(.2);
  expect(activeEffects(victim,"harmful").map(e=>e.name)).toContain("Weakened");
  expect(hitResult(victim,pet).damage).toBe(Math.round(hitResult(foe,pet).damage*.8));
  expect(skillImpact(victim,pet,{type:"damage",amount:100}).damage).toBe(80);
  expect(cleanse(victim,"harmful").weakened).toBeUndefined();
  expect(get(endStatuses(after),foe.id).weakened).toBe(.2);
  expect(get(endStatuses({...after,phase:"enemy"}),foe.id).weakened).toBeUndefined();
  foe.weakened = .2;
  expect(get(attackUnitById(s,pet.id,foe.id),foe.id).weakened).toBe(.2);
  foe.weakened = undefined;
  foe.ward = true;
  expect(get(attackUnitById(s,pet.id,foe.id),foe.id).weakened).toBeUndefined();
});

test("Brood uses free neighbours once per summoner and the normal group, bond and leash", () => {
  const {s,pet,owner,other} = team("spider");
  const plan = previewSkill(s,"brood",pet.id)!;
  const result = useSkill(s,"brood",pet.id);
  expect(result).toEqual(plan.result);
  const young = result.units.filter(u=>u.creature);
  expect(young).toHaveLength(2);
  for (const u of young) {
    expect(groupId(u)).toBe(owner.id);
    expect(u).toMatchObject({level:22,name:"Spiderling",hp:Math.round(pet.maxHp*.4),stats:{attack:Math.round(pet.stats.attack*.4)}});
    expect(u.skills.map(k=>k.id)).toEqual(["lurk","web"]);
  }
  expect(skillStatus(result,get(result,pet.id),skill("brood"))).toBe("Already used");
  expect(previewSkill({...result,selectedUnitId:owner.id},"brood",owner.id)).toBeTruthy();
  get(result,pet.id).column = 0;
  expect(get(endGroup(result,owner),young[0].id).creature?.vanished).toBe(true);
  get(result,pet.id).downed = true;
  expect(get(checkBonds(result),young[1].id).defeated).toBe(true);
  Object.assign(other,at(4,4));
  expect(useSkill(s,"brood",pet.id).units.filter(u=>u.creature)).toHaveLength(1);
  s.units.push({...other,id:"block",...at(4,6)});
  expect(previewSkill(s,"brood",pet.id)).toBeNull();
});

test("Roar challenges unwarded enemies. Unstoppable spends only its own lethal save", () => {
  const {s,pet,foe,other,owner} = team("bear");
  other.ward = true;
  const cast = previewArea(s,pet.id,"roar",pet)!;
  expect(castArea(s,pet.id,"roar",pet)).toEqual(cast.result);
  expect(get(cast.result,foe.id).challenged).toBe(pet.id);
  expect(get(cast.result,other.id).challenged).toBeUndefined();
  expect(get(cast.result,pet.id).cooldowns.roar).toBe(3);
  pet.hp = owner.hp = 1;
  const result = attackUnitById({...s,phase:"enemy",rules:{...s.rules,second_hit:false}},foe.id,pet.id);
  expect(get(result,pet.id)).toMatchObject({hp:1,holdFastUsed:true});
  expect(hitResult(foe,get(result,pet.id)).defeats).toBe(true);
  expect(hitResult(foe,get(result,owner.id)).holdFast).toBe(true);
});

test("a wild brood cannot keep a defeat-all battle open", () => {
  const {s,foe,other} = team("spider","standard",true);
  s.phase="enemy";
  const next = nextEnemyAction(s);
  expect(next.units.some(u=>u.creature)).toBe(true);
  for (const u of [foe,other]) get(next,u.id).defeated = true;
  expect(resolveBattle(next).outcome).toBe("victory");
});

test.each(wildKind.options)("both sides play level 22 %s through a valid summary", beast => {
  for (const mode of ["easy","standard"] as const) {
    let {s} = team(beast,mode,true);
    for (let i = 0; i < 160 && !s.outcome; i++) s = play(s);
    expect(s.outcome).toBeTruthy();
    const summary = summarizeBattle(s);
    expect(summary.ok && battleSummarySchema.safeParse(summary.summary).success).toBe(true);
  }
},120000);

function play(state: BattleState) {
  if (state.phase === "enemy") {
    const next = nextEnemyAction(state);
    return next === state ? endPhase(state) : next;
  }
  const actor = state.units.find(u => isInBattle(u) && u.faction === "ally" && !u.hasActed && u.chill !== 3);
  return actor ? scoredTurn({...state,selectedUnitId:actor.id},actor) : endPhase(state);
}

test("the enemy calls a nearby pack and roars at two foes", () => {
  for (const kind of ["wolf","bear"] as const) {
    const {s,foe,other} = team(kind,"standard",true);
    s.phase = "enemy";
    const result = nextEnemyAction(s);
    if (kind === "wolf") {
      expect(get(result,foe.id).cooldowns.howl).toBe(3);
      expect(get(result,other.id).haste).toBeDefined();
    } else {
      expect(get(result,foe.id).cooldowns.roar).toBe(3);
      expect(result.units.some(u=>u.challenged===foe.id)).toBe(true);
    }
  }
});

test("a lone bear draws a threat away from a weaker ally", () => {
  const {s,foe,pet,owner,other} = team("bear","standard",true);
  s.phase = "enemy";
  owner.column = 0;
  Object.assign(other,at(4,4),{hp:1});
  const result = nextEnemyAction(s);
  expect(get(result,pet.id).challenged).toBe(foe.id);
});

test("a wild spider without a nearby opponent saves Brood", () => {
  const {s,foe,other,pet,owner} = team("spider","standard",true);
  s.phase = "enemy";
  Object.assign(foe,at(0,0));
  Object.assign(other,at(1,0));
  Object.assign(pet,at(9,9));
  Object.assign(owner,at(9,8));
  expect(nextEnemyAction(s).units.some(u=>u.creature)).toBe(false);
});
