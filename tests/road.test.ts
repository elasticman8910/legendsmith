import { expect, test } from "vitest";
import { questBattle } from "../app/story/questActions";
import { notices } from "../app/story/questCatalog";
import { turnText } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { baseAward } from "../src/story/progress";
import { fillBoard, questScale, settleQuest } from "../src/story/quests";
import { advance, continueStory, offerRetry, openStory, startStory } from "../src/story/reader";
import { closeRoad, events, pendingRoad, roadFight, roadHistory, stopOnRoad } from "../src/story/road";
import { storySchema, type SavedStory } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { report, restDay } from "../src/story/telling";
import { travel } from "../src/story/trips";
import input from "./fixtures/map.json";
import stops from "./fixtures/story-waits.json";
import { passAtDusk18 } from "./fixtures/passAtDusk";

const now = "2026-12-01T00:00:00Z";
const story = storySchema.parse(input);
const hero = "char_player", guard = "char_aldric", mage = "char_tobin", scout = "char_mira";
const won = jumpToScene(story,"report",now,"standard")!;
const victory = { outcome:"victory", unit_fates:{}, items_used:[], turns:3 } as const;
const start: SavedStory = { ...won, random_encounters:true, resting:[
  {character:mage,left:2,fate:"downed"}, {character:scout,left:1,fate:"wounded"},
] };
const reload = (s: SavedStory) => checkStorySave(story, JSON.parse(JSON.stringify(s)))!;
const count = (s: SavedStory, id: string) => s.bag.find(b=>b.id === id)?.count ?? 0;
const first = new Map<string,SavedStory>();
for (let seed=0; seed<1000 && first.size<12; seed++) {
  const save = travel(story,{...start,quests:{...start.quests,seed}},"crossing",now,notices);
  const e = pendingRoad(save);
  if (e && !first.has(e.id)) first.set(e.id, save);
}

test("1.17 opens with the switch off, as does a story without places. Bad road fields cost no days", () => {
  const off = checkStorySave(story,{...won,schema_version:"1.17"});
  expect(off).toEqual(won);
  const plain = passAtDusk18();
  const bare = startStory(plain,now);
  expect(checkStorySave(plain,{...bare,random_encounters:true})).toEqual(bare);
  const save = first.get("broken-wheel")!;
  const damaged = { ...save, random_encounters: "yes", trips:save.trips!.map(t=>({...t,encounter:{id:"lost"}})) };
  const original = travel(story,{...won,resting:start.resting,quests:{...won.quests,seed:save.quests.seed}},"crossing",now,notices);
  expect(checkStorySave(story,damaged)).toEqual(original);
  expect(checkStorySave(story,{...damaged,random_encounters:true})).toEqual({...original,random_encounters:true});
  expect(checkStorySave(story,{...save,trips:[...save.trips!,save.trips![0]]})).toBeNull();
  for (const kind of ["story","sent"] as const) {
    expect(pendingRoad(travel(story,{...start,quests:{...start.quests,seed:save.quests.seed}},"crossing",now,notices,kind))).toBeUndefined();
  }
});

test("2,000 seeds × ten trips, with reloads, eligible encounters in oldest-first order and a quiet trip between", () => {
  let total = 0;
  for (let seed=0; seed<2000; seed++) {
    // Before battle, with no Bandage, no unknown places and no one resting, only three fit.
    const base = startStory(story,now);
    let s: SavedStory = { ...base,random_encounters:true,quests:{...base.quests,seed},bag:[],known:story.places!.map(p=>p.id) };
    const seen: string[] = [];
    let previous = false;
    for (let i=0; i<10; i++) {
      const to = i%2 ? "greywater" : "crossing";
      const trip = travel(story,s,to,now);
      const loaded = reload(trip);
      const id = pendingRoad(loaded)?.id;
      if (!loaded || id !== pendingRoad(trip)?.id || loaded.day !== trip.day) throw Error("Reload " + seed);
      if (id) {
        expect(previous).toBe(false);
        expect(["broken-wheel","open-toll-house","well-without-a-rope"]).toContain(id);
        if (seen.length >= 3) expect(id).toBe(seen.at(-3));
        else expect(seen).not.toContain(id);
        seen.push(id);
        total++;
      }
      previous = !!id;
      s = closeRoad(loaded);
    }
    expect(roadHistory(s)?.map(e=>e.title) ?? []).toEqual(seen.slice(-3).reverse().map(id=>events.find(e=>e.id===id)!.title));
  }
  expect(total/20000).toBeGreaterThan(.32);
  expect(total/20000).toBeLessThan(.35);
},120000);

test.each(events)("$title can be declined, or resolved once with the advertised consequences", async e => {
  const s = first.get(e.id)!;
  expect(s).toBeDefined();
  expect(reload(s)).toEqual(s);
  const passed = closeRoad(s);
  expect(reload(passed)).toEqual(passed);
  expect(passed).toEqual({...s,trips:[{...s.trips![0],encounter:{...s.trips![0].encounter,stopped:false}}]});
  expect(stopOnRoad(story,passed,notices,now)).toBeUndefined();
  const board = s.quests.board.map((o,i)=>({...o,days:i<2?1:5}));
  const save = {...s,quests:{...s.quests,board,pinned:board[0].quest}};
  let next: SavedStory;
  if (e.fight) {
    const { offer } = roadFight(save,e.id)!;
    expect(offer).toMatchObject(questScale(save,4));
    const screen = await questBattle({id:e.id,storyId:story.id,characters:[],level:offer.level,size:offer.size});
    expect(screen.title).toBe(e.title);
    expect(screen.initialState?.units.some(u=>u.faction==="enemy")).toBe(true);
    const result = settleQuest(story,save,notices,e.id,[hero],{...victory,items_used:[]},now);
    expect(result.results.paid[0].xp).toBe(baseAward(e.fight.difficulty));
    next = result.next;
    expect(next.quest_log).toMatchObject([{quest:e.id,day:save.day,title:e.title,outcome:"done"}]);
    expect(next.quests.board.some(o=>o.quest===e.id)).toBe(false);
    expect(()=>settleQuest(story,next,notices,e.id,[hero],{...victory,items_used:[]},now)).toThrow();
  } else {
    const result = stopOnRoad(story,save,notices,now)!;
    next = result.next;
    expect(result.text).toBe(e.then);
    expect(result.gain).toBeTruthy();
    expect(next.quest_log).toEqual([]);
    if (e.day) expect(next.trips![0].days).toBe(2);
    if (e.effect==="notice") {
      expect(next.quests.board).toHaveLength(6);
      expect(fillBoard(next,next.quests.chapter,notices,story)).toEqual(next.quests);
    }
  }
  if (e.cost) expect(count(next,e.cost)).toBe(count(save,e.cost)-1);
  if (e.give) expect(count(next,e.give)).toBe(count(save,e.give)+1);
  expect(next.known).toEqual(e.effect==="reveal" ? [...save.known!,"road"] : save.known);
  expect(next.day).toBe(save.day+Number(!!e.day));
  expect(next.quests.board).toContainEqual(board[0]);
  expect(next.quests.board.some(o=>o.quest===board[1].quest && o.days===1)).toBe(!e.day);
  expect(next.resting).toEqual(e.effect==="recover" ? [] : e.day ? [{...s.resting[0],left:1}] : s.resting);
  expect(roadHistory(next)).toEqual([{title:e.title,day:1,stopped:true}]);
  const turn = JSON.parse(turnText(story,next,[]).split("\n").slice(1).join("\n"));
  expect(turn.encounters).toEqual(roadHistory(next));
  expect(reload(next)).toEqual(next);
});

test("a full stash, an unanswered encounter on resting, leaving or reading, and no fights without ready members", () => {
  const s = first.get("well-without-a-rope")!;
  const full = {...s,bag:[{id:"bandage" as const,count:99}]};
  expect(stopOnRoad(story,full,notices,now)!.next.bag).toEqual(full.bag);
  for (const save of [restDay(s,notices,now,story), travel(story,s,"greywater",now,notices), openStory(story,s)]) {
    expect(roadHistory(reload(save))![0].stopped).toBe(false);
  }
  for (let seed=0;seed<100;seed++) {
    const resting = start.party.map(m=>({...start.resting[0],character:m.character}));
    expect(pendingRoad(travel(story,{...start,resting,quests:{...start.quests,seed}},"crossing",now,notices))?.fight).toBeUndefined();
  }
});

test("defeat, loss of a companion, and a sent road fight with both choices use quest rules", () => {
  const id = "cart-off-the-road", base = first.get(id)!;
  for (const mode of ["easy","standard"] as const) for (const lineup of [[guard],[hero,guard]]) {
    const save = {...base,mode};
    const {next,reset} = settleQuest(story,save,notices,id,lineup,
      {outcome:"defeat",unit_fates:{[guard]:"dead"},items_used:[]},now);
    expect(reset).toBe(mode==="standard" && lineup.includes(hero));
    expect(next.quest_log[0].dead).toEqual(!reset && mode==="standard" ? [guard] : []);
    expect(next.day).toBe(save.day+1);
    expect(next.bag).toEqual(save.bag);
    expect(reload(next)).toEqual(next);
  }
  const sent = {...base,story_mode:true};
  const result = report(sent,[hero,guard],{outcome:"victory",fates:{[guard]:"killed"}});
  expect(offerRetry(sent.party,[hero,guard],result)).toBe(false);
  const {next,results} = settleQuest(story,sent,notices,id,[hero,guard],{...result,xp:"double",enemy_shift:-2},now);
  expect(next.quest_log[0]).toMatchObject({told:true,dead:[guard],xp:"double",enemy_shift:-2});
  expect(results.paid[0].xp).toBe(baseAward("easy")*2);
  expect(reload(next)).toEqual(next);
});

test("a road fight before a stopped scene replays first and cannot reveal the story destination", () => {
  const file = storySchema.parse(stops);
  const card = advance(file,startStory(file,now),now);
  const before = continueStory(file,card,{...victory,items_used:[]},now);
  let fought = false;
  for (let seed=0;seed<300;seed++) {
    const s = travel(file,{...before,random_encounters:true,quests:{...before.quests,seed}},"road",now,notices);
    expect(s.trips!.at(-1)?.encounter?.reveal).not.toBe("town");
    const e = pendingRoad(s);
    if (!e?.fight || fought) continue;
    const {next} = settleQuest(file,s,notices,e.id,[hero,scout],{...victory,items_used:[],unit_fates:{[scout]:"dead"}},now);
    expect(next.quest_log[0]).toMatchObject({before:true,dead:[scout]});
    expect(checkStorySave(file,next)).toEqual(next);
    const entered = openStory(file,travel(file,next,"town",now,notices));
    expect(checkStorySave(file,entered)).toEqual(entered);
    fought = true;
  }
  expect(fought).toBe(true);
});

test("played story, quest and road victories offer another try only for a party death", () => {
  for (const save of [won, {...won, quests:fillBoard(won,won.quests.chapter,notices,story)}, first.get("humming-bridge")!]) {
    expect(offerRetry(save.party,[hero,guard],{...victory,unit_fates:{[guard]:"dead"}})).toBe(true);
    expect(offerRetry(save.party,[hero,guard],{...victory,unit_fates:{[guard]:"down",guest:"dead"}})).toBe(false);
    expect(offerRetry(save.party,[hero],victory)).toBe(false);
    expect(offerRetry(save.party,[hero],{...victory,outcome:"defeat"})).toBe(true);
  }
});
