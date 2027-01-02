import { jumpToScene } from "../src/story/playtestJump";
import { wearLoadout } from "../components/camp/Loadouts";
import data from "../data/progression.json";
import { expect, test, vi } from "vitest";
import fixture from "./fixtures/ridge.json";
import { campGroups, campParty } from "../components/camp/party";
import { stories } from "../src/story/catalog";
import { fieldMember, fieldParty } from "../src/story/lineupBattle";
import { pasteStory, resumePaste, turnText, withOpenEnds } from "../src/story/playtest";
import { skipBattle } from "../src/story/playtestBattle";
import { award, canPromote, expectedLevel, levelStats, startLevel, train, xpNeeded } from "../src/story/progress";
import { advance, choose, continueBattle, continueStory, currentScene, enterStoryScene, pendingBattle, startStory } from "../src/story/reader";
import { storySchema, type BattleInstruction } from "../src/story/schema";
import { checkStorySave, loadStory } from "../src/story/storage";
import { browserStory, prepareStoryScreen } from "../src/story/storyBattle";
import { memberChoices } from "../src/translate/storyField";

const now = "2026-12-01T00:00:00Z";
const story = stories.find(s => s.id === "the-pass-at-dusk")!;
const start = startStory(story, now);
const card = { ...choose(story, { ...start, line_index: 8 }, "hold", now), line_index: 6 };
const fight = pendingBattle(story, card)!;
const win = { outcome: "victory", turns: 4, unit_fates: {} } as const;
const ridge = storySchema.parse(fixture);
const encounter = ridge.scenes[0].next as BattleInstruction;

test("39 costs, six difficulties, level factors, loss and cap", () => {
  const table = Array.from({length:39}, (_, i) => xpNeeded(i + 1));
  expect(table).toEqual([5,4,4,5,4,4,5,4,4].flatMap((n,i) => Array(n).fill(100 + i * 50)));
  expect(table.reduce((a,b) => a + b)).toBe(11550);
  const row = {level:5, xp:0};
  for (const [difficulty, xp] of Object.entries({easy:60,even:100,hard:130,"mini-boss":130,horde:150,boss:200})) {
    const next = structuredClone(encounter);
    Object.assign(next.encounter!, {difficulty});
    expect(award(row, next, "victory").xp).toBe(xp);
  }
  expect(award(row, fight, "defeat").after).toEqual({level:5,xp:50});
  expect(award(row, {...fight,level:6}, "defeat").xp).toBe(63);
  expect(award(row, {...fight,level:4}, "victory").xp).toBe(80);
  expect(award({level:39,xp:495}, fight, "victory")).toEqual({xp:10,after:{level:40,xp:0}});
  expect(award({level:40,xp:0}, fight, "victory").after.xp).toBe(0);
  let balance = {level:1,xp:0};
  for (const [level,xp] of [[4,75],[7,25],[8,100],[10,0]]) {
    balance = award(balance, {...fight,level:12}, "victory").after;
    expect(balance).toEqual({level,xp});
  }
});

test("pay surviving fighters exactly once, including down, excluding reserves, the dead and guests", () => {
  const lineup = card.party.slice(0,3).map(m => m.character);
  const {save,paid} = continueBattle(story,card,{...win,unit_fates:{char_mira:"dead",char_aldric:"down"}},now,lineup);
  expect(paid.map(p => [p.member.character,p.xp])).toEqual([["char_player",100],["char_aldric",100]]);
  expect(save.progress.map(p => [p.character,p.level])).toEqual([["char_player",6],["char_aldric",6],["char_tobin",5]]);
  expect(continueStory(story,save,win,now)).toBe(save);
  expect(skipBattle(story,card,"victory",4,[],now)).toEqual(continueStory(story,card,win,now));
  const ready = advance(ridge,startStory(ridge,now),now);
  expect(continueBattle(ridge,ready,win,now).paid.map(p => p.member.character)).toEqual(["traveller"]);
  expect(continueStory(story,card,{...win,outcome:"defeat"},now)).toBe(card);
  expect(continueStory(story,{...card,mode:"easy"},{...win,outcome:"defeat"},now).progress.every(p => p.xp===50)).toBe(true);
});

test("nearest reachable battle sets levels including a new playtest pack and a branch", () => {
  const draft = structuredClone(story);
  const [road, hold, other] = draft.scenes;
  expect(startLevel(draft,road.id)).toBe(5);
  hold.next = {type:"goto",scene:other.id};
  other.next = { ...fight, level:19 };
  if (road.next.type !== "choices") throw Error();
  const branch = road.next.choices[1].goto;
  const side = draft.scenes.find(s => s.id === branch)!;
  side.next = { ...fight, level:7 };
  expect(startLevel(draft,road.id)).toBe(7);
  expect(startLevel(draft,hold.id)).toBe(19);
  const early = structuredClone(story);
  early.scenes[1].next = {type:"end",ending:"Wait."};
  const save = startStory(early, now);
  expect(save.progress.every(p => p.level === 1)).toBe(true);
  expect(resumePaste(story,[],[],save,now).save).toEqual(start);
  expect(startLevel(story,card.scene_id)).toBe(5);
});

test("the opening party fields identically, then trains only future levels", () => {
  const base = prepareStoryScreen(story,fight).initialState!;
  const ids = card.party.map(m => m.character);
  const field = (rows: typeof card.progress) => fieldParty(story,fight,base,card.party,ids,[],card.bag,card.mode,rows);
  expect(field(card.progress).units).toEqual(field([]).units);
  const hero = card.party[0];
  const early = train(card,hero.character,["speed"]);
  expect(early[0].growth).toEqual([{from:1,focus:["speed"]}]);
  expect(field(early).units[0].stats).not.toEqual(field(card.progress).units[0].stats);
  const after = continueStory(story,card,win,now);
  const row = after.progress[0];
  const changed = train(after,hero.character,["speed"])[0];
  const stats = (p: typeof row) => levelStats(hero,[],p);
  expect(stats(changed).stats).toEqual(stats(row).stats);
  expect(stats({...changed,level:7}).exact("speed")).toBeGreaterThan(stats({...row,level:7}).exact("speed"));
  const nine = stats({...row,level:9});
  const ten = stats({...row,level:10});
  expect([nine.stats.attack,ten.stats.attack,nine.stats.hp,ten.stats.hp]).toEqual([34,36,92,96]);
  expect(((ten.exact("attack") / nine.exact("attack") - 1)*100).toFixed(1)).toBe("5.6");
  expect(canPromote(memberChoices(fieldMember(hero,[],[{...row,level:10}]),5))).toBe(true);
});

test("recruits share the incoming average, returning members catch up and chapter floors only raise", () => {
  const after = continueStory(story,card,win,now);
  const draft = structuredClone(story);
  const scene = draft.scenes.find(s => s.id === after.scene_id)!;
  const party = after.party.slice(0,2);
  const [hero,guard,scout] = after.progress;
  const progress = [{...hero,level:12},{...guard,level:9},{...scout,level:4,xp:25}];
  scene.remember = [{type:"recruit",character:"char_mira",unit:"unit_scout"},
    {type:"recruit",character:"char_tobin",unit:"unit_mage"}];
  const join = enterStoryScene(draft,{...after,party,progress,remembered:[]});
  expect(join.progress.map(r => [r.level,r.xp])).toEqual([[12,0],[9,0],[10,0],[10,0]]);
  scene.remember = [{type:"leave",character:"char_mira"}];
  const left = enterStoryScene(draft,{...join,remembered:[]});
  expect(left.party).toHaveLength(3);
  expect(left.progress).toEqual(join.progress);
  scene.remember = [{type:"recruit",character:"char_mira",unit:"unit_scout"}];
  expect(enterStoryScene(draft,{...left,remembered:[]}).progress).toEqual(left.progress);
  draft.scenes[1].next = {...fight,level:20};
  expect(expectedLevel(draft,join)).toBe(20);
  expect(enterStoryScene(draft,join,scene.chapter).progress).toEqual(join.progress);
  expect(enterStoryScene(draft,join,"Previous").progress).toEqual(join.progress.map(p=>({...p,level:15})));
  expect(JSON.parse(turnText(draft,join,[]).split("\n").slice(1).join("\n"))).toMatchObject({
    expected_level:20,party:join.progress.map(({level})=>({level})),
  });
});

test("migration keeps old promotions and null, moves focus, and rejects malformed current rows", () => {
  const draft = structuredClone(story);
  draft.scenes[1].next = {...fight,level:10};
  const {progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear,...rest} = card;
  const old = {...rest,schema_version:"1.8",setups:[{character:"char_mira",setup:{promotion:null,focus:["hp"]},loadouts:[]}]};
  const saved = checkStorySave(draft,old)!;
  expect(saved.progress.every(p => p.level === 10 && !p.xp)).toBe(true);
  expect(saved.progress[2].growth[0].focus).toEqual(["hp"]);
  expect(saved.setups[0].setup).toEqual({promotion:null});
  expect(saved.setups[1].setup.promotion).toBe("unit_fighter");
  expect(checkStorySave(draft,saved)).toEqual(saved);
  const [hero,...others] = progress;
  for (const rows of [others,[...progress,hero], [...progress,{...hero,character:"unknown"}],
    [{...hero,xp:100},...others],[{...hero,growth:[...hero.growth,{from:6,focus:["hp"]}]},...others]]) {
    expect(checkStorySave(story,{...card,progress:rows})).toBeNull();
  }
});

test("1.8, 1.9, 1.10, 1.11, 1.12, 1.13, 1.14, 1.15, 1.16, 1.17, 1.18 and 1.19 ambush history requests verification without fetching the cast", async () => {
  const draft = structuredClone(ridge);
  (draft.scenes[0].next as BattleInstruction).encounter!.ambush = true;
  const safe = browserStory(draft,[]);
  const result = continueStory(draft,advance(draft,startStory(draft,now),now),{...win,unit_fates:{watch:"down"}},now);
  const {progress, day, quests, quest_log,story_mode,resting,rest_days,mode_changed,gear,...old} = result;
  const verify = vi.fn(async () => true);
  vi.doMock("../app/battle/reveal",()=>({checkAmbushRecord:verify}));
  try {
    for (const saved of [result,{...result,schema_version:"1.18"},{...result,schema_version:"1.17"},{...result,schema_version:"1.16"},{...result,schema_version:"1.15"},{...result,schema_version:"1.14"},{...result,schema_version:"1.13"},{...old,progress,day,quests,quest_log,story_mode,resting,rest_days,mode_changed,schema_version:"1.12"},{...old,progress,day,quests,quest_log,story_mode,resting,rest_days,schema_version:"1.11"},{...old,progress,day,quests,quest_log,schema_version:"1.10"},{...old,progress,schema_version:"1.9"},{...old,schema_version:"1.8"}]) {
      vi.stubGlobal("local"+"Storage",{ getItem:()=>JSON.stringify(saved) });
      expect((await loadStory(safe))?.scene_id).toBe("done");
    }
    expect(verify).toHaveBeenCalledTimes(12);
    expect(verify).toHaveBeenCalledWith("ridge","road",["watch"]);
  } finally { vi.unstubAllGlobals(); vi.doUnmock("../app/battle/reveal"); }
});

test("Camp hides empty reserves", () => {
  expect(campGroups(continueStory(story,card,win,now)).map(g=>g.title)).toEqual(["Last line-up"]);
});

test("wearing an unusable weapon leaves the saved weapon intact, including absence", () => {
  for (const setup of [{}, { weapon:"lance" }]) {
    let current: typeof card = { ...card, setups:[{character:"char_player",setup,loadouts:[]}] };
    const {kit,equip} = campParty(story,current,undefined,next=>{ current=next; }).rows[0].sheet.loadouts;
    expect(wearLoadout(kit,{weapon:"staff", items:[null,null]},equip)).toContain("cannot use");
    const saved = current.setups.find(row=>row.character==="char_player")!.setup;
    expect(saved.weapon).toBe(setup.weapon);
    expect(Object.hasOwn(saved,"weapon")).toBe(Object.hasOwn(setup,"weapon"));
  }
});

test("a lower future step cost carries a valid old balance without replaying awards", async () => {
  const saved = continueStory(story,{...card,mode:"easy"},{...win,outcome:"defeat"},now);
  const changed = structuredClone(data);
  changed.costs[4] = 40;
  changed.reward.even = 30;
  vi.resetModules();
  vi.doMock("../data/progression.json",()=>({default:changed}));
  try {
    const {checkStorySave} = await import("../src/story/storage");
    expect(checkStorySave(story,saved)?.progress[0]).toMatchObject({level:6,xp:10});
  } finally { vi.doUnmock("../data/progression.json"); vi.resetModules(); }
});

test("Jump awards ordinary XP and a capped member stays at 40", () => {
  const ending = jumpToScene(story, "hold_victory", now)!;
  expect(ending.progress).toEqual(continueStory(story, card, win, now).progress);
  const capped = { ...card, progress: card.progress.map(r => ({ ...r, level:40 })) };
  expect(checkStorySave(story, capped)).toEqual(capped);
  expect(continueStory(story, capped, win, now).progress).toEqual(capped.progress);
  expect(checkStorySave(story, { ...capped, progress: capped.progress.map(r => ({ ...r, xp:1 })) })).toBeNull();
});

const trail = { id: "trail", chapter: "Chapter 1", place: "Hill", lines: [{ speaker: null, text: "Wait." }] };
const crossing = { ...fight, level: 12, victory: "waiting", defeat: "lost" };
const opening = {
  schema_version: "1.8", id: "playtest", title: "The road", description: "Keep watch.",
  characters: story.characters, party: card.party, start: trail.id,
};

test.each([
  ["waiting", "Chapter 2 - Next", 7, 0],
  ["waiting", trail.chapter, 1, 80],
  ["lost", "Chapter 2 - Next", 1, 80],
] as const)("pasting %s in %s applies the floor only on chapter entry", (id, chapter, level, xp) => {
  const raw = { ...opening, scenes: [{ ...trail, next: crossing }] };
  const before = withOpenEnds(raw);
  const previous = storySchema.parse(before.story);
  const ready = advance(previous, startStory(previous, now), now);
  const waiting = continueStory(previous, ready, win, now);
  Object.assign(waiting.progress[3], { level: 1, xp: 80 });
  expect(expectedLevel(previous, waiting)).toBe(12);
  const pack = { scenes: [{ ...trail, id, chapter, next: { type: "end", ending: "Safe." } }] };
  const after = withOpenEnds(pasteStory(JSON.stringify(pack), raw).story);
  const result = resumePaste(storySchema.parse(after.story), before.openEnds, after.openEnds,
    waiting, now, currentScene(previous, waiting).chapter);
  expect(result.restarted).toBe(false);
  expect(result.save.progress).toEqual([...waiting.progress.slice(0, 3), { ...waiting.progress[3], level, xp }]);
  expect(result.save.progress.map(p => p.level)).toEqual([12, 12, 12, level]);
});

test("filling an open end before any fight sets the whole party to the new start level", () => {
  const raw = { ...opening, scenes: [{ ...trail, next: { type: "goto", scene: "pass" } }] };
  const before = withOpenEnds(raw);
  const previous = storySchema.parse(before.story);
  const waiting = advance(previous, startStory(previous, now), now);
  expect(waiting.progress.map(p => p.level)).toEqual([1, 1, 1, 1]);
  const pack = { scenes: [{ ...trail, id: "pass", chapter: "Chapter 2 - Next", next: crossing }] };
  const after = withOpenEnds(pasteStory(JSON.stringify(pack), raw).story);
  const result = resumePaste(storySchema.parse(after.story), before.openEnds, after.openEnds,
    waiting, now, currentScene(previous, waiting).chapter);
  expect(result.restarted).toBe(false);
  expect(result.save.progress).toEqual(waiting.progress.map(p => ({ ...p, level: 12 })));
});
