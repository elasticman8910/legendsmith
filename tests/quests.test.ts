import { expect, test } from "vitest";
import { quests, notices } from "../app/story/questCatalog";
import { questBattle, revealQuest } from "../app/story/questActions";
import { passAtDusk18 } from "./fixtures/passAtDusk";
import { stories } from "../src/story/catalog";
import { questSchema, fillBoard, settleQuest, dusk } from "../src/story/quests";
import { advance, currentScene, choose, continueStory, startStory, fitsStory } from "../src/story/reader";
import { checkStorySave } from "../src/story/storage";
import { defaultLineup, validLineup, toggleMember } from "../src/story/party";
import { fieldParty } from "../src/story/lineupBattle";
import { expectedLevel, startLevel } from "../src/story/progress";
import { jumpToScene } from "../src/story/playtestJump";
import { resumePaste, turnText, withOpenEnds } from "../src/story/playtest";
import { storySchema, type SavedStory, type BattleInstruction } from "../src/story/schema";
import { resolveBattle } from "../src/engine/core/resolution";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fitCast } from "../src/translate/encounter";

const now = "2026-12-01T00:00:00Z";
const story = stories[0];
const start = startStory(story,now);
const won = jumpToScene(story,"hold_victory",now)!;
const chapter = currentScene(story,won).chapter;
const ready = { ...won, quests: fillBoard(won,chapter,notices) };
const request = { storyId: story.id, characters: story.characters.map(({id,name}) => ({id,name})) };
const summary = { outcome: "victory", unit_fates: {}, turns: 8 } as const;
const rescue = "the-tinkers-daughter";
const load = (save: unknown) => checkStorySave(story,save,undefined,notices);
const offer = { quest: rescue, days: 3, size: 4, level: 6 };
const lineup = ready.party.map(m => m.character);

test("40 strict quest records, protected guests and no story exits", () => {
  expect(quests).toHaveLength(40);
  expect(notices.find(q => q.id === "the-old-soldier")?.hook)
    .toBe("He held the door so that the others could leave.");
  expect(notices.filter(n => n.paw)).toHaveLength(11);
  for (const extra of [{extra:true},{id:"wrong"},{item:"unknown"},{guest:"Wrong"},
    {fight:{...quests[0].fight,cast:[{class:"unit_guard",flees:true}]}}])
    expect(questSchema.safeParse([{...quests[0],...extra}]).success).toBe(false);
  expect(JSON.stringify(notices)).not.toMatch(/"cast"|Highwayman|Footpad|Night Stalker|quest_named|quest_guest/);
});

test.each(quests)("$id fields every size at its floor, 5, 10, 13, 20 and 40", async q => {
  for (const level of [q.from,5,10,13,20,40]) for (let size=1;size<=q.max;size++) {
    const input = {...request,id:q.id,size,level};
    // The board enforces the floor. Exercise the underlying encounter below it as well.
    if (level < q.from) {
      await expect(questBattle(input)).rejects.toThrow();
      expect(prepareBattle(q.fight,"story",size,level)?.initialState).toBeTruthy();
      continue;
    }
    const screen = await questBattle(input);
    const state = screen.initialState!;
    expect(state.fixedLevel).toBe(level);
    expect(JSON.stringify(screen)).not.toMatch(/"cast":|"scaled":/);
    if (q.fight.ambush) {
      expect(state.units.every(u => u.faction === "ally")).toBe(true);
      expect(state.firstMover).toBe("ally");
      expect(JSON.stringify(screen)).not.toMatch(/Highwayman|Footpad|Night Stalker|Kitchen Hand|enemy_1/);
    }
    const enemies = q.fight.ambush ? (await revealQuest(input)).units : state.units.filter(u => u.faction === "enemy");
    expect(enemies).toHaveLength(fitCast(q.fight,size,level).length);
    expect(enemies.some(u => request.characters.some(c => c.name === u.name))).toBe(false);
    if (q.named) expect(enemies[0].name).toBe(q.named);
    if (q.guest) {
      const guest = state.units.find(u => u.guest)!;
      expect(guest.name).toBe(q.guest);
      expect(state.objectives.lose).toContainEqual({type:"defeat_target",target_id:guest.id});
    }
  }
},30000);

test("both actions validate requests, avoid name and id clashes and never take scenes", async () => {
  const input = { ...request, id:"a-purse-in-the-mud", size:2, level:5 };
  const one = await revealQuest(input);
  expect(await revealQuest(input)).toEqual(one);
  const characters = [{id:"enemy_1",name:one.units[0].name}];
  const other = await revealQuest({...input,characters});
  expect(other.units[0].name).not.toBe(characters[0].name);
  expect(other.units[0].id).not.toBe("enemy_1");
  for (const bad of [{level:41},{level:0},{size:4},{storyId:""},{characters:[{id:"",name:""}]},{id:"missing"},{scenes:[]}]) {
    await expect(questBattle({...input,...bad})).rejects.toThrow();
    await expect(revealQuest({...input,...bad})).rejects.toThrow();
  }
  await expect(revealQuest({...input,id:rescue})).rejects.toThrow();
});

test("the first battle unlocks five fixed offers, variety, levels and deterministic reload", () => {
  expect(fillBoard(start,chapter,notices).board).toEqual([]);
  for (const n of [1,2,3,4]) {
    const company = {...won,party:won.party.slice(0,n),progress:won.progress.map((p,i)=>({...p,level:10+i}))};
    const board = fillBoard(company,chapter,notices);
    expect(board.board).toHaveLength(5);
    const chosen = board.board.map(o=>notices.find(q=>q.id===o.quest)!);
    expect(chosen.slice(0,2).map(q=>q.difficulty)).toEqual(["easy","even"]);
    expect(chosen.filter(q=>q.difficulty==="boss").length).toBeLessThan(2);
    expect(new Set(chosen).size).toBe(5);
    for (const [i,o] of board.board.entries()) {
      expect(o.size).toBe(Math.min(n,chosen[i].max));
      expect(o.level).toBe(Math.floor(10+n-1-(o.size-1)/2));
      expect(o.level).toBeGreaterThanOrEqual(chosen[i].from);
      expect([3,4,5]).toContain(o.days);
    }
    expect(fillBoard({...won,quests:board},chapter,notices)).toEqual(board);
  }
  const original = passAtDusk18();
  const plain = { ...jumpToScene(original,"hold_victory",now)!, quests:ready.quests };
  expect(checkStorySave(original,plain,undefined,notices)).toEqual(plain);
  expect(startStory(story,now)).toMatchObject({day:1,quest_log:[]});
  expect(jumpToScene(story,won.scene_id,now)?.day).toBe(1);
});

test("exhaust unseen before oldest, group Great Hunts with Hunts, cap bosses", () => {
  const offers = notices.filter(q=>q.difficulty==="boss");
  const high = {...won,progress:won.progress.map(p=>({...p,level:40}))};
  expect(fillBoard(high,chapter,offers).board).toHaveLength(1);
  const few = notices.filter(q=>q.difficulty==="even").slice(0,3);
  const seen = {[few[0].id]:8,[few[1].id]:4};
  const board = fillBoard({...won,quests:{...won.quests,seen,draws:10}},chapter,few);
  expect(board.board.map(o=>o.quest)).toEqual([few[2].id,few[1].id,few[0].id]);
  const held = ["old-nine-toes","boars-in-the-barley"].map(quest=>({...offer,quest}));
  const variety = fillBoard({...high,quests:{...high.quests,board:held}},chapter,notices);
  expect(variety.board.slice(2).some(o=>notices.find(q=>q.id===o.quest)!.kind==="Hunt")).toBe(false);
  expect(dusk({...board,board:[{...offer,days:1}]}).board).toEqual([]);
});

test("chapter changes replace the board including a newly pasted scene", () => {
  const trail = {id:"trail",chapter:"One",place:"Hill",lines:[{speaker:null,text:"Wait."}]};
  const raw = {schema_version:"1.8",id:"playtest",title:"Road",description:"Watch.",start:"trail",
    characters:story.characters,party:won.party,scenes:[{...trail,next:{type:"battle",chapter:1,battle:"hold-the-pass",victory:"later",defeat:"later"}}]};
  const pack = withOpenEnds(raw);
  const old = storySchema.parse(pack.story);
  const save = continueStory(old,advance(old,startStory(old,now),now),summary,now);
  save.quests = fillBoard(save,currentScene(old,save).chapter,notices);
  const fresh = storySchema.parse({...raw,scenes:[...raw.scenes,{...trail,id:"later",chapter:"Two",next:{type:"end",ending:"Safe."}}]});
  const resumed = resumePaste(fresh,pack.openEnds,[],save,now,currentScene(old,save).chapter);
  expect(resumed.restarted).toBe(false);
  expect(resumed.save.quests.board).toEqual([]);
  const replaced = fillBoard(resumed.save,"Two",notices);
  expect(replaced).toEqual(fillBoard(save,"Two",notices));
  expect(replaced.draws).toBe(save.quests.draws+10);
});

function rescueSave(mode: SavedStory["mode"]) {
  const save = structuredClone(ready);
  save.mode = mode;
  save.quests.board = [{...offer}];
  save.quests.seen[rescue] = save.quests.draws;
  save.bag = [{id:"smelling_salts",count:99},{id:"bandage",count:2}];
  save.setups = lineup.map(character=>({character,setup:{},loadouts:[]}));
  return save;
}

for (const mode of ["easy","standard"] as const) for (const hero of [true,false]) for (const outcome of ["victory","defeat"] as const) {
  test(`${mode} ${outcome} hero=${hero}: pay once on return, keep the story position`, async () => {
    const save = rescueSave(mode);
    const chosen = hero ? lineup : lineup.slice(1);
    const original = structuredClone(save);
    const battle = await questBattle({...request,id:rescue,size:4,level:6});
    const fight = {type:"battle",optionalHero:true,lineup:{max:4},guests:["quest_guest"],victory:"v",defeat:"d"} as const;
    const instruction = {...fight, guests:[...fight.guests]};
    expect(defaultLineup(save.party,instruction)).toEqual(lineup);
    expect(toggleMember(save.party,instruction,lineup,lineup[0])).toEqual(lineup.slice(1));
    expect(validLineup(save.party,{...instruction,optionalHero:false} as BattleInstruction,lineup.slice(1))).toBe(false);
    const field = () => fieldParty(story,instruction,battle.initialState!,save.party,chosen,save.setups,save.bag,mode,save.progress);
    expect(field().units.filter(u=>u.faction==="enemy")).toHaveLength(4);
    expect(field().units.some(u=>u.id==="hero")).toBe(hero);
    const inPlay = field();
    expect(field()).toEqual(inPlay);
    const defeated = outcome === "victory" ? "enemy" : "ally";
    const units = inPlay.units.map(u=>u.faction === defeated && !u.guest ? {...u,defeated:true,hp:0} : u);
    expect(resolveBattle({...inPlay,units}).outcome).toBe(outcome);
    expect(save).toEqual(original);
    const result = {outcome,unit_fates:{char_mira:"dead",char_aldric:"down"} as const,items_used:[{id:"bandage",count:1}]};
    const {next,reset,results} = settleQuest(story,save,notices,rescue,chosen,result,now);
    const done = outcome==="victory";
    const lost = !done && hero && mode==="standard";
    const dead = mode==="standard" && !lost;
    expect(reset).toBe(lost);
    expect(results.fallen).toEqual(dead ? [{
      character: "char_mira", name: "Mira", rosterRef: "unit_scout", level: 6, job: "Scout",
    }] : []);
    expect(results.paid.map(r=>r.xp)).toEqual(lost ? [] : chosen.filter(id=>!dead || id!=="char_mira").map(()=>done?100:50));
    expect(next.bag.map(s=>s.count)).toEqual([99,lost?2:1]);
    expect(next.quests.board.find(o=>o.quest===rescue)?.days).toBe(done?undefined:2);
    expect(next.quest_log[0].dead).toEqual(dead?["char_mira"]:[]);
    for (const rows of [next.party,next.progress,next.setups]) expect(rows.some(m=>m.character==="char_mira")).toBe(!dead);
    if (!lost) expect(next.notes.filter(n=>n.kind==="person").find(n=>n.character_id==="char_mira")?.history[0]).toEqual({
      chapter:1,text:(dead?"Died":"Was struck down")+" in the battle at The Tinker’s Daughter."});
    expect(next.day).toBe(2);
    expect(load(next)).toEqual(next);
    expect(next.battles).toEqual(save.battles);
    expect(expectedLevel(story,next)).toBe(expectedLevel(story,save));
    expect(startLevel(story,next.scene_id)).toBe(startLevel(story,save.scene_id));
  });
}

test("Fallen keeps the class and level from before permanent losses, even with no survivors", () => {
  const save = rescueSave("standard");
  const party = lineup.slice(1);
  save.progress.find(p => p.character === "char_mira")!.level = 20;
  save.setups.find(s => s.character === "char_mira")!.setup = { promotion: "unit_scout:ranger", weapon: "bow" };
  const { results, next } = settleQuest(story,save,notices,rescue,party,{
    outcome:"defeat", items_used:[], unit_fates:{ char_mira:"dead", char_aldric:"dead", char_tobin:"dead" },
  },now);
  expect(results.paid).toEqual([]);
  expect(results.fallen.map(r => r.name)).toEqual(["Ser Aldric", "Mira", "Tobin"]);
  expect(results.fallen[1]).toMatchObject({ job:"Ranger", promotedLetters:"RA", level:20 });
  expect(next.party.map(m => m.character)).toEqual(["char_player"]);
  expect(next.quest_log[0].outcome).toBe("failed");
  expect(load(next)).toEqual(next);
});

test("migrate 1.9 deterministically, replace removed notices, preserve history without the pool", () => {
  const {day,quests,quest_log,story_mode,resting,rest_days,mode_changed,gear,...old} = ready;
  const before = {...old,schema_version:"1.9"};
  const mapped = fillBoard(won,chapter,notices,story);
  expect(mapped.board.every(o => won.known!.includes(o.at!))).toBe(true);
  expect(load(before)).toEqual({...ready,quests:mapped});
  expect(load(before)).toEqual(load(before));
  const past = settleQuest(story,rescueSave("easy"),notices,rescue,lineup,{...summary,items_used:[]},now).next;
  past.quests.board[0].quest = "no-longer-posted";
  past.quest_log[0].quest = "no-longer-listed";
  const restored = load(past)!;
  expect(restored.quests.board).toHaveLength(5);
  expect(restored.quests.board.some(o=>o.quest==="no-longer-posted")).toBe(false);
  expect(restored.quest_log).toEqual(past.quest_log);
  expect(load(restored)).toEqual(restored);
});

test("replay consumes days after recruits and departures, before choices and before the next fight", () => {
  const source = structuredClone(story);
  const end = source.scenes.find(s=>s.id==="hold_victory")!;
  end.remember = [...end.remember ?? [],{type:"leave",character:"char_mira"}];
  end.next = {type:"choices",choices:[{id:"road",text:"Road",goto:"pass"},{id:"camp",text:"Camp",goto:"pass"}]};
  const second: BattleInstruction = {type:"battle",battle:"hold-the-pass",required:["char_tobin"],chapter:2,victory:"safe",defeat:"safe"};
  const scene = {chapter:"Two",place:"Gate",lines:[{speaker:null,text:"Go."}]};
  source.scenes.push({...scene,id:"pass",next:second},{...scene,id:"safe",next:{type:"end",ending:"Done."}});
  function loss(save:SavedStory, who:string) {
    const quests = {...save.quests,board:[offer]};
    return settleQuest(source,{...save,quests},notices,rescue,[who],
      {outcome:"defeat",items_used:[],unit_fates:{[who]:"dead"}},now).next;
  }
  const after = jumpToScene(source,end.id,now)!;
  expect(after.party.map(m=>m.character)).toEqual(["char_player","char_aldric","char_tobin"]);
  const day2 = loss(after,"char_tobin");
  const arrival = choose(source,{...day2,line_index:end.lines.length},"road",now);
  expect(arrival.scene_id).toBe("pass");
  const day3 = loss(advance(source,arrival,now),"char_aldric");
  expect(defaultLineup(day3.party,second)).toEqual(["char_player"]);
  const safe = continueStory(source,day3,summary,now);
  expect(safe.scene_id).toBe("safe");
  expect(safe.day).toBe(3);
  expect(checkStorySave(source,safe)).toEqual(safe);
  // Changing the playtest mode for the next fight cannot invalidate a past death.
  expect(checkStorySave(source,{...safe,mode:"easy"})?.quest_log).toEqual(safe.quest_log);
  const [first, last] = safe.quest_log;
  for (const change of [{scene_id:"unreachable"},{choices:0},{battles:0},{lineup:["char_mira"],dead:["char_mira"]},
    {lineup:["char_player"],dead:["char_player"]},{lineup:["char_player"]},{day:2}]) {
    expect(checkStorySave(source,{...safe,quest_log:[{...first,...change},last]})).toBeNull();
  }
  expect(fitsStory(source,{...safe,battles:[safe.battles[0],{...safe.battles[1],lineup:["char_player","char_tobin"]}]})).toBe(false);
});

test("six days of failed quests expire and refill, Copy my turn keeps the five newest", () => {
  const story = passAtDusk18();
  const {quests,bag,setups} = rescueSave("easy");
  let save = {...jumpToScene(story,"hold_victory",now,"easy")!,quests,bag,setups};
  for (let i=0;i<6;i++) {
    const q = save.quests.board[0];
    save = settleQuest(story,save,notices,q.quest,[lineup[0]],
      {outcome:"defeat",items_used:[],unit_fates:{hero:"down"}},now).next;
    if (i===2) expect(save.quests.board.map(o=>o.quest)).not.toContain(rescue);
    expect(checkStorySave(story,save,undefined,notices)).toEqual(save);
  }
  const turn = JSON.parse(turnText(story,save,[]).split("\n").slice(1).join("\n"));
  expect(turn.day).toBe(7);
  expect(turn.quests.map((q:{day:number})=>q.day)).toEqual([6,5,4,3,2]);
  expect(turn.quests[0]).toEqual({day:6,title:save.quest_log[5].title,outcome:"failed",down:["char_player"],dead:[]});
});

test("a party that grew since the draw can swap the hero out of a solo slot", () => {
  const battle = {type:"battle", optionalHero:true, lineup:{max:1},victory:"v",defeat:"d"} as const;
  expect(toggleMember(won.party,battle,[lineup[0]],lineup[1])).toEqual([lineup[1]]);
  expect(validLineup(won.party,battle,[])).toBe(false);
});
