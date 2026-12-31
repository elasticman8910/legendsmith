import { expect, test } from "vitest";
import { notices } from "../app/story/questCatalog";
import { stories } from "../src/story/catalog";
import { choose, continueBattle, pendingBattle, startStory } from "../src/story/reader";
import { changeDifficulty, report, suggest } from "../src/story/telling";
import { award, baseAward, expectedLevel } from "../src/story/progress";
import { checkStorySave } from "../src/story/storage";
import { settleQuest } from "../src/story/quests";
import { turnText } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { battleResult } from "../src/story/playtestBattle";
import { prepareStoryBattle } from "../src/story/storyBattle";
import { summarizeBattle } from "../src/translate/battleSummary";

const story = stories[0];
const now = "2026-12-30T12:00:00Z";
const start = startStory(story,now);
const card = { ...choose(story,{ ...start,line_index:8 },"hold",now), line_index:6, story_mode:true };
const battle = pendingBattle(story,card)!;
const ids = card.party.map(m=>m.character);
const check = (save: unknown) => checkStorySave(story,save);
const offer = { quest:"the-tinkers-daughter",level:6,size:4,days:4 };
const loss = { outcome:"defeat",turns:4,unit_fates:{hero:"down"} } as const;
const win = { outcome:"victory",turns:4,unit_fates:{} } as const;
const choices = { enemy_shift:-2,xp:"double" } as const;

test("switching difficulty changes future fights only, including quests",()=>{
  expect(changeDifficulty({...card,mode:"hardcore"},now).mode).toBe("hardcore");
  const easy = changeDifficulty(card,now);
  expect(easy.mode).toBe("easy");
  expect(changeDifficulty(easy,now)).toBe(easy);
  expect(continueBattle(story,card,{ ...loss,...choices },now)).toEqual({ save:card,paid:[] });
  const lost = continueBattle(story,{ ...card,mode:"easy" },loss,now).save;
  const standard = changeDifficulty(lost,now);
  expect(standard.mode).toBe("standard");
  expect(check(standard)).toEqual(standard);
  expect(changeDifficulty(standard,now)).toBe(standard);
  const dead = continueBattle(story,card,{ ...win,unit_fates:{[ids[1]]:"dead"} },now).save;
  expect(dead.battles[0].dead).toEqual([ids[1]]);
  expect(check(changeDifficulty(dead,now))?.battles).toEqual(dead.battles);
  for (const save of [easy,standard]) {
    const board = { ...save,quests:{...save.quests,board:[offer]} };
    expect(settleQuest(story,board,notices,offer.quest,ids,{...loss,items_used:[]},now).reset).toBe(save.mode==="standard");
  }
  expect(jumpToScene(story,"hold",now,easy.mode,true,true)).toMatchObject({story_mode:true,mode_changed:true});
  expect(startStory(story,now)).toMatchObject({story_mode:false,mode_changed:false});
});

test.each([false,true])("1.11 preserves Story mode %s with one unused change", story_mode=>{
  const {mode_changed,gear,...old} = card;
  expect(check({...old,story_mode,schema_version:"1.11"})).toEqual({...card,story_mode});
});

test("default choices leave no trace, malformed or unavailable options are refused",()=>{
  const plain = continueBattle(story,card,win,now).save;
  expect(continueBattle(story,card,{...win,xp:"normal",enemy_shift:0},now).save).toEqual(plain);
  expect(continueBattle(story,{...card,story_mode:false},{...win,...choices},now).save.battles).toEqual(plain.battles);
  for (const options of [{enemy_shift:0},{enemy_shift:3},{enemy_shift:1.5},{xp:"normal"},{xp:true}])
    expect(check({...plain,battles:[{...plain.battles[0],...options}]})).toBeNull();
  for (const options of [{enemy_shift:1},{xp:"none"}])
    expect(check({...plain,story_mode:false,battles:[{...plain.battles[0],...options}]})).toBeNull();
});

test.each(["none","normal","double"] as const)("XP %s scales the normal award after rounding",xp=>{
  const factor = xp==="none" ? 0 : xp==="double" ? 2 : 1;
  for (const level of [1,5,9,40]) for (const outcome of ["victory","defeat"] as const) {
    const row = {level,xp:0};
    const scaled = award(row,{level:5},outcome,xp);
    expect(scaled.xp).toBe(factor*award(row,{level:5},outcome).xp);
    if (level===5 && outcome==="victory") expect(scaled.xp).toBe(baseAward("even",xp));
    if (level===40 || !factor) expect(scaled.after).toEqual(row);
  }
  const after = award({level:1,xp:0},{level:12},"victory",xp).after;
  expect(after.level).toBe([1,4,7][factor]);
});

test.each([true,false])("sent %s and fought records agree with rewards and turn text",sent=>{
  const field = prepareStoryBattle(story,battle,false,-2).initialState;
  const result = summarizeBattle({...field,outcome:"victory"});
  if (!result.ok) throw Error(result.error);
  const copy = battleResult(card,battle,"Hold the Pass",field,ids,result.summary);
  expect(copy.enemy_shift).toBe(-2);
  const account = { outcome:"victory",fates:{ [ids[1]]:"killed" },words:"The road is clear." } as const;
  const summary = sent ? {...report(card,ids,account),...choices} : {...result.summary,xp:choices.xp};
  const {save,paid} = continueBattle(story,card,summary,now,ids);
  expect(save.battles[0]).toMatchObject(choices);
  expect(paid.map(r=>r.xp)).toEqual(Array(sent?3:4).fill(200));
  expect(expectedLevel(story,save)).toBe(6);
  expect(check(save)).toEqual(save);
  const board = { ...save,quests:{ ...save.quests,board:[offer] } };
  const lineup = board.party.map(m=>m.character);
  const options = {enemy_shift:2,xp:"none"} as const;
  const quest = sent ? report(board,lineup,{...account,fates:{}}) : {...win,items_used:[]};
  const {next,results} = settleQuest(story,board,notices,offer.quest,lineup,{...quest,...options},now);
  expect(next.quest_log[0]).toMatchObject(options);
  expect(results.paid.map(r=>r.xp)).toEqual(lineup.map(()=>0));
  expect(check(next)).toEqual(next);
  const turn = JSON.parse(turnText(story,next,[]).split("\n").slice(1).join("\n"));
  expect(turn).toMatchObject({arrived_by:choices,quests:[options]});
  expect(check({...next,quest_log:[{...next.quest_log[0],enemy_shift:0}]})).toBeNull();
});

test("the same draw can only improve against weaker enemies, even across reload",()=>{
  const loaded = check(card)!;
  for(let seed=0;seed<300;seed++){
    const save = {...loaded,quests:{...loaded.quests,seed}};
    const results = [-2,-1,0,1,2].map(shift=>suggest(save,battle,ids,undefined,shift).account.outcome);
    expect(results).toEqual([...results].sort().reverse());
  }
  expect(suggest(loaded,battle,ids,undefined,-2)).toEqual(suggest(card,battle,ids,undefined,-2));
});
