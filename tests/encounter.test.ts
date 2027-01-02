import { expect, test, vi } from "vitest";
import fixture from "./fixtures/ridge.json";
import names from "../data/unit_names.json";
import { buildEncounter, encounterSchema } from "../src/translate/encounter";
import { scaledBattle } from "../src/translate/fixedBattle";
import { identity } from "../src/translate/unitNames";
import { endPhase } from "../src/engine/core/battleState";
import { resolveBattle } from "../src/engine/core/resolution";
import { storySchema, type BattleInstruction } from "../src/story/schema";
import { prepareStoryBattle, prepareStoryScreen, browserStory, storyCard } from "../src/story/storyBattle";
import { resolveTalk, revealedStory } from "../src/story/lineupBattle";
import { moments } from "../components/battleTalk";
import { summarizeBattle, battleSummarySchema } from "../src/translate/battleSummary";
import { advance, continueStory, startStory, fitsStory } from "../src/story/reader";
import { battleResult, skipBattle } from "../src/story/playtestBattle";
import { checkStorySave, loadStory } from "../src/story/storage";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { prepareBattle } from "../src/translate/prepareBattle";
import { jumpToScene } from "../src/story/playtestJump";

const now = "2026-12-15T12:00:00.000Z";
const story = storySchema.parse(fixture);
const next = story.scenes[0].next as BattleInstruction;
const fight = next.encounter!;
const field = () => prepareStoryBattle(story, next).initialState;
const save = advance(story, startStory(story, now, "easy"), now);

test.each([
  ["easy",0,-2,-2], ["even",0,0,0], ["hard",1,-1,-1], ["horde",3,-4,-4],
  ["mini-boss",0,0,2], ["boss",0,-1,4],
] as const)("%s uses story size and clamps each level", (difficulty, extra, offset, leader) => {
  for (const size of [1,3,4,8]) for (const level of [1,2,3,10,40]) {
    const source = buildEncounter({ ...fight, difficulty }, level, size, "test");
    const units = scaledBattle(source, level, size)!.units.filter(u => u.faction === "enemy");
    expect(units).toHaveLength(difficulty === "easy" && level <= 2 ? Math.max(1, size - 1) : size + extra);
    units.forEach((unit,i) => expect(unit.level).toBe(Math.max(1,Math.min(40,level + (i ? offset : leader)))));
  }
});

test("prioritize leader and characters, then cycle ordinary entries only", () => {
  const [leader, raider] = fight.cast;
  const monk = { class: "unit_monk" } as const;
  const cast = [raider, monk, { ...monk, character: "guest2" }, leader];
  const fit = (size: number) => buildEncounter({ ...fight, cast }, 8, size, "a").cast;
  expect(fit(1).map(r => r.id)).toEqual(["watch"]);
  expect(fit(2).map(r => r.id)).toEqual(["guest2","watch"]);
  expect(fit(8).map(r => r.index)).toEqual([0,1,2,3,0,1,0,1]);
  expect(buildEncounter({ ...fight, cast: [leader] }, 8, 8, "a").cast).toHaveLength(1);
});

test("scaled goals, fleeing, guest and summary use field ids", () => {
  const s = field();
  expect(s.units.map(u => u.id)).toEqual(["hero","guide","watch","enemy_1","enemy_2"]);
  expect(s.units[1]).toMatchObject({guest:true,name:"Hesta"});
  expect(endPhase(endPhase({ ...s, turn:2 })).outcome).toBe("victory");
  const down = (id:string) => ({downed:true,hp:0,downCount:2,id});
  Object.assign(s.units[1],down("guide"));
  expect(resolveBattle(s).outcome).toBe("defeat");
  for (const type of ["defeat_all","defeat_leader"] as const) {
    const state = prepareStoryBattle(story, { ...next, encounter:{ ...fight, goal:{type} } }).initialState;
    Object.assign(state.units[2], down("watch"));
    state.units[3].hp = 1;
    const fled = resolveBattle(state);
    expect(fled.units[3].fled).toBe(true);
    expect(fled.outcome === "victory").toBe(type === "defeat_leader");
    const result = summarizeBattle(resolveBattle({ ...fled, units:fled.units.map(u => u.id === "enemy_2" ? {...u, defeated:true} : u) }));
    if (!result.ok || result.summary.schema_version !== "1.4") throw Error("Missing roster");
    expect(result.summary.units[2]).toMatchObject({name:"Varkas",class:"Guard",role:"Bandit Captain",faction:"enemy"});
    expect(result.summary.unit_fates.enemy_1).toBe("fled");
    const { units, ...old } = result.summary;
    expect(units).toHaveLength(5);
    expect(battleSummarySchema.safeParse({...old,schema_version:"1.3"}).success).toBe(true);
  }
});

test("stable identities avoid reserved names without using combat randomness", () => {
  expect(new Set(names).size).toBeGreaterThanOrEqual(120);
  expect(names.every(n => /^[A-Za-z]{3,10}$/.test(n))).toBe(true);
  const first = field();
  expect(first.units).toEqual(field().units);
  const avoid = first.units[3].name;
  const renamed = prepareStoryBattle({...story,characters:[...story.characters,{id:"extra",name:avoid}]},next).initialState;
  expect(renamed.units.map(u=>u.name)).not.toContain(avoid);
  expect(new Set(renamed.units.map(u=>u.name)).size).toBe(5);
  expect(renamed.enemySeed).toBe(first.enemySeed);
  expect(identity(renamed.units[3]).face).toEqual(identity(first.units[3]).face);
  expect(identity(renamed.units[3]).displayRole).toBe("Raider");
});

test("serialized ambush omits cast, count, orders and speech until a server lookup", async () => {
  const hidden = structuredClone(story);
  const instruction = hidden.scenes[0].next as BattleInstruction;
  instruction.encounter!.ambush = true;
  const screen = prepareStoryScreen(hidden, instruction);
  const safe = browserStory(hidden,[{id:"road",...screen}]);
  expect(JSON.stringify([safe,screen])).not.toMatch(/"cast"|"talk"|Bandit Captain|Raider|enemy_1|level_offset|cracked/);
  expect(screen.initialState?.objectives.lose).toContainEqual({type:"defeat_target",target_id:"guide"});
  expect(Object.keys(storyCard(hidden))).toEqual(["id","title","description"]);
  vi.doMock("../src/story/catalog",()=>({stories:[hidden]}));
  const { revealStoryBattle, checkAmbushRecord } = await import("../app/battle/reveal");
  const reveal = await revealStoryBattle("ridge","road");
  expect(reveal.units).toEqual(prepareStoryBattle(hidden,instruction).initialState.units.slice(2));
  expect(reveal.talk?.start[0].speakerName).toBe("Varkas");
  expect(await checkAmbushRecord("ridge","road",["watch"])).toBe(true);
  expect(await checkAmbushRecord("ridge","road",["bogus"])).toBe(false);
  await expect(revealStoryBattle("ridge","done")).rejects.toThrow();
  const complete = revealedStory(safe,"road",reveal.cast);
  expect(skipBattle(complete,save,"victory",2,["watch"],now).battles[0].down).toEqual(["watch"]);
  expect(JSON.stringify(safe)).not.toContain("Bandit Captain");
  const after = continueStory(complete,save,{outcome:"victory",turns:2,unit_fates:{watch:"down",guide:"standing"}},now);
  vi.stubGlobal("local" + "Storage", {getItem:()=>JSON.stringify(after)});
  try {
    expect(await loadStory(safe)).toEqual(after);
  } finally {
    vi.unstubAllGlobals();
    vi.doUnmock("../src/story/catalog");
  }
  const state = prepareStoryBattle(hidden,instruction).initialState;
  Object.assign(state.units[2], {downed:true,hp:0});
  const result = summarizeBattle({...state,outcome:"victory"});
  if (!result.ok) throw Error("Expected summary");
  const exported = battleResult(save,instruction,fight.title,screen.initialState!,["traveller"],result.summary);
  expect(exported.down).toEqual(["watch"]);
  expect(exported.units).toContainEqual({id:"watch",name:"Varkas",role:"Bandit Captain",class:"Guard",faction:"enemy",fate:"down"});
});

test("ordered moments skip absent and fallen speakers, fire once and reset on restart", () => {
  const talk = resolveTalk(story,next)!;
  const s = field();
  expect(moments(talk,s,[]).lines[0].speaker).toBe("watch");
  s.units[0].hp = 1;
  s.units[1].downed = true;
  s.turn = 2;
  s.outcome = "defeat";
  const batch = moments(talk,s,["start"]);
  expect(batch.lines.map(l=>l.text)).toEqual(["The shield is cracked!","Your guide has fallen.","The ridge is ours."]);
  expect(moments(talk,s,["start",...batch.keys]).lines).toEqual([]);
  expect(moments(talk,field(),[]).lines).toEqual(talk.start);
  for (const flag of ["defeated","fled","downed"]) {
    const base = field();
    Object.assign(base.units[2],{[flag]:true});
    expect(moments(talk,base,[]).lines).toEqual([]);
  }
  expect(moments(talk,{...field(),units:[]},[]).lines).toEqual([]);
  expect(moments(talk,{...field(),outcome:"victory"},["start"]).lines).toEqual(talk.win);
});

test("fates, save checks, skip and jump include others", () => {
  const draft = structuredClone(story);
  const battle = draft.scenes[0].next as BattleInstruction;
  battle.victory = [{if_dead:"watch",goto:"dead"},{if_down:"watch",goto:"down"},{goto:"done"}];
  for (const id of ["down","dead"]) draft.scenes.push({...draft.scenes[1],id});
  for (const fate of ["down","dead","fled","standing"] as const) {
    const after = continueStory(draft,save,{outcome:"victory",turns:2,unit_fates:{watch:fate}},now);
    const target = ["dead","down"].includes(fate) ? fate : "done";
    expect(after.scene_id).toBe(target);
    expect(after.party).toEqual(save.party);
    expect(fitsStory(draft,after)).toBe(true);
    expect(jumpToScene(draft,target,now,"easy")?.scene_id).toBe(target);
    after.battles[0].down.push("stranger");
    expect(fitsStory(draft,after)).toBe(false);
  }
  expect(skipBattle(draft,save,"victory",2,["guide"],now)).toBe(save);
  battle.encounter!.goal = {type:"defeat_leader"};
  expect(skipBattle(draft,save,"victory",2,[],now)).toBe(save);
  expect(skipBattle(draft,save,"victory",2,[],now,["watch"]).scene_id).toBe("dead");
});

test("encounter and story refuse malformed or impossible participants and moments", () => {
  const [leader, other] = fight.cast;
  for (const bad of [
    {cast:[]},{cast:Array(13).fill(other)}, {cast:[leader,leader]}, {cast:[other],difficulty:"boss"},
    {cast:[other],difficulty:"mini-boss"}, {cast:[other],goal:{type:"defeat_leader"}},
    {cast:[{...leader,name:"No"}]}, {cast:[{...leader,promotion:"unit_monk"}]}, {cast:[{...leader,weapon:"bow"}]},
    {guests:Array(5).fill(fight.guests[0])}, {goal:{type:"survive",turns:21}}, {description:"two\nlines"},
    {title:""}, {extra:true}, {cast:[{class:"unit_knight"}]},
  ]) expect(encounterSchema.safeParse({...fight,...bad}).success).toBe(false);
  const invalid = (change:object,version="1.9") => storySchema.safeParse({...story,schema_version:version,
    scenes:[{...story.scenes[0],next:{...next,...change}},story.scenes[1]]}).success;
  const speaker = (id:string) => ({...next.talk!.start![0],speaker:id});
  for (const change of [
    {battle:"hold-the-pass"},{encounter:undefined},{level:undefined},{guests:[]},
    ...["unknown","guide","traveller"].map(character=>({encounter:{...fight,cast:[{...leader,character}]}})),
    {required:["watch"]},{victory:[{if_down:"extra",goto:"done"},{goto:"done"}]},
    {talk:{start:[speaker("extra")]}},{talk:{start:[{...speaker("watch"),pin:true}]}},
    ...[{turn:1},{turn:3},{hurt:"extra"},{down:"extra"}].map(when=>({talk:{during:[{when,lines:[speaker("guide")]}]}})),
    {talk:{during:[next.talk!.during![0],next.talk!.during![0]]}},
    {encounter:undefined,battle:"hold-the-pass"},
  ]) expect(invalid(change)).toBe(false);
  expect(invalid({},"1.8")).toBe(false);
  expect(invalid({encounter:undefined,battle:"hold-the-pass",talk:{}},"1.8")).toBe(false);
});

test("an indexed battle keeps its action order, damage and outcome with personal names", () => {
  const state = prepareBattle("hold-the-pass")!.initialState!;
  function run(oldNames: boolean) {
    let game = structuredClone(state);
    game.enemySeed = 22;
    if (oldNames) for (const unit of game.units) unit.name = identity(unit).displayRole ?? unit.name;
    while (!game.outcome && game.turn < 10) {
      const next = nextEnemyAction(game);
      game = next === game ? endPhase(game) : next;
    }
    expect(game.outcome).toBeTruthy();
    return { outcome: game.outcome, log: game.log, health: game.units.map(u => u.hp) };
  }
  expect(run(true)).toEqual(run(false));
});

test("1.18 saves and indexed stories load without an upgrade", () => {
  const indexed = { ...next, battle:"hold-the-pass", encounter:undefined, talk:undefined };
  const source = {...story, schema_version:"1.8", scenes:[{...story.scenes[0],next:indexed},story.scenes[1]]};
  const original = storySchema.parse(source);
  const old = startStory(original,now,"easy");
  expect(old.schema_version).toBe("1.18");
  expect(checkStorySave(original,old)).toEqual(old);
  function withTurn(turn:number) {
    const talk = {during:[{when:{turn},lines:next.talk!.win}]};
    return storySchema.safeParse({...source,schema_version:"1.9",
      scenes:[{...story.scenes[0],next:{...indexed,talk}},story.scenes[1]]}).success;
  }
  expect(withTurn(8)).toBe(true);
  expect(withTurn(9)).toBe(false);
});

test("can only address reachable fighters, including optional members", () => {
  const member = {character:"watch",unit:"unit_guard"};
  expect(storySchema.safeParse({...story,party:[...story.party!,member]}).success).toBe(false);
  const plain = {...fight,cast:[fight.cast[1]]};
  const source = (encounter:typeof fight) => ({...story, scenes:[
    {...story.scenes[0],next:{...next,encounter}},story.scenes[1]]});
  expect(storySchema.safeParse(source(plain)).success).toBe(false);
  expect(storySchema.safeParse({...source(plain),party:[...story.party!,member]}).success).toBe(true);
  expect(storySchema.safeParse(source({...fight,guests:[{class:"unit_guard",character:"missing"}]})).success).toBe(false);
  const extras = [{id:"enemy_1",name:"Grewin"},{id:"slot_1",name:"Ardel"}];
  const result = buildEncounter(fight,10,3,"road",extras);
  expect(result.config.units.map(u=>u.id)).not.toContain("slot_1");
  expect(result.cast[1].id).toBe("enemy_2");
});

test("Easy fits before the shift, retaining named opponents and the leader through the summary", () => {
  const [leader, raider] = fight.cast;
  const named = { ...raider, character: "second" };
  const encounter = { ...fight, difficulty: "easy" as const, cast: [raider, named, leader] };
  const instruction = { ...next, level: 1, encounter };
  for (const shift of [-2, 0, 2]) {
    const card = prepareStoryScreen(story, instruction, shift);
    const s = prepareStoryBattle(story, instruction, false, shift).initialState;
    const enemies = s.units.filter(u => u.faction === "enemy");
    expect(enemies.map(u => u.id)).toEqual(["second","watch"]);
    expect(enemies.map(u => u.level)).toEqual([1,1].map(n => Math.max(1,n+shift)));
    expect(card.initialState!.units.filter(u => u.faction === "enemy")).toEqual(enemies);
    const result = summarizeBattle(endPhase(endPhase({ ...s, turn:2 })));
    if (!result.ok || result.summary.schema_version !== "1.4") throw Error("Missing roster");
    expect(result.summary.units.filter(u => u.faction === "enemy").map(u => u.id)).toEqual(["second","watch"]);
  }
  expect(buildEncounter(encounter,2,2,"test").cast.map(u => u.id)).toEqual(["watch"]);
});
