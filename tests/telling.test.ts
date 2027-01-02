import { expect, test } from "vitest";
import { notices } from "../app/story/questCatalog";
import { stories } from "../src/story/catalog";
import { advance, choose, continueBattle, pendingBattle, startStory, enterStoryScene } from "../src/story/reader";
import { storySchema, type BattleInstruction, type SavedStory } from "../src/story/schema";
import { browserStory, prepareStoryScreen } from "../src/story/storyBattle";
import { checkStorySave } from "../src/story/storage";
import { defaultLineup } from "../src/story/party";
import { skipLineup } from "../src/story/playtestBattle";
import { jumpToScene } from "../src/story/playtestJump";
import { turnText } from "../src/story/playtest";
import { fallenMembers, settleQuest } from "../src/story/quests";
import { afterBattle, available, chance, contradiction, otherFates, remedy, report, restDay, suggest,
  treat, writtenWords, type Fate } from "../src/story/telling";
import fixture from "./fixtures/ridge.json";

const story = stories[0];
const now = "2026-12-30T12:00:00Z";
const start = startStory(story,now);
const card = { ...choose(story,{ ...start, line_index: 8 },"hold",now), line_index: 6, story_mode: true };
const battle = pendingBattle(story,card)!;
const ids = card.party.map(m => m.character);
const [hero,guard,scout,mage] = ids;
const check = (save: unknown) => checkStorySave(story, save);
const rescue = notices.find(q => q.id === "the-tinkers-daughter")!;
const offer = { quest: rescue.id, level: 6, size: 4, days: 4 };
const won = jumpToScene(story,"hold_victory",now,"standard",true)!;
const board = { ...won, quests: { ...won.quests, board: [offer] } };
const sent = (s: SavedStory, fates: Record<string,Fate>, victory = true) =>
  report(s,Object.keys(fates),{ outcome:victory?"victory":"defeat", fates, words:"  We held. " });
const fought = { outcome:"defeat", turns:5, items_used:[], unit_fates:{hero:"down"} } as const;

test.each([
  ["easy",95,2,10], ["even",85,6,25], ["hard",70,10,40],
  ["horde",70,9,35], ["mini-boss",70,10,40], ["boss",55,13,50],
] as const)("%s chances and fate shares", (difficulty,base,down,hurt) => {
  expect(chance(difficulty,5,[5,5],2)).toBe(base);
  expect(chance(difficulty,5,[4,5],3)).toBe(base-15);
  expect(chance(difficulty,5,[6],1)).toBe(Math.min(98,base+10));
  expect(chance(difficulty,1,[40],1)).toBe(98);
  expect(chance(difficulty,40,[1],8)).toBe(20);
  const counts = { victory: { total:0, downed:0, wounded:0 }, defeat:{total:0,downed:0,wounded:0} };
  const fight = { ...battle, level: 5 };
  for (let seed=0;seed<10000;seed++) {
    const { account } = suggest({...card,quests:{...card.quests,seed}},fight,ids,{...rescue,difficulty});
    const row = counts[account.outcome];
    for (const fate of Object.values(account.fates)) {
      row.total++;
      if (fate === "killed") throw Error("Suggested death");
      if (fate !== "unhurt") row[fate]++;
    }
  }
  expect(Math.abs(counts.victory.total/400-base)).toBeLessThan(2);
  for (const [row,d,w] of [[counts.victory,down,hurt],[counts.defeat,30,50]] as const) {
    expect(Math.abs(100*row.downed/row.total-d)).toBeLessThan(4);
    expect(Math.abs(100*row.wounded/row.total-w)).toBeLessThan(4);
  }
});

test("same suggestion across reload, independent of party order and board draws", () => {
  const before = structuredClone(card);
  expect(suggest(card,battle,ids)).toEqual(suggest(check(card)!,battle,[...ids].reverse()));
  expect(suggest(board,battle,ids,rescue)).toEqual(suggest(check(board)!,battle,ids,rescue));
  expect(card).toEqual(before);
  expect(start).toMatchObject({story_mode:false, resting:[], rest_days:[]});
  expect(continueBattle(story,card,{...fought,items_used:[]},now).save).toBe(card);
});

test.each(["easy","standard"] as const)("sent quests on %s keep survivors, half pay, permanent deaths and story words", mode => {
  const save = {...board,mode};
  const fates = { [hero]:"wounded", [guard]:"downed", [scout]:"killed", [mage]:"unhurt" } as const;
  for (const victory of [true,false]) {
    const {next,reset,results} = settleQuest(story,save,notices,rescue.id,ids,sent(save,fates,victory),now);
    expect(reset).toBe(false);
    expect(next.day).toBe(2);
    expect(results.paid.map(p=>p.xp)).toEqual(Array(3).fill(victory?100:50));
    expect(next.party.some(m=>m.character===scout)).toBe(false);
    expect(next.resting).toEqual([{character:hero,fate:"wounded",left:1},{character:guard,fate:"downed",left:2}]);
    expect(next.quest_log[0]).toMatchObject({told:true,wounded:[hero],down:[guard],dead:[scout],words:"We held."});
    expect(results.found).toBe(victory?"smelling_salts":undefined);
    if (!victory) expect(next.bag).toEqual(save.bag);
    expect(check(next)).toEqual(next);
  }
  expect(settleQuest(story,save,notices,rescue.id,ids,{...fought,items_used:[]},now).reset).toBe(mode==="standard");
  expect(()=>sent(save,{[hero]:"killed"})).toThrow();
});

test.each([
  [guard,"wounded","hold_victory"], [guard,"downed","hold_victory_aldric"],
  [hero,"downed","hold_victory_player"], [scout,"killed","hold_victory_mira_dead"],
] as const)("story exit for %s %s and no counted turns", (id,fate,scene) => {
  const easy = {...card,mode:"easy" as const};
  const {save,paid} = continueBattle(story,easy,sent(easy,{[id]:fate}),now);
  expect(save.scene_id).toBe(scene);
  expect(save.battles[0]).toMatchObject({turns:null,told:true,words:"We held."});
  expect(paid.length).toBe(fate==="killed"?3:4);
  expect(save.party.some(m=>m.character===id)).toBe(fate!=="killed");
  expect(save.bag).toEqual(easy.bag);
  expect(check(save)).toEqual(save);
});

test("a sent story result lists only the party members killed, as they were before departure", () => {
  const before = structuredClone(card);
  before.progress.find(p => p.character === scout)!.level = 20;
  before.setups = [{ character: scout, setup: { promotion: "unit_scout:ranger", weapon: "bow" }, loadouts: [] }];
  for (const fate of ["downed", "killed"] as const) {
    const { save } = continueBattle(story, before, sent(before, { [scout]: fate }), now);
    const record = save.battles.at(-1)!;
    expect(record.told).toBe(true);
    expect(fallenMembers(story, before, record.dead, 5)).toEqual(fate === "killed" ? [{
      character: scout, name: "Mira", rosterRef: "unit_scout", promotedLetters: "RA", job: "Ranger", level: 20,
    }] : []);
    expect(save).not.toHaveProperty("fallen");
  }
});

test("Standard sent defeat takes its exit and pays, with wounds, recovery and words in Copy my turn", () => {
  const {save,paid} = continueBattle(story,card,sent(card,{[hero]:"wounded"},false),now);
  expect(save.scene_id).toBe("hold_defeat");
  expect(paid.map(p=>p.xp)).toEqual([50,50,50,50]);
  const day = restDay({...save,quests:{...save.quests,board:[offer]}},notices,now);
  const next = settleQuest(story,day,notices,rescue.id,[guard],sent(day,{[guard]:"downed"}),now).next;
  expect(writtenWords(story,next)).toEqual([{title:rescue.title,words:"We held."},{title:"Hold the Pass",words:"We held."}]);
  const turn = JSON.parse(turnText(story,next,[]).split("\n").slice(1).join("\n"));
  expect(turn).toMatchObject({story_mode:true,resting:next.resting,days_rested:1,
    arrived_by:{told:true,wounded:[hero],words:"We held."},quests:[{told:true,words:"We held."}]});
  expect(check(next)).toEqual(next);
});

test("ambush goal and other characters are available only after sending", () => {
  const ridge = storySchema.parse(fixture);
  const fight = ridge.scenes[0].next as BattleInstruction;
  fight.encounter!.ambush = true;
  fight.encounter!.goal = {type:"defeat_leader"};
  const page = browserStory(ridge,[]);
  expect((page.scenes[0].next as BattleInstruction).encounter).not.toHaveProperty("cast");
  expect(JSON.stringify(prepareStoryScreen(ridge,fight))).not.toContain("Bandit Captain");
  expect(otherFates(fight,"victory")).toEqual({watch:"downed",guide:"unhurt"});
  expect(otherFates(fight,"defeat")).toEqual({watch:"unhurt",guide:"downed"});
  for (const [id,fate] of [["watch","unhurt"],["guide","killed"]] as const) {
    expect(contradiction(fight,{outcome:"victory",fates:{...otherFates(fight,"victory"),[id]:fate}})?.character).toBe(id);
  }
  const save = advance(ridge,startStory(ridge,now,"easy",true),now);
  for (const who of ["watch","guide"]) {
    fight.defeat = [{if_dead:who,goto:"lost"},{if_down:who,goto:"hurt"},{goto:"done"}];
    for (const id of ["lost","hurt"]) if (!ridge.scenes.some(s=>s.id===id)) ridge.scenes.push({...ridge.scenes[1],id});
    for (const fate of ["downed","killed"] as const) {
      const result = report(save,["traveller"],{outcome:"defeat", fates:{[who]:fate}});
      const next = continueBattle(ridge,save,result,now).save;
      expect(next.scene_id).toBe(fate==="downed"?"hurt":"lost");
      expect(next.party).toEqual(save.party);
      expect(fallenMembers(ridge, save, next.battles[0].dead, 5)).toEqual([]);
      expect(next.resting).toEqual([]);
      expect(checkStorySave(ridge,next)).toEqual(next);
    }
  }
});

test("required members keep their rest, optional ones may fill holes only, quests may have nobody", () => {
  const resting = ids.map(character=>({ character,fate:"downed" as const,left:2 }));
  const tired = {...card,resting,story_mode:false};
  expect(available(card.party,{optionalHero:true},resting)).toEqual([]);
  expect(skipLineup(story,tired,battle).map(m=>m.character)).toEqual(ids.slice(0,3));
  expect(available(card.party,battle,resting)).toEqual(card.party);
  const full = {...battle,required:[],lineup:{max:2}};
  expect(available(card.party,full,resting.slice(0,3)).map(m=>m.character)).toEqual([hero,mage]);
  expect(defaultLineup(available(card.party,full,resting.slice(0,3),true),full)).toEqual([hero,mage]);
  const summary = {outcome:"victory" as const,turns:3,unit_fates:{hero:"down" as const}};
  const next = continueBattle(story,tired,summary,now).save;
  expect(next.resting.map(r=>r.left)).toEqual([2,2,2,1]);
  expect(continueBattle(story,card,summary,now).save.resting).toEqual([{character:hero,fate:"downed",left:2}]);
  expect(afterBattle(resting,[guard],[],[],{told:true,wounded:[guard]})[1]).toEqual(resting[1]);
  expect(afterBattle([{character:guard,fate:"wounded",left:1}],[guard],[],[guard],{told:true,wounded:[]})[0].left).toBe(2);
  const leaving = structuredClone(story);
  const end = leaving.scenes.find(s=>s.id===won.scene_id)!;
  end.remember = [{type:"leave",character:mage}];
  const entered = enterStoryScene(leaving,{...won,remembered:won.remembered.filter(id=>id!==end.id),resting});
  expect(entered.resting.some(r=>r.character===mage)).toBe(false);
});

test("treatment spends the smallest matching item; days and fought quests advance only absent members", () => {
  const resting: SavedStory["resting"] = [{character:guard,fate:"wounded",left:1},{character:mage,fate:"downed",left:2}];
  const tired = {...board,resting};
  expect(remedy(tired,guard)?.id).toBe("bandage");
  const healed = treat(tired,guard,now);
  expect(healed.bag.find(s=>s.id==="bandage")!.count).toBe(1);
  expect(treat(healed,mage,now).bag.some(s=>s.id==="smelling_salts")).toBe(false);
  expect(treat(healed,mage,now).resting).toEqual([]);
  expect(()=>settleQuest(story,tired,notices,rescue.id,[guard],{...fought,items_used:[]},now)).toThrow();
  const first = restDay(tired,notices,now);
  expect(first.resting).toEqual([{...resting[1],left:1}]);
  expect(first.quests.board[0].days).toBe(3);
  const second = settleQuest(story,first,notices,rescue.id,[hero],{...fought,items_used:[]},now).next;
  expect(second.resting).toEqual([]);
  const third = restDay(second,notices,now);
  expect(third.rest_days).toEqual([1,3]);
  expect(third.day).toBe(4);
  expect(third.bag).toEqual(board.bag);
  expect(check(third)).toEqual(third);
  expect(check({...third,rest_days:[2,3]})).toBeNull();
});

test("1.10 deaths migrate, unknown rests drop, malformed records cannot load", () => {
  const past = settleQuest(story,board,notices,rescue.id,[mage],{...fought,unit_fates:{[mage]:"dead"},items_used:[]},now).next;
  const {resting,story_mode,rest_days,mode_changed,gear,...old}=past;
  const save = check({...old,schema_version:"1.10"})!;
  expect(past.gold).toBe(197);
  expect(save).toEqual({...past,story_mode:false,gold:225});
  const row = {character:mage,fate:"wounded",left:1};
  expect(check({...save,resting:[row]})).toEqual(save);
  for (const bad of [[row,row],[{...row,left:2}]]) expect(check({...save,resting:bad})).toBeNull();
  for (const extra of [{words:"No"},{wounded:[]},{told:true,wounded:[guard]},{told:true,wounded:[mage]}]) {
    expect(check({...save,quest_log:[{...save.quest_log[0],...extra}]})).toBeNull();
  }
  const log = {...save.battles[0],told:true};
  expect(check({...save,battles:[log]})).toBeNull();
  expect(jumpToScene(story,"hold",now,"standard",true)).toMatchObject({story_mode:true,day:1,resting:[],rest_days:[]});
});
