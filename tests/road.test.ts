import { expect, test } from "vitest";
import { questBattle } from "../app/story/questActions";
import { notices } from "../app/story/questCatalog";
import { turnText } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { baseAward } from "../src/story/progress";
import { fillBoard, questScale, settleQuest } from "../src/story/quests";
import { advance, continueStory, offerRetry, openStory, startStory } from "../src/story/reader";
import { closeRoad, events, meetOnRoad, roadInterval, pendingRoad, roadFight, roadHistory, stopOnRoad } from "../src/story/road";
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
function walk(save: SavedStory, days: number) {
  for (let i=0; i<days; i++) save = travel(story,save,save.place === "greywater" ? "crossing" : "greywater",now);
  return save;
}
const start: SavedStory = { ...walk(won,6), random_encounters:true, resting:[
  {character:mage,left:2,fate:"downed"}, {character:scout,left:1,fate:"wounded"},
] };
const reload = (s: SavedStory) => checkStorySave(story, JSON.parse(JSON.stringify(s)))!;
const count = (s: SavedStory, id: string) => s.bag.find(b=>b.id === id)?.count ?? 0;
const first = new Map<string,SavedStory>();
for (let seed=0; seed<1000 && first.size<events.length; seed++) {
  // A previous fight puts the other group first.
  const trips = start.trips!.map((t,i)=> i || seed%2 ? t :
    {...t,encounter:{id:"wolves-at-the-milestone",stopped:false,level:5,size:4}});
  const save = travel(story,{...start,trips,quests:{...start.quests,seed}},"crossing",now,notices);
  const e = pendingRoad(save);
  if (e && !first.has(e.id)) first.set(e.id, save);
}

test("1.17 opens with the switch off, as does a story without places. Bad road fields cost no days", () => {
  const off = checkStorySave(story,{...won,schema_version:"1.17"});
  expect(off).toEqual(won);
  const plain = passAtDusk18();
  const bare = startStory(plain,now);
  expect(checkStorySave(plain,{...bare,random_encounters:true})).toEqual(bare);
  // On 4357265 this seed offered the wheel on day 1 and the courier on day 3.
  const base = {...won,resting:start.resting,quests:{...won.quests,seed:1791}};
  const original = travel(story,base,"crossing",now,notices);
  const save: SavedStory = {...original,random_encounters:true,trips:[{...original.trips![0],encounter:{id:"broken-wheel"}}]};
  expect(reload(save)).toEqual(save);
  const second = travel(story,closeRoad(save),"greywater",now,notices);
  const third = travel(story,second,"crossing",now,notices);
  third.trips!.at(-1)!.encounter = {id:"limping-courier",stopped:false};
  expect(reload(third)).toEqual(third);
  const damaged = { ...save, random_encounters: "yes", trips:save.trips!.map(t=>({...t,encounter:{id:"lost"}})) };

  expect(checkStorySave(story,damaged)).toEqual(original);
  expect(checkStorySave(story,{...damaged,random_encounters:true})).toEqual({...original,random_encounters:true});
  expect(checkStorySave(story,{...save,trips:[...save.trips!,save.trips![0]]})).toBeNull();
  for (const kind of ["story","sent"] as const) {
    expect(pendingRoad(travel(story,{...start,quests:{...start.quests,seed:save.quests.seed}},"crossing",now,notices,kind))).toBeUndefined();
  }
});

test("2,000 seeds × 40 trips of one to four days, reloading each time, alternate on the first due trip", () => {
  const file = storySchema.parse({...input,places:input.places.map((p,i,list)=>({
    ...p,known:true,near:list.slice(i+1,i+2).map(n=>n.id),
  }))});
  const base = jumpToScene(file,"report",now,"standard")!;
  const firstDraw = [0,0,0,0], later = [0,0,0,0];
  const groups = [events.filter(e=>e.fight),events.filter(e=>!e.fight && (!e.effect || e.effect==="notice"))];
  const route = [1,3,0,4,0]; // legs of 1, 2, 3, 4 and 4 days
  for (let seed=0; seed<2000; seed++) {
    let s: SavedStory = {...base,random_encounters:true,quests:{...base.quests,seed}};
    let due = roadInterval(seed), days = 0, group = 0;
    firstDraw[due-3]++;
    const seen = new Map<string,number>();
    for (let i=0; i<40; i++) {
      const to = file.places![route[i%route.length]].id;
      const trip = travel(file,s,to,now);
      const loaded = checkStorySave(file,JSON.parse(JSON.stringify(trip)))!;
      if (!loaded) throw Error("Save refused " + seed);
      const event = pendingRoad(loaded);
      if (event?.id !== pendingRoad(trip)?.id || loaded.day !== trip.day) throw Error("Reload " + seed);
      days += trip.day-s.day;
      if (!!event !== (days>=due)) throw Error("Wrong trip " + seed);
      if (event) {
        if (days<3 || !!event.fight !== (group===0)) throw Error("Spacing or group " + seed);
        const last = (id:string) => seen.get(id) ?? -1;
        if (groups[group].some(e=>last(e.id)<last(event.id))) throw Error("Repeated too soon " + seed);
        seen.set(event.id,i);
        due = roadInterval(seed,s.day);
        later[due-3]++;
        days = 0;
        group = 1-group;
      }
      s = closeRoad(loaded);
    }
  }
  for (const counts of [firstDraw,later]) for (const n of counts) {
    const share = n/counts.reduce((a,b)=>a+b);
    expect(share).toBeGreaterThan(.15);
    expect(share).toBeLessThan(.35);
  }
},240000);

test("before battle only suitable help comes, oldest first, and below level four no deserters come", () => {
  let save: SavedStory = {...startStory(story,now),random_encounters:true,bag:[],known:story.places!.map(p=>p.id)};
  const seen: string[] = [];
  let low: SavedStory = {...start,progress:start.progress.map(p=>({...p,level:3}))};
  const fights = new Set<string>();
  for (let i=0; i<120; i++) {
    save = walk(save,1);
    const id = pendingRoad(save)?.id;
    if (id) {
      expect(["broken-wheel","open-toll-house","well-without-a-rope"]).toContain(id);
      if (seen.length >= 3) expect(id).toBe(seen.at(-3));
      else expect(seen).not.toContain(id);
      seen.push(id);
    }
    save = closeRoad(save);
    low = walk(low,1);
    const e = pendingRoad(low);
    if (e?.fight) fights.add(e.id);
  }
  expect(seen.length).toBeGreaterThan(3);
  expect(roadHistory(save)?.map(e=>e.title)).toEqual(seen.slice(-3).reverse().map(id=>events.find(e=>e.id===id)!.title));
  expect(fights.size).toBe(7);
  expect(fights.has("fire-without-badges")).toBe(false);
});

test("quiet days count, a missed draw remains due, but sent and story trips do not count", () => {
  const off = walk(won,10);
  expect(off.trips!.every(t=>!t.encounter)).toBe(true);
  const quiet = meetOnRoad(story,{...off,random_encounters:true},notices,events.filter(e=>e.effect==="recover"));
  expect(pendingRoad(quiet)).toBeUndefined();
  const next = walk(quiet,1);
  expect(next.trips!.filter(t=>t.encounter)).toHaveLength(1);
  const due = roadInterval(next.quests.seed,off.day);
  const away = travel(story,next,"greywater",now,undefined,"sent");
  const back = travel(story,away,"crossing",now,undefined,"story");
  const early = walk(back,due-1);
  expect(early.trips!.filter(t=>t.encounter)).toHaveLength(1);
  const follow = pendingRoad(walk(early,1));
  expect(follow).toBeDefined();
  expect(follow?.fight).toBeUndefined();
});

test("switching on changes only the encounter, and the day spent stopping is outside the next interval", () => {
  const {random_encounters, ...off} = start;
  const plain = travel(story,off,"crossing",now,notices);
  const on = travel(story,start,"crossing",now,notices);
  const trips = on.trips!.map(({encounter,...t})=>t);
  expect({...on,trips}).toEqual({...plain,random_encounters});
  const wheel = first.get("broken-wheel")!;
  const helped = stopOnRoad(story,wheel,notices,now)!.next;
  const passed = closeRoad(wheel);
  const days = roadInterval(wheel.quests.seed,wheel.trips!.at(-1)!.day);
  for (const s of [helped,passed]) {
    const early = walk(s,days-1);
    expect(roadHistory(early)).toEqual(roadHistory(s));
    expect(pendingRoad(early)).toBeUndefined();
    expect(pendingRoad(walk(early,1))?.fight).toBeDefined();
  }
});

test.each(events)("$title can be declined, or resolved once with the advertised consequences", async e => {
  const s = first.get(e.id)!;
  expect(s).toBeDefined();
  expect(reload(s)).toEqual(s);
  const passed = closeRoad(s);
  expect(reload(passed)).toEqual(passed);
  expect(passed).toEqual({...s,trips:[...s.trips!.slice(0,-1),{...s.trips!.at(-1)!,encounter:{...s.trips!.at(-1)!.encounter,stopped:false}}]});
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
    if (e.day) expect(next.trips!.at(-1)!.days).toBe(2);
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
  expect(roadHistory(next)).toEqual([{title:e.title,day:s.day-1,stopped:true},...roadHistory(s) ?? []]);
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
  let before = continueStory(file,card,{...victory,items_used:[]},now);
  for (let i=0;i<6;i++) before = travel(file,before,i%2 ? "camp" : "road",now);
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

test.each(["farmer-in-the-tree","a-new-toll","hawks-over-the-fish-cart","fire-without-badges"])(
  "%s scales, records a loss and handles a death without paying gear", async id => {
    const save = first.get(id)!;
    for (const level of [1,6,12,20]) {
      const screen = await questBattle({id,storyId:story.id,characters:[],level,size:4});
      expect(screen.title).toBe(pendingRoad(save)!.title);
    }
    for (const outcome of ["victory","defeat"] as const) {
      const {next} = settleQuest(story,save,notices,id,[guard],
        {outcome,unit_fates:{[guard]:"dead"},items_used:[]},now);
      expect(next.quest_log[0].dead).toEqual([guard]);
      expect(next.gear).toEqual(save.gear);
      expect(reload(next)).toEqual(next);
    }
  });
