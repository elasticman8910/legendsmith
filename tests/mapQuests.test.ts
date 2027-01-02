import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { notices } from "../app/story/questCatalog";
import { passAtDusk18 } from "./fixtures/passAtDusk";
import { daysBetween } from "../src/story/places";
import { jumpToScene } from "../src/story/playtestJump";
import { fillBoard, pinQuest, settleQuest, tooLate } from "../src/story/quests";
import { storySchema, type SavedStory } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { report, restDay } from "../src/story/telling";
import { travel } from "../src/story/trips";
import raw from "./fixtures/map.json";

const now = "2026-12-01T00:00:00Z";
const story = storySchema.parse(raw);
const won = jumpToScene(story,"report",now)!;
const post = (save: SavedStory, pool = notices) => fillBoard(save,save.quests.chapter,pool,story);
const quest = "wolves-at-the-lambing-pens";
const offer = {quest,size:4,level:6,days:3,at:"fenwick"};
const lineup = ["char_player","char_mira"];
const remote: SavedStory = { ...won, story_mode:true, quests:{ ...won.quests,board:[offer] },
  resting:[{character:"char_tobin",left:2,fate:"downed"}] };

test("3,000 entire daily saves for a story without places match main f9d0f20 except for version and gold", () => {
  const hash = createHash("sha256");
  const current = createHash("sha256");
  const plain = passAtDusk18();
  const before = jumpToScene(plain,"hold_victory",now)!;
  for (let seed=0;seed<300;seed++) {
    let save = { ...before,quests:{ ...before.quests,seed } };
    save.quests = fillBoard(save,save.quests.chapter,notices,plain);
    for (let d=0;d<10;d++) {
      const { gold, ...withoutGold } = save;
      hash.update(JSON.stringify({ ...withoutGold,schema_version:"1.15" }));
      current.update(JSON.stringify(save));
      save = restDay(save,notices,now,plain);
    }
  }
  expect(hash.digest("hex")).toBe("551b3070a3c6d01d58114db75c01b6d3880a7c970eabde2a9ea03cb91a9a31a1");
  expect(current.digest("hex")).toBe("0dbbe860af21dbb95f7947af58313ac90ed5cc95d6fed375f74acb13e2835da4");
},30000);

test("offers use the first known kind, and leave four to seven days on arrival", () => {
  for (let seed=0;seed<100;seed++) {
    const board = post({...won, quests:{...won.quests, seed}}).board;
    expect(board).toHaveLength(5);
    for (const row of board) {
      const q = notices.find(n=>n.id===row.quest)!;
      const kind = q.at.find(k=>story.places!.some(p=>p.kind===k && won.known!.includes(p.id)));
      expect(kind).toBeDefined();
      expect(story.places!.find(p=>p.id===row.at)?.kind).toBe(kind);
      expect(won.known).toContain(row.at);
      const left = row.days - daysBetween(story,won.place!,row.at!)!;
      expect(left).toBeGreaterThanOrEqual(4);
      expect(left).toBeLessThanOrEqual(7);
    }
  }
});

test("a small map fills to three, discovered places unlock offers and ties favor the quietest site", () => {
  const towns = { ...story, places:[story.places![0],{ ...story.places![1],kind:"town" as const }] };
  const pool = notices.filter(n=>n.id===quest || n.at[0]==="road" || n.id==="boars-in-the-barley");
  const small = fillBoard(won,won.quests.chapter,pool,towns);
  expect(small.board).toHaveLength(3);
  expect(new Set(small.board.map(o=>o.at)).size).toBe(2);
  const many = post({ ...won,known:[...won.known!,"road"] },pool);
  expect(many.board).toHaveLength(5);
  expect(many.board.some(o=>o.at==="road")).toBe(true);
  expect(post({...won,known:["mine","woods"]},[notices.find(n=>n.id==="what-spins-in-the-cellar")!]).board[0].at).toBe("mine");
});

test("an old board acquires locations without extending the days", () => {
  const { map, known, place, visited, trips, ...before } = remote;
  const old = { ...before, schema_version:"1.15", quests:{ ...before.quests,board:[{...offer,at:undefined}] } };
  const loaded = checkStorySave(story,old,undefined,notices)!;
  expect(loaded.quests.board[0]).toEqual(offer);
  const damaged = {...loaded,quests:{ ...loaded.quests,board:[{ ...offer,at:"unknown" }] }};
  expect(checkStorySave(story,damaged,undefined,notices)?.quests.board[0]).toEqual(offer);
});

test("pinned notices survive the road and a new chapter, expired notices clear before a single refill", () => {
  const closed = { ...remote,quests:{ ...remote.quests,board:[{...offer,days:2}] } };
  expect(tooLate(story,closed,closed.quests.board[0])).toBe(true);
  const empty = travel(story,closed,"fenwick",now,[]);
  expect(empty.quests.board).toEqual([]);
  const pinned = { ...closed, quests:pinQuest(closed.quests,quest) };
  const arrived = travel(story,pinned,"fenwick",now,notices);
  expect(arrived.quests.board[0]).toEqual(closed.quests.board[0]);
  expect(fillBoard(arrived,"Next",notices,story).board[0]).toEqual(closed.quests.board[0]);
  expect(travel(story,closed,"fenwick",now,notices).quests).toEqual(post(empty));
});

test("a distant dispatch records the trip then the quest, counts one recovery day and removes the killed", () => {
  const result = report(remote,lineup,{outcome:"victory",fates:{char_player:"unhurt",char_mira:"killed"}});
  const send = (save:SavedStory) => settleQuest(story,save,notices,quest,lineup,result,now).next;
  const next = send(remote);
  expect(next).toMatchObject({day:4,place:"fenwick",trips:[{day:1,days:2,to:"fenwick"}],
    resting:[{character:"char_tobin",behind:true,left:1}],quest_log:[{day:3,dead:["char_mira"]}]});
  expect(next.party.map(m=>m.character)).not.toContain("char_mira");
  expect(checkStorySave(story,next)).toEqual(next);
  expect(send(travel(story,remote,"fenwick",now,notices))).toEqual(next);
  expect(()=>send({...remote,story_mode:false})).toThrow();
  expect(()=>settleQuest(story,remote,notices,quest,lineup,{...result,telling:undefined},now)).toThrow();
  expect(()=>settleQuest(story,remote,notices,quest,["char_tobin"],result,now)).toThrow();
  const late = {...remote,quests:{...remote.quests,board:[{...offer,days:2}]}};
  expect(()=>send(late)).toThrow();
  expect(send({...late,quests:pinQuest(late.quests,quest)}).day).toBe(4);
});
