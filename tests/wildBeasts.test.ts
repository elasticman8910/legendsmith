import { expect, test } from "vitest";
import fixture from "./fixtures/ridge.json";
import { at, get, skill } from "./lightningSetup";
import { prepareBattle } from "../src/translate/prepareBattle";
import { encounterSchema, type Encounter } from "../src/translate/encounter";
import { wildKind, type WildKind } from "../src/translate/registries";
import { beasts } from "../src/translate/beastChoice";
import { battleSummarySchema, summarizeBattle } from "../src/translate/battleSummary";
import { type BattleInstruction, storySchema } from "../src/story/schema";
import { browserStory, prepareStoryScreen, prepareStoryBattle } from "../src/story/storyBattle";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { endPhase, selectUnit, statsAtLevel } from "../src/engine/core/battleState";
import { fury, revealHidden, tamerBonus } from "../src/engine/core/beasts";
import { hitResult } from "../src/engine/core/combat";
import { previewArea, castArea } from "../src/engine/core/area";
import { previewSkill, useSkill } from "../src/engine/core/skills";
import { resolveBattle } from "../src/engine/core/resolution";

const pack: Encounter = { title: "Hill path", description: "The path narrows.", goal: { type: "defeat_all" },
  ambush: false, guests: [], difficulty: "even", cast: [{ beast: "wolf" }] };

test.each([
  ["easy",0,-2,-2], ["even",0,0,0], ["hard",1,-1,-1], ["horde",3,-4,-4],
  ["mini-boss",0,0,2], ["boss",0,-1,4],
] as const)("%s fits, grows and places each kind in single-kind and mixed casts", (difficulty, extra, offset, leader) => {
  for (const beast of wildKind.options) for (const size of [1,3,4,8]) for (const level of [1,5,12,40]) {
    const kind = beasts.find(b => b.id === beast)!;
    for (const mixed of [false,true]) {
      const cast: Encounter["cast"] = [{ beast, leader: true }, mixed ? { class: "unit_fighter" } : { beast }];
      const s = prepareBattle({ ...pack, cast, difficulty }, "story", size, level)!.initialState!;
      const foes = s.units.filter(u => u.faction === "enemy");
      expect(foes).toHaveLength(difficulty === "easy" && level <= 2 ? Math.max(1, size - 1) : size + extra);
      foes.forEach((u, i) => {
        const rank = Math.max(1, Math.min(40, level + (i ? offset : leader)));
        expect([u.id,u.level]).toEqual(["enemy_" + (i+1),rank]);
        if (mixed && i) return expect(u.rosterRef).toBe("unit_fighter");
        const { stats } = statsAtLevel(kind, rank);
        if (!i) stats.hp = Math.round(stats.hp * 1.5);
        expect(u).toMatchObject({ stats, maxHp: stats.hp, hp: stats.hp, wild: { kind: beast, leader: !i } });
        expect(u.skills.map(s => s.id)).toEqual(kind.steps.filter(step => step.level <= rank).flatMap(step => step.skills));
        expect([u.companion,u.creature,"face" in u,!!u.flies]).toEqual([undefined,undefined,false,beast === "hawk"]);
      });
    }
  }
}, 30000);

test("only class entries accept equipment, character and flight, and guests need classes", () => {
  for (const entry of [{}, { beast: "horse" }, { beast: "cat" }, ...[
    { class: "unit_scout" }, { promotion: "unit_scout" }, { weapon: "bow" }, { character: "watch" },
    { flees: true }, { owner: "guide" },
  ].map(extra => ({ beast: "hawk", ...extra }))]) {
    expect(encounterSchema.safeParse({ ...pack, cast: [entry] }).success).toBe(false);
  }
  expect(encounterSchema.safeParse({ ...pack, guests: [{ character: "guide", beast: "boar" }] }).success).toBe(false);
});

test("a horde repeats only wolves, numbering the cast role without picking faces", () => {
  const s = prepareBattle({ ...pack, difficulty: "horde", cast: [{ beast: "wolf", role: "Grey Wolf" }] }, "story", 8, 1)!.initialState!;
  expect(s.units.filter(u => u.wild?.kind === "wolf").map(u => u.name)).toEqual(
    Array.from({length:11}, (_, i) => "Grey Wolf " + (i+1)));
});

test("the browser receives no wild cast, names, abilities or units before reveal", () => {
  const story = storySchema.parse(fixture);
  const order = story.scenes[0].next as BattleInstruction;
  delete order.talk;
  order.encounter = { ...pack, ambush: true, cast: [{ beast: "spider", role: "Cave Hunter" }] };
  const screen = prepareStoryScreen(story,order);
  expect(JSON.stringify([browserStory(story,[{id:"road",...screen}]),screen])).not.toMatch(/spider|Cave Hunter|enemy_1|lurk|"cast"/i);
  const revealed = prepareStoryBattle(story,order).initialState;
  expect(revealed.units.filter(u => u.wild?.kind === "spider" && u.stealth?.hidden)).toHaveLength(3);
});

function companion(beast: WildKind) {
  const setup = { promotion: "unit_scout:beastmaster", beast };
  const s = prepareBattle(pack,"story",1,20,{
    members: [{id:"hero",unit:"unit_scout",setup}], guests: [], stash: [],
  })!.initialState!;
  s.phase = "ally";
  const pet = s.units.find(u => u.companion)!;
  const owner = get(s,"hero"), foe = get(s,"enemy_1");
  Object.assign(owner, at(0));
  Object.assign(pet, at(3));
  Object.assign(foe, at(6));
  return { s, pet, owner, foe };
}

test("Fury adds 30% to its holder's hits only at half HP or lower", () => {
  const { pet, owner, foe } = companion("boar");
  // Isolate Fury from the level-16 Tamer bonus.
  owner.skills = owner.skills.filter(s => s.id !== "tamer");
  for (const u of [pet,owner]) {
    u.maxHp = 100;
    u.hp = 51;
    const normal = hitResult(u,foe).damage;
    expect(fury(u)).toBe(0);
    for (u.hp of [50,1]) {
      expect(fury(u)).toBe(.3);
      expect(hitResult(u,foe).damage).toBe(Math.round(normal*1.3));
    }
  }
});

test("Gore charges three, hits once and pushes, with a shared forecast and cooldown", () => {
  const { s, pet, owner, foe } = companion("boar");
  expect(owner.skills.map(sk => sk.id)).toContain("gore");
  const ready = selectUnit(s,pet.id);
  const aim = at(6);
  const preview = () => previewArea(ready,pet.id,"gore",aim);
  Object.assign(owner,at(4));
  expect(preview()).toBeNull();
  Object.assign(owner,at(0));
  Object.assign(foe,at(7));
  expect(previewArea(ready,pet.id,"gore",foe)).toBeNull();
  Object.assign(foe,aim);
  const p = preview()!;
  const result = castArea(ready,pet.id,"gore",aim);
  expect(result).toEqual(p.result);
  expect(p.hits).toHaveLength(1);
  expect(get(result,foe.id)).toMatchObject({column:7,hp:foe.hp-hitResult(pet,foe).damage});
  expect(get(result,pet.id)).toMatchObject({column:5,hasMoved:true,hasActed:true,cooldowns:{gore:2}});
  const next = selectUnit(endPhase(endPhase(result)),pet.id);
  expect(previewArea(next,pet.id,"gore",at(7))).toBeNull();
  Object.assign(owner,at(7));
  expect(get(preview()!.result,foe.id).column).toBe(6);
});

test("Lurk uses Stealth including Keen Eyes, and Web pins through one enemy phase without damage", () => {
  const { s, pet, owner, foe } = companion("spider");
  for (const u of [pet,owner]) {
    expect(u.stealth?.hidden).toBe(true);
    expect(u.skills.map(sk => sk.id)).toContain("web");
  }
  foe.skills.push(skill("keen_eyes"));
  expect(get(revealHidden(s),pet.id).stealth?.hidden).toBeFalsy();
  const ready = selectUnit(s,pet.id);
  expect(previewSkill(selectUnit(s,owner.id),"web",foe.id)).toBeNull();
  const p = previewSkill(ready,"web",foe.id)!;
  const result = useSkill(ready,"web",foe.id);
  expect(result).toEqual(p.result);
  expect(get(result,foe.id)).toMatchObject({ hp:foe.hp,pinned:true });
  expect(get(result,pet.id).cooldowns.web).toBe(2);
  const enemy = endPhase(result);
  expect(get(enemy,foe.id).pinned).toBe(true);
  expect(get(endPhase(enemy),foe.id).pinned).toBeUndefined();
});

test("Tamer targets wild beasts and the last beast keeps the enemy side alive", () => {
  const {owner,foe} = companion("wolf");
  expect(tamerBonus(owner,foe)).toBe(.5);
  const normal = hitResult({...owner,skills:[]},foe).damage;
  expect(hitResult(owner,foe).damage).toBe(Math.round(normal*1.5));
  const s = prepareBattle(pack,"story",2,5)!.initialState!;
  Object.assign(get(s,"enemy_1"),{downed:true,hp:0});
  expect(resolveBattle(s).outcome).toBeFalsy();
  Object.assign(get(s,"enemy_2"),{downed:true,hp:0});
  const won = resolveBattle(s);
  expect(won.outcome).toBe("victory");
  expect(summarizeBattle(won)).toMatchObject({ok:true,summary:{units:expect.arrayContaining([
    expect.objectContaining({id:"enemy_2",kind:"wolf",leader:false,downAtVictory:true}),
  ])}});
});

test.each(wildKind.options)("scored wild %s finishes a fight in both modes", beast => {
  for (const mode of ["easy","standard"] as const) {
    let s = prepareBattle({ ...pack, cast:[{beast,leader:true}] },"story",1,5,{
      mode, members:[{id:"hero",unit:"unit_class_mage"}], guests:[], stash:[],
    })!.initialState!;
    s.enemySeed = 22;
    for (let i = 0; !s.outcome && i < 160; i++) {
      const next = nextEnemyAction(s);
      s = next === s ? endPhase(s) : next;
    }
    expect(s.outcome).toBe("defeat");
    const result = summarizeBattle(s);
    expect(result.ok && battleSummarySchema.safeParse(result.summary).success).toBe(true);
    expect(result).toMatchObject({summary:{units:expect.arrayContaining([
      expect.objectContaining({id:"enemy_1",kind:beast,leader:true}),
    ])}});
  }
});

test.each([
  ["wolf","Pounce",1], ["bear","Maul",1], ["hawk","Dive",3], ["boar","Gore",3], ["spider","Web",3],
] as const)("the scored chooser can use a wild %s's own ability", (beast,ability,row) => {
  const party = beast === "wolf" ? {members:[{id:"hero",unit:"unit_scout"}],guests:[],stash:[]} : undefined;
  const s = prepareBattle({...pack,cast:[{beast}]},"story",1,5,party)!.initialState!;
  s.phase = "enemy";
  s.enemySeed = 1;
  s.units[0].row = row;
  if (beast === "spider") get(s,"enemy_1").pinned = true;
  const next = nextEnemyAction(s);
  expect(next.log).toContainEqual(expect.objectContaining({ skill: ability }));
});

test("Web follows the same movement immunity and ward rules as Pin", () => {
  const {s,pet,foe} = companion("spider");
  const ready = selectUnit(s,pet.id);
  foe.rune = "ice";
  expect(get(useSkill(ready,"web",foe.id),foe.id).pinned).toBeUndefined();
  foe.rune = undefined;
  foe.ward = true;
  const blocked = get(useSkill(ready,"web",foe.id),foe.id);
  expect(blocked.ward).toBeFalsy();
  expect(blocked.pinned).toBeUndefined();
  expect(blocked.hp).toBe(foe.hp);
});
