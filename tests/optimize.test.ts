import { expect, test } from "vitest";
import { stories } from "../src/story/catalog";
import { jumpToScene } from "../src/story/playtestJump";
import { checkStorySave } from "../src/story/storage";
import { continueBattle, enterStoryScene } from "../src/story/reader";
import { settleQuest } from "../src/story/quests";
import { notices } from "../app/story/questCatalog";
import { type SavedStory } from "../src/story/schema";
import { dress, editPlace, fillGear, gaps, matches, rememberGear } from "../src/story/loadouts";
import { battleGear, fits, equip, inventory, lockKey, optimize, pieces, slots, toggleLock, wantedKinds,
  wearer, wornAt, type Slot } from "../src/story/gear";
import { starters } from "../src/translate/storyField";
import { gearGains } from "../src/translate/gear";
import { proposal, differences } from "../components/camp/Optimize";

const now = "2026-12-01T00:00:00Z";
const story = stories[0];
const save = jumpToScene(story,"hold_victory",now)!;
const ids = save.party.map(m => m.character);
const [hero,guard,mira] = ids;
const sword = "sword:fine", high = "sword:superior", mail = "unit_fighter:fine";
const power = "front:power:fine", vigor = "front:vigor:fine", fire = "unit_fighter:fire:fine";
const all = [...pieces.keys()];
function kit(...keys: string[]): SavedStory {
  return {...save, gear: keys.map(piece => ({piece,count:1})), setups: []};
}
function put(s: SavedStory, id: string, slot: Slot, key: string) {
  s.setups = equip(s,id,slot,key);
  expect(wornAt(wearer(s,id).worn,slot)?.key).toBe(key);
}
const worn = (s: SavedStory, id = hero) => slots.map(slot => wornAt(wearer(s,id).worn,slot)?.key ?? null);

test("old and current saves open, filtering only unknown locks, elements and duplicate kinds",()=>{
  const s = kit(sword);
  put(s,hero,"weapon",sword);
  expect(checkStorySave(story,{...s,schema_version:"1.13"})).toEqual(s);
  const setup = {...s.setups[0],locked:["first","other","first","weapon"],
    loadouts:[["power","power"],["xxx","guard"]].map((accessories,i) =>
      ({ name:String(i),setup:{},gear:{element:"rain",accessories} }))};
  const row = checkStorySave(story,{...s,setups:[setup]})!.setups[0];
  expect(row.locked).toEqual(["first","weapon"]);
  expect(row.loadouts.map(l => l.gear)).toEqual([{accessories:["power",null]},{accessories:[null,"guard"]}]);
});

test.each(starters)("loadouts use the best grade for %s including the unit's own gear",unit=>{
  const s = kit(...all);
  s.party = [{character:hero,unit}];
  const {weapon,fit} = wearer(s,hero);
  for (const element of [undefined,"ice","fire","lightning"] as const) {
    const gear = {element,accessories:["guard" as const,"swift" as const]};
    s.setups = dress(s,hero,weapon,gear);
    expect(worn(s)).toEqual([weapon+":master", [unit,element,"master"].filter(Boolean).join(":"),
      fit+":guard:master",fit+":swift:master"]);
    expect(rememberGear(wearer(s,hero))).toEqual(gear);
    const held = {weapon,items:[null,null] as [null,null],gear};
    const saved = editPlace([],0,"Everyday",held);
    expect(editPlace(saved,0,"New name")[0].gear).toEqual(gear);
    expect(matches(held,saved[0].setup,{element,accessories:["swift","guard"]})).toBe(true);
    expect(matches(held,saved[0].setup,{element,accessories:[null,"guard"]})).toBe(false);
    expect(matches(held,saved[0].setup)).toBe(true);
    s.setups = dress(s,hero,weapon);
    expect(rememberGear(wearer(s,hero))).toEqual(gear);
  }
});

test("missing requests use plain or empty, fill only gaps, count both holders and respect a forbidden weapon",()=>{
  const s = kit(sword,high,mail,vigor,power,"front:swift:fine");
  put(s,hero,"weapon",sword);
  put(s,guard,0,vigor);
  const names = {[hero]:"You",[guard]:"Ser Aldric", other:"Ilsa"};
  const plan = {element:"fire" as const,accessories:["vigor" as const,"power" as const]};
  s.setups = dress(s,hero,"staff",plan);
  expect(worn(s)).toEqual([sword,null,null,power]);
  const missing = gaps(s,hero,plan,names);
  expect(missing.map(g=>g.message)).toEqual(["Fighter's mail (Fire): none left in the stash.",
    "Vigor charm: Ser Aldric is wearing it."]);
  s.setups = fillGear(s,hero,missing.map(g=>g.slot));
  expect(worn(s)).toEqual([sword,mail,"front:swift:fine",power]);
  expect(worn(s,guard)[2]).toBe(vigor);
  s.party = [...s.party,{character:"other",unit:"unit_guard"}];
  s.gear.find(g=>g.piece===vigor)!.count++;
  put(s,"other",0,vigor);
  s.setups = dress(s,hero,"bow",plan);
  expect(worn(s)[0]).toBeNull();
  expect(gaps(s,hero,plan,names)[1].message).toBe("Vigor charm: Ser Aldric and Ilsa are wearing it.");
  s.setups = dress(s,hero,"sword",{accessories:[null,null]});
  expect(worn(s)).toEqual([high,mail,null,null]);
  expect(inventory(s).every(p=>p.free>=0)).toBe(true);
});

test("training priority, ties and fallback",()=>{
  expect(wantedKinds(["hp"])).toEqual(["vigor","guard"]);
  expect(wantedKinds(["speed"])).toEqual(["swift","vigor"]);
  expect(wantedKinds(["magic","attack"])).toEqual(["power","vigor"]);
  expect(wantedKinds(["defense","resistance"])).toEqual(["guard","vigor"]);
  expect(wantedKinds(["defense","speed"])).toEqual(["guard","swift"]);
  const s = kit(power,vigor,"front:guard:fine","front:swift:fine","front:guard:master");
  s.progress = s.progress.map(p=>p.character === hero ? {...p,growth:[{from:1,focus:["attack"]}]} : p);
  put(s,hero,0,"front:guard:master");
  put(s,hero,1,"front:swift:fine");
  s.setups = optimize(s,[hero]).setups;
  expect(worn(s).slice(2)).toEqual(["front:guard:master",power]);
  const other = kit("front:swift:fine","front:guard:fine","front:guard:master");
  other.progress = s.progress;
  other.setups = optimize(other,[hero]).setups;
  expect(worn(other).slice(2)).toEqual(["front:guard:master","front:swift:fine"]);
});

test("locks include empty slots, hand edits and loadouts bypass them, elemental armor is never selected or replaced",()=>{
  const s = kit(sword,high,fire,mail,power,vigor);
  for (const slot of slots) s.setups = toggleLock(s,hero,slot);
  expect(optimize(s,[hero]).setups).toEqual(s.setups);
  put(s,hero,"weapon",sword);
  s.setups = dress(s,hero,"sword",{element:"fire",accessories:[null,"power"]});
  expect(worn(s)).toEqual([high,fire,null,power]);
  expect(wearer(s,hero).locked).toHaveLength(4);
  for (const slot of slots) s.setups = toggleLock(s,hero,slot);
  s.setups = optimize(s,[hero]).setups;
  expect(worn(s)).toEqual([high,fire,vigor,power]);
  expect(optimize(kit(fire),ids).setups).toEqual([]);
});

test("party passes upgrades back in order and borrowing reports the net loss",()=>{
  const s = kit(sword,high);
  put(s,guard,"weapon",sword);
  const normal = proposal(s,[hero,guard]);
  expect(normal.units.map(u=>u.user.id)).toEqual([hero]);
  expect(optimize(s,[hero,guard]).transfers.size).toBe(0);
  const back = proposal(s,[guard,hero]);
  expect(back.count).toBe(2);
  expect(worn({...s,setups:back.setups})[0]).toBe(sword);
  const b = kit(sword,high);
  put(b,guard,"weapon",high);
  put(b,hero,"weapon",sword);
  expect(proposal(b,[hero]).count).toBe(0);
  const plan = proposal(b,[hero],[guard]);
  expect(plan.units[1].changes[0]).toMatchObject({to:hero,piece:{key:sword},old:{key:high}});
  expect(plan.count).toBe(2);
  expect(worn(b)[0]).toBe(sword);
  b.setups = toggleLock(b,guard,"weapon");
  expect(proposal(b,[hero],[guard]).count).toBe(0);
  b.setups = toggleLock(b,guard,"weapon");
  b.gear[1].count++;
  expect(optimize(b,[hero],[guard]).transfers.size).toBe(0);
});

test.each([234,456,789,111])("random inventories converge with exact deltas and intact setups (seed %i)", start=>{
  let seed = start;
  function random(n: number) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    return seed % n;
  }
  for (let i=0; i<30; i++) {
    const s = kit(...all.filter(()=>random(5)===0));
    for (const id of ids) {
      for (const slot of slots) {
        if (random(3)===0) s.setups = toggleLock(s,id,slot);
      }
    }
    s.party = s.party.map(m => ({...m, unit:starters[random(starters.length)]}));
    s.setups = s.setups.map(r=>({...r, worn:undefined, setup:{items:[null,null]},
      loadouts:[{name:"Daily", setup:{weapon:"bow"}}]}));
    for (const id of ids) {
      for (const slot of slots) {
        if (random(3) === 0) continue;
        const w = wearer(s,id);
        const stock = inventory(s).filter(p => p.free && fits(w,p,slot));
        const pick = stock[random(stock.length)];
        if (pick) s.setups = equip(s,id,slot,pick.key);
      }
    }
    const before = structuredClone(s);
    const plan = proposal(s,ids);
    const upgraded = {...s,setups:plan.setups};
    expect(s).toEqual(before);
    expect(proposal(s,ids)).toEqual(plan);
    expect(proposal(upgraded,ids).count).toBe(0);
    expect(inventory(upgraded).every(p=>p.free>=0)).toBe(true);
    for (const id of ids) {
      const a = wearer(s,id), b = wearer(upgraded,id);
      expect({...b,worn:a.worn}).toEqual(a);
      const row = s.setups.find(r=>r.character===id);
      if (row) expect({...upgraded.setups.find(r=>r.character===id),worn:row.worn}).toEqual(row);
      const changes = plan.units.find(u=>u.user.id===id)?.changes ?? [];
      const gains = (user: typeof a) => gearGains(battleGear(user.worn ?? {},user.weapon) ?? {},user.level,user.weapon);
      const previous = gains(a), after = gains(b);
      const kinds = [wornAt(b.worn,0)?.kind,wornAt(b.worn,1)?.kind].filter(Boolean);
      expect(new Set(kinds).size).toBe(kinds.length);
      for (const slot of slots) {
        const old = wornAt(a.worn,slot), piece = wornAt(b.worn,slot);
        if (a.locked.includes(lockKey(slot))) expect(piece).toBe(old);
        expect(piece?.rank ?? 0).toBeGreaterThanOrEqual(old?.rank ?? 0);
        expect(changes.some(c=>c.slot===slot)).toBe(piece!==old);
        if (old?.gear.armor?.element) expect(piece).toBe(old);
      }
      for (const stat of ["attack","defense","resistance","hp","magic","speed"] as const) {
        const sum = changes.flatMap(c=>differences(a,c.old,c.piece))
          .reduce((n,d)=>d.stat===stat ? n+d.delta : n,0);
        expect(sum).toBeCloseTo((after[stat]??0)-(previous[stat]??0));
      }
    }
  }
});

test("leaving and deaths clear locks, including Killed on a sent quest",()=>{
  const hold = {...jumpToScene(story,"hold",now)!,line_index:6};
  hold.setups = toggleLock(hold,mira,"armor");
  const result = {outcome:"victory" as const,items_used:[],turns:5,unit_fates:{char_mira:"dead" as const}};
  expect(continueBattle(story,hold,result,now).save.setups.some(r=>r.character===mira)).toBe(false);
  const left = enterStoryScene(story,{...hold,party:hold.party.filter(m=>m.character!==mira)});
  expect(left.setups.find(r=>r.character===mira)?.locked).toBeUndefined();
  const offer = {quest:"brother-osk-will-not-run",days:1,size:4,level:6};
  const s = {...save,story_mode:true,setups:hold.setups,quests:{...save.quests,board:[offer]}};
  const sent = {...result,telling:{told:true as const,wounded:[]}};
  const next = settleQuest(story,s,notices,offer.quest,ids,sent,now).next;
  expect(next.setups.some(r=>r.character===mira)).toBe(false);
});

test("a locked kind stays unique and a released copy becomes available",()=>{
  const s = kit(power,"front:power:master",vigor);
  put(s,hero,0,power);
  put(s,guard,0,vigor);
  s.setups = toggleLock(s,guard,0);
  s.progress = s.progress.map(p=>({...p,growth:[{from:1,focus:["attack"]}]}));
  const next = {...s,setups: optimize(s,[hero,guard]).setups};
  expect(worn(next,guard).slice(2)).toEqual([vigor,power]);
  expect(worn(next,hero)[2]).toBe("front:power:master");
  const locked = {...s,setups:toggleLock(s,hero,0)};
  const after = {...locked,setups:optimize(locked,[hero]).setups};
  expect(worn(after,hero).slice(2)).toEqual([power,null]);
});

test("the second pass gives an earlier member the unwanted accessory released later",()=>{
  const s = kit(power,"front:power:superior","front:swift:fine");
  put(s,hero,0,power);
  put(s,guard,0,"front:swift:fine");
  s.setups = toggleLock(s,hero,0);
  s.setups = toggleLock(s,guard,1);
  s.progress = s.progress.map(p=>({...p,growth:[{from:1,focus:["attack"]}]}));
  expect(proposal(s,[hero]).count).toBe(0);
  const next = {...s,setups: optimize(s,[hero,guard]).setups};
  expect(worn(next,guard)[2]).toBe("front:power:superior");
  expect(worn(next,hero).slice(2)).toEqual([power,"front:swift:fine"]);
});

test.each([0, 1, 2])("single Optimize only refits the %i members who gave up gear", count => {
  const s = kit(sword, high, power, "light:swift:fine", "caster:guard:fine");
  const [, , , mage] = ids;
  const donors = ids.slice(1);
  if (count) put(s, guard, "weapon", high);
  if (count === 2) {
    s.party = s.party.map(m => m.character === mira ? { ...m, unit: "unit_fighter", weapon: "sword" } : m);
    put(s, mira, 0, power);
  }
  const plan = proposal(s, [hero], donors);
  const next = { ...s, setups: plan.setups };
  expect(plan.units.map(u => u.user.id)).toEqual(ids.slice(0, count + 1));
  expect(worn(next)[0]).toBe(high);
  if (count) expect(worn(next, guard)[0]).toBe(sword);
  for (const id of donors.slice(count)) expect(worn(next, id)).toEqual(worn(s, id));
  // The party page can still refit the whole bench, even with a lineup of one.
  const party = proposal(s, [hero], donors, false);
  expect(party.units.some(u => u.user.id === mage)).toBe(true);
});
