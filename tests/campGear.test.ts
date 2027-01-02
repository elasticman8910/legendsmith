import { expect, test } from "vitest";
import { createHash } from "node:crypto";
import { notices } from "../app/story/questCatalog";
import { questBattle } from "../app/story/questActions";
import { campParty } from "../components/camp/party";
import { travel } from "../src/story/trips";
import { stories } from "../src/story/catalog";
import { changeWeapon, equip, fits, inventory, pieces, prize, recommendation, rewardGrade,
  slots, wearer } from "../src/story/gear";
import { fieldMember, fieldParty } from "../src/story/lineupBattle";
import { editSetup } from "../src/story/loadouts";
import { turnText } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { dusk, expiring, fillBoard, pinQuest, settleQuest } from "../src/story/quests";
import { continueBattle, enterStoryScene, pendingBattle } from "../src/story/reader";
import type { SavedStory } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { restDay } from "../src/story/telling";
import { gearSchema } from "../src/translate/gear";
import { classWeapons, promotionsFor } from "../src/translate/promotions";
import { starters } from "../src/translate/storyField";
import { prepareBattle } from "../src/translate/prepareBattle";
import oldSave from "./fixtures/camp-5411b90.json";
import rules from "../data/gear.json";

const now = "2026-12-01T00:00:00Z";
const story = stories[0];
const won = jumpToScene(story,"hold_victory",now)!;
const chapter = won.quests.chapter;
const ids = won.party.map(m => m.character);
const [hero,guard,mira] = ids;
const bundle = ["sword:fine","bow:superior","bow:master","unit_fighter:fire:master","front:power:fine",
  "front:power:master","front:guard:fine","unit_scout:fine"];
function kit(save = won): SavedStory {
  return {...save, gear: bundle.map(piece => ({piece,count:1}))};
}
const row = (character: string, worn: SavedStory["setups"][number]["worn"]) => ({character,worn,setup:{},loadouts:[]});
const open = (s: unknown) => checkStorySave(story,s,undefined,notices)!;
const outcome = {outcome:"victory" as const, items_used:[], unit_fates:{}, turns:3};
const offer = {quest:"brother-osk-will-not-run",days:1,size:4,level:6};
function posted(s = won) {
  const quests = {...s.quests,board:[offer],pinned:offer.quest};
  return {...s,quests:fillBoard({...s,quests},chapter,notices)};
}

test("every key has a name and valid battle piece, fits starters, promotions and legacy equivalents",()=>{
  expect(rules.enemy.enabled).toBe(false);
  expect(bundle.map(k => pieces.get(k)?.name)).toEqual(["Fine sword","Superior bow","Master bow",
    "Master Fighter's mail (Fire)","Fine power ring","Master power ring","Fine guard amulet","Fine Scout's leathers"]);
  expect(pieces.get("fists:fine")?.name).toBe("Fine hand wraps");
  expect(pieces.size).toBe(5*(7+6*4+3*4));
  expect(["sturdy", "fine", "superior", "exquisite", "master"].map(g => pieces.get("sword:" + g)?.rank))
    .toEqual([1, 2, 3, 4, 5]);
  expect(ids.map(id => wearer(won,id).ref)).toEqual(["unit_fighter","unit_guard","unit_scout","unit_class_mage"]);
  for (const p of pieces.values()) {
    expect(gearSchema.parse(p.gear)).toEqual(p.gear);
    for (const unit of starters) {
      const base = wearer({...won,party:[{character:hero,unit}]},hero);
      for (const promotion of [undefined,...promotionsFor(unit)]) {
        const weapons = classWeapons(unit,promotion);
        const user = {...base,promotion,weapons};
        if (p.weapon) expect(fits(user,p,"weapon")).toBe(weapons.includes(p.weapon));
        if (p.armor) expect(fits(user,p,"armor")).toBe(p.armor===unit);
        if (p.kind) expect(fits(user,p,1)).toBe(p.fit===(
          ["unit_fighter","unit_guard"].includes(unit)?"front":["unit_scout","unit_monk"].includes(unit)?"light":"caster"));
      }
    }
  }
});

test("repair takes stock in party order, drops unknown keys, wrong fits and repeated kinds",()=>{
  const s=kit();
  s.gear.push({piece:"unknown",count:9});
  s.setups=[row(guard,{accessories:["front:power:fine"]}),
    row(hero,{weapon:"unknown",armor:"unit_scout:fine",accessories:["front:power:fine","front:power:master"]}),
    row(mira,{weapon:"bow:fine"})];
  s.quests.pinned="gone";
  const repaired=open(s);
  expect(repaired.gear).toEqual(kit().gear);
  expect(repaired.quests.pinned).toBeUndefined();
  expect(repaired.setups.map(r => r.worn)).toEqual([{}, {accessories:["front:power:fine",null]},{}]);
  for (const count of [0,100,1.5]) expect(open({...s,gear:[{piece:"bow:fine",count}]})).toBeNull();
  expect(open({...s,gear:[...s.gear,s.gear[0]]})).toBeNull();
});

test("taking is explicit, a plain weapon frees the piece, changing type finds the best free grade",()=>{
  const s=kit();
  s.setups=equip(s,hero,0,"front:power:fine");
  expect(equip(s,hero,1,"front:power:master")).toBe(s.setups);
  expect(equip(s,guard,0,"front:power:fine")).toBe(s.setups);
  s.setups=equip(s,guard,1,"front:power:fine",hero);
  expect(wearer(s,hero).worn?.accessories).toEqual([null,null]);
  s.setups=equip(s,hero,"weapon","sword:fine");
  s.setups=changeWeapon({...s,setups:editSetup(s.setups,hero,{weapon:"bow"})},hero,"sword");
  expect(wearer(s,hero).worn?.weapon).toBe("bow:master");
  s.setups=equip(s,hero,"weapon",undefined,undefined,"sword");
  expect(wearer(s,hero).worn?.weapon).toBeUndefined();
  expect(inventory(s).find(p=>p.key==="bow:master")?.free).toBe(1);
});

test("a hundred boards retain the exact main draw order, lifetime, scale and seed stream",()=>{
  const boards=Array.from({length:100},(_,seed)=>{
    const board=fillBoard({...won,quests:{...won.quests,seed}},chapter,notices);
    expect(fillBoard({...won,quests:board},chapter,notices)).toEqual(board);
    return {...board,board:board.board.map(({piece,...offer})=>offer)};
  });
  // Captured from the same 100 seeds on 98a72ba.
  expect(createHash("sha256").update(JSON.stringify(boards)).digest("hex"))
    .toBe("f0e562279f267114fa54e83f1199068a3127fe7eab55e00f1f496d9756b4472d");
});

test("paying difficulties, focus, free stock, board variety and fully equipped fallback",()=>{
  for (const d of ["easy","even"]) expect(rewardGrade(d,40)).toBeUndefined();
  for (const d of ["hard","mini-boss","horde"]) {
    expect(rewardGrade(d,11)).toBe("fine");
    expect(rewardGrade(d,12)).toBe("superior");
  }
  expect(rewardGrade("boss",1)).toBe("superior");
  const s={...won,party:won.party.slice(0,1)};
  const choices = () => Array.from({length:4},(_,i)=>prize(s,"fine",new Set(),()=>i));
  expect(choices()).toEqual(["sword:fine","unit_fighter:fine","front:power:fine","front:vigor:fine"]);
  expect(prize(s,"fine",new Set(["sword:fine"]),()=>0)).toBe("unit_fighter:fine");
  s.gear=[{piece:"sword:master",count:1}];
  expect(prize(s,"fine",new Set(),()=>0)).toBe("unit_fighter:fine");
  s.gear=choicesForFullSet();
  for(const [i,slot] of slots.entries()) s.setups=equip(s,hero,slot,s.gear[i].piece);
  const extra=pieces.get(prize(s,"superior",new Set(),()=>0))!;
  expect(recommendation(s,extra).best).toBeUndefined();
  function choicesForFullSet() {
    return ["sword","unit_fighter","front:power","front:vigor"].map(k=>({piece:k+":superior",count:1}));
  }
});

test("1.12 gets stable rewards, a pin crosses chapters and holds its days until replaced",()=>{
  const {gear,...old}=posted();
  const s=open({...old,schema_version:"1.12",quests:{...old.quests,pinned:undefined,board:[offer]}});
  expect(s.gear).toEqual([]);
  const first=s.quests.board[0];
  expect(first.piece).toBeTruthy();
  s.quests=pinQuest(s.quests,offer.quest);
  expect(open(s)).toEqual(s);
  expect(expiring(s.quests)).not.toContainEqual(first);
  expect(restDay(s,notices,now).quests.board).toContainEqual(first);
  const board=fillBoard(s,"New",notices);
  expect(board.board).toHaveLength(5);
  expect(board.board[0]).toEqual(first);
  const swapped=pinQuest(board,board.board[1].quest);
  expect(expiring(swapped)).toContainEqual(first);
  expect(expiring(swapped,offer.quest)).toEqual([]);
  expect(dusk(swapped).board).not.toContainEqual(first);
  expect(pinQuest(swapped,swapped.pinned!).pinned).toBeUndefined();
});

test.each([false,true])("a victory pays once, failure preserves pin, casualties free gear, sent=%s",sent=>{
  const s=posted({...kit(),story_mode:sent});
  s.quests.board[0].piece="unit_guard:fine";
  s.setups=equip(s,mira,"armor","unit_scout:fine");
  const result={...outcome,unit_fates:{char_mira:"dead" as const},
    ...(sent && {telling:{told:true as const,wounded:[]}})};
  const failed=settleQuest(story,s,notices,offer.quest,ids.slice(1),{...result,outcome:"defeat"},now);
  expect(failed.next.gear).toEqual(s.gear);
  expect(failed.next.quests.pinned).toBe(offer.quest);
  const {next,results}=settleQuest(story,s,notices,offer.quest,ids,result,now);
  expect(next.quests.pinned).toBeUndefined();
  expect(next.gear.reduce((n,x)=>n+x.count,0)).toBe(s.gear.length+1);
  expect(next.quest_log[0].piece).toBe(results.piece);
  expect(inventory(next).find(p=>p.key==="unit_scout:fine")?.free).toBe(1);
  expect(open(next)).toEqual(next);
  const p=pieces.get(results.piece!)!;
  const best=recommendation(next,p).best!;
  next.setups=equip(next,best.user.id,best.slot,p.key);
  const turn=JSON.parse(turnText(story,next,[]).split("\n").slice(1).join("\n"));
  expect(turn.quests[0].piece).toBe(p.name);
  expect(turn.party.find((m:{character:string})=>m.character===best.user.id).gear).toContain(p.name);
});

test("death and departure leave ownership with the party, nobody returns wearing a borrowed piece",()=>{
  const s=kit({...jumpToScene(story,"hold",now)!,line_index:6});
  s.setups=equip(s,mira,"armor","unit_scout:fine");
  const after=continueBattle(story,s,{...outcome,unit_fates:{char_mira:"dead"}},now).save;
  expect(inventory(after).find(p=>p.key==="unit_scout:fine")?.free).toBe(1);
  const left=enterStoryScene(story,{...s,party:s.party.filter(m=>m.character!==mira)});
  expect(wearer({...left,party:s.party},mira).worn).toBeUndefined();
});

test("a staged edit is local, and Camp, story fielding and hidden quest bases agree",async()=>{
  const s=kit({...jumpToScene(story,"hold",now)!,line_index:6});
  const battle=pendingBattle(story,s)!;
  const base=prepareBattle("hold-the-pass","story",4,5)!.initialState!;
  const ambush=await questBattle({id:"the-empty-campfire",level:6,size:4,storyId:story.id,characters:[]});
  expect(ambush.initialState!.units.every(u=>u.faction==="ally")).toBe(true);
  const bare=fieldParty(story,battle,base,s.party,ids,[],s.bag,s.mode,s.progress);
  const staged=equip(s,hero,"weapon","sword:fine");
  expect(fieldParty(story,battle,base,s.party,ids,s.setups,s.bag,s.mode,s.progress)).toEqual(bare);
  expect(s.setups).toEqual([]);
  s.setups=staged;
  const sheet=campParty(story,s,undefined,()=>{}).rows[0].sheet;
  expect(sheet.equipment.gear).toEqual({weapon:"fine"});
  expect(fieldMember(s.party[0],staged,s.progress).gear).toEqual(sheet.equipment.gear);
  for(const state of [base,ambush.initialState!]) {
    const party=fieldParty({...story,id:"playtest"},battle,state,s.party,ids,staged,s.bag,s.mode,s.progress);
    expect(party.units.find(u=>u.id==="hero")?.gear).toEqual(sheet.equipment.gear);
  }
});

test("loadouts and promotion switch types without borrowing or changing training",()=>{
  let s=kit();
  s.gear.push({piece:"axe:superior",count:1});
  s.progress=s.progress.map(p=>({...p,level:40}));
  s.setups=equip(s,mira,"weapon","bow:master");
  const sheet=()=>campParty(story,s,undefined,next=>{s=next}).rows[0].sheet;
  const training=sheet().training;
  const {kit:held,equip:change}=sheet().loadouts;
  change(held.slots,"bow");
  expect(wearer(s,hero).worn?.weapon).toBe("bow:superior");
  sheet().choice.toggle!("unit_fighter");
  expect(wearer(s,hero).worn?.weapon).toBe("axe:superior");
  expect(wearer(s,mira).worn?.weapon).toBe("bow:master");
  expect(sheet().training).toEqual(training);
});

test("training chooses two distinct requests and worn kinds and adequate free gear affect them",()=>{
  for(const [i,kind] of ["power","guard","swift","power"].entries()) {
    const s={...won,party:[won.party[i]]};
    expect(pieces.get(prize(s,"fine",new Set(),()=>2))?.kind).toBe(kind);
    expect(pieces.get(prize(s,"fine",new Set(),()=>3))?.kind).toBe("vigor");
  }
  const s=kit();
  s.party=s.party.slice(0,1);
  s.setups=equip(s,hero,0,"front:power:fine");
  s.gear=s.gear.filter(g=>g.piece!=="front:guard:fine");
  expect(prize(s,"fine",new Set(),n=>n-1)).toBe("front:vigor:fine");
  // The free Master Power can replace the worn ring but cannot fill both places.
  expect(prize(s,"superior",new Set(),n=>n-1)).toBe("front:vigor:superior");
  s.gear=s.gear.filter(g=>g.piece!=="front:power:master");
  expect(prize(s,"superior",new Set(),n=>n-1)).toBe("front:guard:superior");
});

test("the pinned notice survives real chapter entry and time spent elsewhere",()=>{
  const initial=posted();
  const s={...initial,quests:fillBoard(initial,chapter,notices,story)};
  expect(s.quests.board[0].at).toBe("garrison_gate");
  const next=enterStoryScene(story,{...s,quests:{...s.quests,chapter:"Old chapter"}});
  expect(next.quests.board).toEqual([s.quests.board[0]]);
  const other=s.quests.board[1];
  const here=travel(story,s,other.at!,now,notices);
  expect(here.place).toBe(other.at);
  const {next:after}=settleQuest(story,here,notices,other.quest,[hero],outcome,now);
  expect(after.quests.pinned).toBe(offer.quest);
  expect(after.quests.board).toContainEqual(s.quests.board[0]);
  expect(after.quests.board.length).toBeLessThanOrEqual(5);
});

const bow = pieces.get("bow:fine")!;

test("a found bow fits both, but Put on keeps the sword and upgrades Mira's bow", () => {
  const s = { ...won, gear: [{ piece: bow.key, count: 1 }] };
  const { suitable, best } = recommendation(s, bow);
  expect(suitable).toEqual([hero, mira]);
  expect(best?.user.id).toBe(mira);
  const setups = equip(s, best!.user.id, best!.slot, bow.key);
  expect(wearer({ ...s, setups }, mira).worn?.weapon).toBe(bow.key);
  for (const id of ids) {
    expect(wearer({ ...s, setups }, id).weapon).toBe(wearer(s, id).weapon);
  }
  // Choosing another type by hand still works.
  const manual = equip(s, hero, "weapon", bow.key);
  expect(wearer({ ...s, setups: manual }, hero).weapon).toBe("bow");
});

test("of two Scouts, only the one holding a bow gets the bow recommendation", () => {
  const s = { ...won, party: [
    { character: hero, unit: "unit_scout", weapon: "daggers" },
    { character: mira, unit: "unit_scout", weapon: "bow" },
  ] };
  expect(recommendation(s, bow).best?.user.id).toBe(mira);
  const setups = editSetup([], mira, { weapon: "daggers" });
  expect(recommendation({ ...s, setups }, bow)).toEqual({ suitable: [hero, mira], best: undefined });
});

test.each(["fine", "superior", "exquisite", "master"])("a %s bow already worn leaves the Fine bow in the stash", grade => {
  const s = { ...won, setups: [row(mira, { weapon: "bow:" + grade })] };
  expect(recommendation(s, bow)).toEqual({ suitable: [hero, mira], best: undefined });
});

test("the pre-expansion save keeps named pieces and loadout preferences across a reload", () => {
  const gear = bundle.map(piece => ({ piece, count: 1 }));
  const setups = [{ character: hero, setup: { weapon: "sword" },
    worn: { weapon: "sword:fine", armor: "unit_fighter:fire:master", accessories: ["front:power:fine", null] },
    loadouts: [{ name: "Pass", setup: { weapon: "sword", items: [null, null] },
      gear: { element: "fire", accessories: ["power", null] } }],
  }, row(mira, { weapon: "bow:superior" })];
  const restored = open({ ...oldSave, gear, setups });
  expect(restored.gear).toEqual(gear);
  expect(restored.setups).toEqual(setups);
  expect(open(JSON.parse(JSON.stringify(restored)))).toEqual(restored);
});
