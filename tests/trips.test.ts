import { expect, test } from "vitest";
import { passAtDusk18 } from "./fixtures/passAtDusk";
import { layout } from "../src/story/mapLayout";
import { pasteStory, resumePaste } from "../src/story/playtest";
import { jumpToScene, parseSaveText, saveText } from "../src/story/playtestJump";
import { advance, choose, continueStory, nextChapter, openStory, pendingBattle, startStory } from "../src/story/reader";
import { storySchema, type Story, type SavedStory } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { afterBattle, restDay, treat } from "../src/story/telling";
import { direction as bearing, travel, waitingAt, way } from "../src/story/trips";
import raw from "./fixtures/map.json";
import oak from "./fixtures/places.json";

const now = "2026-12-01T00:00:00Z";
const story = storySchema.parse(raw);
const start = startStory(story, now);
const won = { outcome: "victory", turns: 2, unit_fates: {} } as const;
const injured: SavedStory = { ...start, resting: [
  { character: "char_mira", fate: "wounded", left: 1 }, { character: "char_tobin", fate: "downed", left: 2 },
] };

function old({ place, visited, known, map, trips, ...save }: SavedStory) {
  return { ...save, schema_version: "1.15", day: 1 };
}

test("1.15 discovers earlier reveals and starts at the scene without charging for past moves", () => {
  const file = storySchema.parse(oak);
  const saved = old(jumpToScene(file,"arrival",now)!);
  const next = checkStorySave(file,parseSaveText(saveText({ ...saved, schema_version: "1.17" })));
  expect(checkStorySave(file,saved)).toEqual(next);
  expect(checkStorySave(file,{ ...saved, place:"gone", known:["gone"] })).toEqual(next);
  expect(next).toMatchObject({ schema_version: "1.17", day: 1, trips: [], place: "mossgate",
    visited: ["hollow_oak","mossgate"], known: ["hollow_oak","mine","mossgate"] });
  const original = passAtDusk18();
  const plain = startStory(original,now);
  expect(checkStorySave(original,old(plain))).toEqual(plain);
});

test("bad place references and missing cells are repaired without rejecting travel history", () => {
  const save = travel(story,start,"fenwick",now);
  for (const place of ["gone", undefined]) {
    const fixed = checkStorySave(story,{ ...save, place, map: [...save.map!.slice(1), { id: "old", row: 9, column: 1 }],
      visited: ["gone"], known: ["gone"], trips: [{ ...save.trips![0], to:"gone" }] });
    expect(fixed?.place).toBe("greywater");
    expect(fixed?.known).not.toContain("gone");
    expect(fixed?.visited).toEqual(["greywater"]);
    expect(fixed?.map).toHaveLength(6);
    expect(fixed?.trips![0].to).toBe("greywater");
  }
  expect(checkStorySave(story,{ ...save, rest_days:[2] })).toBeNull();
  expect(checkStorySave(story,{ ...save, day:4 })).toBeNull();
});

test("equal ways prefer known stops then story order, and reveal all crossed places", () => {
  expect(way(story,"greywater","fenwick",["woods"])).toEqual(["woods","fenwick"]);
  expect(way(story,"greywater","fenwick",start.known!)).toEqual(["crossing","fenwick"]);
  const chain = { ...story, places: Array.from({length:12},(_,i) => ({
    id: i ? String(i) : "greywater", kind:"road" as const, known:i===11, name:"Post " + i,
    near: i===11 ? [] : [String(i+1)],
  })) };
  const arrived = travel(chain,startStory(chain,now),"11",now);
  expect(arrived.day).toBe(12);
  expect(arrived.known).toHaveLength(12);
  expect(arrived.visited).toEqual(["greywater","11"]);
  expect(checkStorySave(chain,arrived)).toEqual(arrived);
});

test("travellers follow one or two days behind regardless of distance, even on another trip", () => {
  for (const target of ["crossing","fenwick"]) {
    const away = travel(story,injured,target,now);
    expect(away.resting).toEqual(injured.resting.map(r => ({ ...r, behind:true })));
    expect(away.progress).toEqual(injured.progress);
    expect(away.bag).toEqual(injured.bag);
    expect(treat(away,"char_mira",now)).toBe(away);
    const back = travel(story,away,"greywater",now);
    expect(back.resting).toEqual(away.resting);
    const rested = restDay(back,[],now,story);
    expect(rested.resting).toEqual([{ ...back.resting[1],left:1 }]);
    expect(afterBattle(rested.resting,[],[],[])).toEqual([]);
    expect(afterBattle(back.resting,["char_tobin"],[],[])).toEqual([injured.resting[1]]);
    const card = advance(story,back,now);
    const result = continueStory(story,card,won,now,back.party.map(m=>m.character));
    expect(result.battles[0].lineup).toHaveLength(4);
    expect(result.resting).toEqual(injured.resting);
  }
  expect(travel(story,treat(injured,"char_mira",now),"woods",now).resting).toHaveLength(1);
});

test("a three day trip leaves members behind, story travel reunites them without resting", () => {
  const file = storySchema.parse(oak);
  const save = startStory(file, now);
  const hurt = { ...save, resting: [{ ...injured.resting[1], character:"char_player" }] };
  const move = travel(file, hurt, "mine", now);
  expect(move.day).toBe(4);
  expect(move.resting[0]).toMatchObject({ behind:true, left:2 });
  const arrival = advance(file,advance(file,{...hurt,resting:move.resting},now),now);
  expect(arrival.resting).toEqual(hurt.resting);
  expect(arrival.trips).toEqual([{ day:1, days:2, to:"mossgate", story:true }]);
});

test.each(["greywater","fenwick"])("all scene exits stop for travel to %s unless carried or already there", at => {
  const trips = at === "greywater" ? [] : [{day:1,days:2,to:at,story:true}];
  for (const carried of [true,undefined]) {
    const scenes = raw.scenes.map((s,i) => i === 1 ? {...s,at,carried,spot:undefined} : s);
    const file = storySchema.parse({...raw,scenes});
    const stop = at !== "greywater" && !carried;
    const result = continueStory(file,advance(file,start,now),won,now);
    expect(result.trips).toEqual(stop ? [] : trips);
    expect(result.after).toBe(stop ? "gate" : undefined);
    const chapter = storySchema.parse({...raw, scenes:[...raw.scenes.slice(0,3),{...raw.scenes[3],at,carried}]});
    const closed = advance(chapter,jumpToScene(chapter,"bell",now)!,now);
    expect(nextChapter(chapter,closed,now).after).toBe(stop ? "bell" : undefined);
    expect(jumpToScene(chapter,"farm",now)!.trips).toEqual(stop ? [{day:1,days:2,to:at}] : trips);
    const paths = [ { type:"goto",scene:"report" },
      { type:"choices",choices:[{id:"go",text:"Go",goto:"report"},{id:"run",text:"Run",goto:"report"}]} ];
    for (const next of paths) {
      const path = storySchema.parse({...raw, scenes:[{...scenes[0],next},...scenes.slice(1)]});
      const card = advance(path,startStory(path,now),now);
      const moved = choose(path,card,"go",now);
      expect(moved.trips).toEqual(stop ? [] : trips);
      expect(moved.after).toBe(stop ? "gate" : undefined);
    }
  }
});

test("a silent scene still costs its own trip", () => {
  const file = storySchema.parse({...raw, scenes:[raw.scenes[0],
    {...raw.scenes[1],at:"woods",spot:undefined,lines:[{speaker:"char_mira",expression:"neutral",text:"Wait."}],
      next:{type:"goto",scene:"bell"}}, ...raw.scenes.slice(2)]});
  const save = continueStory(file,advance(file,start,now),{...won,unit_fates:{char_mira:"dead"}},now);
  expect(save.trips).toEqual([]);
  const again = openStory(file,travel(file,save,"woods",now));
  expect(again.after).toBe("report");
  const back = openStory(file,travel(file,again,"greywater",now));
  expect(back.trips?.map(t=>t.to)).toEqual(["woods","greywater"]);
});

test("the story waits mid-line, at battle and at the next chapter", () => {
  const report = jumpToScene(story,"report",now)!;
  const bell = jumpToScene(story,"bell",now)!;
  for (const save of [advance(story,report,now),advance(story,start,now),advance(story,bell,now)]) {
    const away = travel(story,save,"woods",now);
    expect(waitingAt(story,away)).toBe("greywater");
    expect(advance(story,away,now)).toBe(away);
    expect(nextChapter(story,away,now)).toBe(away);
    expect(pendingBattle(story,away)).toBeNull();
    expect(continueStory(story,away,won,now)).toBe(away);
    const back = travel(story,checkStorySave(story,away)!,"greywater",now);
    expect(back).toMatchObject({scene_id:save.scene_id,line_index:save.line_index});
    expect(pendingBattle(story,back)).toEqual(pendingBattle(story,save));
    expect(waitingAt(story,{...away,finished:true})).toBeUndefined();
  }
});

test("playtest packs extend the road without moving saved pins", () => {
  const base = storySchema.parse(pasteStory(JSON.stringify(raw),null).story);
  const before = startStory(base,now);
  const places = [{id:"mill",name:"Mill",kind:"town",near:["road"],known:true}];
  const added = storySchema.parse(pasteStory(JSON.stringify({places}),base).story);
  const next = resumePaste(added,[],[],before,now).save;
  expect(next.map?.slice(0,6)).toEqual(before.map);
  expect(next.map).toHaveLength(7);
  expect(next.known).toContain("mill");
});

test("2,000 maps keep distinct label cells, compass directions and stable positions as they grow", () => {
  const compass = ["n","ne","e","se","s","sw","w","nw"] as const;
  for (let i=0;i<2000;i++) {
    const file: Story = {...story,places:[story.places![0]]};
    let map = layout(file);
    for (let j=1;j<=1+i%11;j++) {
      const direction = compass[(i*5+j)%8];
      const other = file.places![(i*7+3)%j];
      file.places!.push({id:"p"+j,kind:"woods",name:"W".repeat(24),direction,near:[other.id]});
      const next = layout(file,map);
      if (map.some((p,k) => next[k] !== p)) throw Error("Moved a saved pin");
      const {column,row} = next.at(-1)!;
      if (map.some(p=>p.column===column && p.row===row)) throw Error("Shared cell");
      if (direction.includes("n") && row>=0 || direction.includes("s") && row<=0 ||
        direction.includes("e") && column!==1 || direction.includes("w") && column!==-1) throw Error("Wrong bearing");
      const words = ["north","northeast","east","southeast","south","southwest","west","northwest"];
      if (bearing(file,{place:"greywater", map:next},"p"+j) !== words[compass.indexOf(direction)]) throw Error("Wrong hint");
      map = next;
    }
    expect(layout(file)).toEqual(layout(file));
  }
},30000);
