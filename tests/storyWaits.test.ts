import { expect, test } from "vitest";
import { notices } from "../app/story/questCatalog";
import { resumePaste, turnText, withOpenEnds } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { fillBoard, settleQuest } from "../src/story/quests";
import { advance, choose, continueStory, currentLine, earlierLines, nextChapter, openStory, pendingBattle,
  readScene, resumeReading, startStory, visibleChoices } from "../src/story/reader";
import { storySchema, type SavedStory, type Story } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { storytellerHelp } from "../src/story/storytellerHelp";
import { addRequest, requestsLeft, storytellers } from "../src/story/storytellers";
import { report, restDay } from "../src/story/telling";
import { direction, travel, travelHint } from "../src/story/trips";
import raw from "./fixtures/story-waits.json";

const now = "2026-12-01T00:00:00Z";
const story = storySchema.parse(raw);
const win = { outcome: "victory", turns: 2, unit_fates: {} } as const;
const card = advance(story,startStory(story,now,"easy",true),now);
const stopped = continueStory(story,card,win,now);
const arrived = travel(story,stopped,"town",now);
const entered = openStory(story,arrived);
const hero = "char_player", scout = "char_mira", guard = "char_aldric", recruit = "char_tobin";

function roundTrip(file: Story, save: SavedStory) {
  expect(checkStorySave(file, JSON.parse(JSON.stringify(save)))).toEqual(save);
  return save;
}

test("victory, defeat, told results and filled open ends enter locally or carried, otherwise stop", () => {
  const draft = withOpenEnds({...raw, scenes:raw.scenes.slice(0,1)});
  const partial = storySchema.parse(draft.story);
  const placeholder = continueStory(partial,card,win,now);
  for (const where of [{at:"camp"}, {at:"town"}, {at:"town",carried:true}]) {
    const file = storySchema.parse({...raw,scenes:raw.scenes.map((s,i)=>i===1 ? {...s,spot:undefined,...where} : s)});
    const wait = where.at === "town" && !where.carried;
    const filled = resumePaste(file,draft.openEnds,[],placeholder,now,"The signal");
    expect(filled.restarted).toBe(false);
    for (const save of [filled.save,continueStory(file,card,win,now),
      continueStory(file,card,{...win,outcome:"defeat"},now),
      continueStory(file,card,report(card,[hero],{outcome:"defeat",fates:{[hero]:"downed"}}),now,[hero])]) {
      expect(save.battles).toHaveLength(1);
      expect(save.after).toBe(wait ? "gate" : undefined);
      expect(save.day).toBe(where.carried ? 3 : 1);
      expect(save.party).toHaveLength(wait ? 3 : 4);
      expect(save.pins).toHaveLength(wait ? 0 : 1);
      roundTrip(file,save);
    }
  }
});

test("arrival, reload and reading the save leave all entry effects for one opening", () => {
  expect(stopped.known).toEqual(card.known);
  expect(stopped.place).toBe("camp");
  expect(arrived.place).toBe("town");
  for (const save of [stopped,arrived]) {
    roundTrip(story,save);
    expect(resumeReading(story,save)).toBe(save);
    expect(advance(story,save,now)).toBe(save);
    expect(readScene(story,save).id).toBe("gate");
    expect(earlierLines(story,save)).toEqual(raw.scenes[0].lines);
    expect(currentLine(story,save)).toBeNull();
    expect(visibleChoices(story,save)).toEqual([]);
    expect(pendingBattle(story,save)).toBeNull();
    expect(save).toMatchObject({party:card.party,bag:card.bag,pins:[],notes:[],recaps:[],attempted_pins:[]});
    expect(save.known).not.toContain("mine");
    expect(JSON.parse(turnText(story,save,[]).split("\n").slice(1).join("\n"))).toMatchObject({
      entered:false,waiting_for:"report",chapter:"The signal",
    });
  }
  expect(openStory(story,stopped)).toBe(stopped);
  expect(entered.after).toBeUndefined();
  expect(entered).toMatchObject({bag:[{count:3}],notes:[{id:"lamp"}],pins:[{scene_id:"report"}],recaps:[{chapter:1}]});
  expect(entered.known).toContain("mine");
  expect(entered.party.at(-1)?.character).toBe(recruit);
  expect(openStory(story,roundTrip(story,entered))).toBe(entered);
  expect(jumpToScene(story,"report",now)!.trips).toEqual(arrived.trips);
});

test("the chapter, requests, floor and board turn over only after opening", () => {
  const file = structuredClone(story);
  const fight = file.scenes[0].next;
  if (fight.type !== "battle") throw Error();
  fight.level = 12;
  let save = jumpToScene(file,"bell",now)!;
  save.progress[0].level = 1;
  save.progress[0].xp = 0;
  save.quests = fillBoard(save,"The signal",notices,file);
  for (let i=0;i<5;i++) save = addRequest(save,"The signal","More",now);
  const closed = advance(file,save,now);
  const wait = nextChapter(file,closed,now);
  expect(wait.recaps[0].finished).toBe(true);
  expect(wait.quests).toEqual(save.quests);
  expect(wait.progress[0].level).toBe(1);
  expect(requestsLeft(wait,readScene(file,wait).chapter)).toBe(0);
  const here = roundTrip(file,travel(file,roundTrip(file,wait),"camp",now));
  expect(readScene(file,here).chapter).toBe("The signal");
  const opened = roundTrip(file,openStory(file,here));
  expect(requestsLeft(opened,readScene(file,opened).chapter)).toBe(5);
  expect(opened.quests).toMatchObject({chapter:"The watch",board:[]});
  expect(opened.progress[0].level).toBe(7);
});

function quest(file: Story, save: SavedStory, kill=false) {
  const quest = "a-purse-in-the-mud";
  const offer = {quest,size:3,level:5,days:5,at:save.place};
  const lineup = kill ? [hero,scout] : [hero];
  const result = report(save,lineup,{outcome:"victory",fates:kill ? {[hero]:"unhurt",[scout]:"killed"} : {[hero]:"unhurt"}});
  return settleQuest(file,{...save,quests:{...save.quests,board:[offer]}},notices,quest,lineup,result,now).next;
}

test.each([guard,scout])("waiting quests precede the departure of %s and a recruit", character => {
  const file = structuredClone(story);
  file.scenes[1].remember!.unshift({type:"leave",character});
  const first = roundTrip(file,quest(file,stopped,true));
  expect(first.quest_log[0].before).toBe(true);
  const second = roundTrip(file,quest(file,roundTrip(file,restDay(first,notices,now,file))));
  const here = roundTrip(file,travel(file,second,"town",now));
  const opened = roundTrip(file,openStory(file,here));
  expect(opened.party.map(p=>p.character)).toEqual(character===guard ? [hero,recruit] : [hero,guard,recruit]);
  const forged = structuredClone(opened);
  forged.quest_log[1].lineup = [recruit];
  expect(checkStorySave(file,forged)).toBeNull();
  const later = roundTrip(file,quest(file,opened));
  expect(later.quest_log.at(-1)?.before).toBeUndefined();
});

test("a later death cannot redirect either condition of a decided exit", () => {
  const file = structuredClone(story);
  file.scenes[0].next = {...raw.scenes[0].next, type:"battle", victory:"fork",defeat:"fork"} as Story["scenes"][number]["next"];
  file.scenes.push({...file.scenes[0],id:"fork",next:{type:"goto",scene:[
    {if_dead:scout,goto:"return"},{if_absent:scout,goto:"bell"},{goto:"report"},
  ]}});
  const fork = continueStory(file,card,win,now);
  const wait = roundTrip(file,advance(file,fork,now));
  expect(wait.after).toBe("fork");
  const gone = roundTrip(file,quest(file,wait,true));
  const opened = roundTrip(file,openStory(file,travel(file,gone,"town",now)));
  expect(opened.scene_id).toBe("report");
});

test("old saves and damaged stops reopen without double entry", () => {
  for (const save of [card,entered]) {
    expect(checkStorySave(story,{...save,schema_version:"1.16"})).toEqual(save);
    expect(checkStorySave(story,{...save,after:"lost"})).toEqual(save);
  }
  for (const after of ["lost","bell",null,42]) {
    expect(checkStorySave(story,{...stopped,after})).toEqual(stopped);
    expect(checkStorySave(story,{...arrived,after})).toEqual(entered);
  }
});

test("all voices give only the road, then reading on arrival, with endings first", () => {
  const away = travel(story,card,"road",now);
  expect(travelHint(story,away)?.description).toBe("A battle is ahead there · 1 day south");
  const choice = travel(story,advance(story,entered,now),"road",now);
  expect(travelHint(story,choice)?.description).toContain("A choice waits there");
  expect(travelHint(story,travel(story,entered,"road",now))?.description).toContain("The scene is not over");
  const bell = advance(story,choose(story,advance(story,entered,now),"light",now),now);
  expect(travelHint(story,travel(story,bell,"road",now))?.description).toContain("The chapter ends there");
  for (const teller of storytellers) {
    const help = (s:SavedStory,ends:string[]=[]) => storytellerHelp(story,{...s,storyteller:teller.id},ends);
    expect(help(stopped,["report"])).toEqual({text:teller.away.replace("{place}","Mossgate").replace("{days}","2 days"),
      rows:[],trip:{place:"Mossgate",days:"2 days",description:"The Market · 2 days north"}});
    expect(help(away).text).toBe(teller.away.replace("{place}","Pine Camp").replace("{days}","1 day"));
    expect(help(arrived)).toEqual({text:teller.reading.replace("{place}","Mossgate"),rows:[]});
    expect(help(away,["gate"]).text).toBe(teller.open);
    expect(help({...away,finished:true}).text).toBe(teller.finished);
  }
});

test("directions from a non-start place use only the two saved cells", () => {
  for (const row of [-1,0,1]) for (const column of [-1,0,1]) {
    const map = [{id:"road",column:0,row:0},{id:"town",column,row}];
    if (column || row) expect(direction(story,{place:"road",map},"town")).toBe(
      ["north","","south"][row+1]+["west","","east"][column+1]);
  }
});

test("300 seeded stories with stops, rests, quests and trips survive every reload", () => {
  for (let seed=1;seed<=300;seed++) {
    let n=seed;
    const draw = () => (n = Math.imul(n,1664525)+1013904223 >>> 0);
    const file = structuredClone(story);
    file.id += seed;
    file.places![2].direction = (["n","se","nw"] as const)[draw()%3];
    if (draw()%3===0) file.places![0].near!.push("town");
    const initial = startStory(file,now,"easy",true);
    initial.quests.seed = seed;
    let save = roundTrip(file,continueStory(file,advance(file,initial,now),win,now));
    for (let i=0;i<4;i++) {
      const action = draw()%3;
      save = roundTrip(file,action===0 ? restDay(save,notices,now,file) : action===1 ? quest(file,save)
        : travel(file,save,["road","town","camp"][draw()%3],now,notices));
    }
    const here = roundTrip(file,travel(file,save,"town",now,notices));
    roundTrip(file,openStory(file,here));
  }
},60000);

test("two silent scenes each wait for their own place before continuing to a third", () => {
  const file = structuredClone(story);
  const [gate, market, tower] = file.scenes;
  market.lines = tower.lines = [{speaker:scout,expression:"neutral",text:"Where are we?"}];
  market.next = {type:"goto",scene:tower.id};
  tower.at = "road";
  tower.next = {type:"goto",scene:"return"};
  const first = continueStory(file,advance(file,startStory(file,now),now),{...win,unit_fates:{[scout]:"dead"}},now);
  expect(first.after).toBe(gate.id);
  let save = roundTrip(file,first);
  for (const [place,scene] of [["town","bell"],["road","return"],["camp","return"]]) {
    const arrival = roundTrip(file,travel(file,save,place,now));
    save = roundTrip(file,openStory(file,arrival));
    expect(save.scene_id).toBe(scene);
    expect(!!save.after).toBe(place!=="camp");
  }
  expect(save.trips?.map(t=>t.to)).toEqual(["town","road","camp"]);
  expect(currentLine(file,save)).toEqual(raw.scenes[3].lines[0]);
});

test("a damaged stop on a now local scene still applies entry exactly once", () => {
  const file = structuredClone(story);
  file.scenes[1].at = "camp";
  delete file.scenes[1].spot;
  const same = checkStorySave(file,stopped)!;
  expect(same.after).toBeUndefined();
  expect(same.party.at(-1)?.character).toBe(recruit);
  expect(same.bag[0].count).toBe(3);
  roundTrip(file,same);
});

test("a remote battle is inaccessible until opening, even when its only speaker has died", () => {
  const file = structuredClone(story);
  file.scenes[1].lines = [{speaker:scout,expression:"neutral",text:"A signal."}];
  file.scenes[1].next = file.scenes[0].next;
  const wait = continueStory(file,{...card,mode:"standard"},{...win,unit_fates:{[scout]:"dead"}},now);
  const here = travel(file,wait,"town",now);
  for (const save of [wait,here]) {
    expect(pendingBattle(file,save)).toBeNull();
    expect(continueStory(file,save,win,now)).toBe(save);
  }
  expect(pendingBattle(file,openStory(file,here))).toEqual(file.scenes[1].next);
});
