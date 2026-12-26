import { expect, test } from "vitest";
import { renderToStaticMarkup as render } from "react-dom/server";
import { AreaHits } from "../components/AreaHits";
import { DispelPanel, SkillPanel } from "../components/BattleSkills";
import { UnitDetails } from "../components/UnitDetails";
import { latestEvent } from "../components/latestEvent";
import { areaCentres, previewArea } from "../src/engine/core/area";
import { endPhase, waitUnitById, type BattleState } from "../src/engine/core/battleState";
import { beginChannel, channelMarks, finishUnitTurn, releasePreview } from "../src/engine/core/channel";
import { safePositions } from "../src/engine/core/enemyChannel";
import { previewDispel, previewItem, previewSkill } from "../src/engine/core/skills";
import { silence } from "../src/engine/core/status";
import { itemsById } from "../src/translate/itemRegistry";
import { prepareBattle } from "../src/translate/prepareBattle";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const fire = "cleansing_fire";
const at = (column: number, row = 5) => ({column,row});
const get = (state: BattleState, id: string) => state.units.find(u => u.id === id)!;

function setup(level = 20, id = "unit_class_mage") {
  const s = fieldLineup(base,4,[id,"unit_fighter","unit_guard"],level,
    {[id]:["magic","resistance"]},[id+":sage"]);
  const user = s.units.find(u => u.promotedLetters === "SG")!;
  const ally = get(s,"fighter"), foe = get(s,"enemy_fighter");
  s.phase = "ally";
  s.selectedUnitId = user.id;
  s.units.forEach((u,i) => Object.assign(u,at(i,9),{exactSpeed:10}));
  Object.assign(user,at(4),{slots:["healing_tonic","smelling_salts"]});
  Object.assign(ally,at(5),{hp:50});
  Object.assign(foe,at(5,4));
  return {s,user,ally,foe};
}

test.each([["unit_class_mage",27],["unit_acolyte",21]] as const)("Dispel with %s can heal alone or clear and heal", (id, amount) => {
  const {s,user,ally} = setup(20,id);
  expect(render(<UnitDetails unit={user} inspecting={false}/>)).toContain("Purify · dispels heal, heals dispel");
  const heal = previewDispel(s,"dispel",ally)!;
  expect(get(heal.result,ally.id).hp).toBe(50+amount);
  expect(render(<DispelPanel preview={heal}/>)).toContain("Nothing to remove");
  expect(latestEvent(heal.result)).toContain("+"+amount);
  Object.assign(ally,{hp:ally.maxHp-3,chill:2,fortifyBonus:6});
  const combined = previewDispel(s,"dispel",ally)!;
  expect(get(combined.result,ally.id)).toMatchObject({hp:ally.maxHp,fortifyBonus:6});
  expect(get(combined.result,ally.id).chill).toBeUndefined();
  expect(render(<DispelPanel preview={combined}/>)).toContain("Removes: Frostbound");
  expect(render(<DispelPanel preview={combined}/>)).toContain("+3 HP");
  expect(latestEvent(combined.result)).toBe("Sage dispelled Frostbound from Fighter · +3 HP");
});

test("Pure healing starts at 16. Dispel on an illusion, self or enemy never adds HP", () => {
  const lower = setup(15);
  expect(previewDispel(lower.s,"dispel",lower.ally)).toBeNull();
  lower.ally.chill = 1;
  expect(get(previewDispel(lower.s,"dispel",lower.ally)!.result,"fighter").hp).toBe(50);
  const {s,user,ally,foe} = setup(16);
  expect(previewDispel(s,"dispel",ally)!.healed).toBeGreaterThan(0);
  user.hp -= 20;
  foe.hp -= 20;
  expect(previewDispel(s,"dispel",user)).toBeNull();
  user.pinned = true;
  foe.imbue = "fire";
  foe.illusion = at(3);
  for (const target of [user,foe]) {
    const cast = previewDispel(s,"dispel",target)!;
    expect(get(cast.result,target.id).hp).toBe(target.hp);
  }
  expect(get(previewDispel(s,"dispel",at(3))!.result,foe.id).illusion).toBeUndefined();
});

test.each([1,2,3])("Mend removes %i chill, Silence, Sunder and Pinned and keeps helpful effects", chill => {
  const {s,user,ally} = setup(20,"unit_acolyte");
  Object.assign(ally,{chill,pinned:true,silencePhases:1,sunderedUntil:"enemy",aegis:7});
  const cast = previewSkill(s,"mend",ally.id)!;
  const healed = get(cast.result,ally.id);
  expect(healed.hp).toBe(50+user.stats.magic);
  expect(healed.aegis).toBe(7);
  for (const field of ["chill","pinned","silencePhases","sunderedUntil"]) expect(healed).not.toHaveProperty(field);
  const text = "Clears: Silence, Sunder, Pinned, " + ["","Chilled","Frostbound","Frozen"][chill];
  const html = render(<SkillPanel state={s} user={user} preview={cast} actionId="mend" item={false}/>);
  expect(html).toContain(text);
  expect(html).not.toContain("Removes:");
  expect(latestEvent(cast.result)).toContain("Heals 41 HP · "+text);
});

test("tonic cleanses self and allies, a revival does not", () => {
  const {s,user,ally} = setup();
  for (const target of [user,ally]) {
    Object.assign(target,{hp:40,silencePhases:1});
    const tonic = previewItem(s,"healing_tonic",target.id)!;
    expect(get(tonic.result,target.id).silencePhases).toBeUndefined();
    expect(render(<SkillPanel state={s} user={user} preview={tonic} actionId="healing_tonic" item/>)).toContain("Clears: Silence");
    expect(latestEvent(tonic.result)).toContain("Clears: Silence");
  }
  Object.assign(ally,{hp:0,downed:true,sunderedUntil:"enemy"});
  const revived = previewItem(s,"smelling_salts",ally.id)!;
  expect(get(revived.result,ally.id)).toMatchObject({hp:Math.round(ally.maxHp/2),sunderedUntil:"enemy"});
});

test("a dispelling item uses the same half-Magic rule without adding an item to the registry", () => {
  const {s,user,ally} = setup();
  const item = {...itemsById.get("healing_tonic")!, id: "test_dispel"};
  user.slots = [item.id,null];
  try {
    itemsById.set(item.id,{...item,effect:{type:"dispel"}});
    ally.chill = 3;
    const after = get(previewItem(s,item.id,ally.id)!.result,ally.id);
    expect(after.hp).toBe(77);
    expect(after.chill).toBeUndefined();
  } finally {
    itemsById.delete(item.id);
  }
});

test("Cleansing Fire previews and resolves damage before removing enemy wards and Stealth", () => {
  const {s,user,foe,ally} = setup();
  Object.assign(foe,{sanctuary:12,fortifyBonus:9,aegis:6,imbue:"fire",iced:true,stealth:{hidden:true,bonus:.5}});
  const other = get(s,"enemy_guard");
  Object.assign(other,at(6,4),{elementalShield:"fire",chill:1,fortifyBonus:7});
  const victim = get(s,"enemy_monk");
  Object.assign(victim,at(6),{chill:2,illusion:at(5,3)});
  Object.assign(ally,{chill:3,pinned:true,silencePhases:1,sunderedUntil:"enemy",illusion:at(4,4)});
  Object.assign(user,{hp:50,pinned:true});
  const down = get(s,"guard");
  Object.assign(down,at(6,3),{hp:0,downed:true,sunderedUntil:"enemy"});
  const preview = previewArea(s,user.id,fire,at(5,4))!;
  expect(preview.friendly).toBe(false);
  const html = render(<AreaHits preview={preview}/>);
  for (const line of ["Cleansed","+27","Fortify","Sanctuary","Aegis","Stealth","Elemental Shield","Imbued weapon","Iced weapon"]) {
    expect(html).toContain(line);
  }
  const pending = preview.result;
  expect(get(pending,user.id).cooldowns[fire]).toBe(2);
  const [mark] = channelMarks(pending);
  expect(mark.tiles).toHaveLength(9);
  expect(new Set(mark.tiles.map(t => t.column))).toEqual(new Set([4,5,6]));
  expect(new Set(mark.tiles.map(t => t.row))).toEqual(new Set([3,4,5]));
  const landed = releasePreview(pending,mark.caster)!.result;
  const stripped = get(landed,foe.id);
  expect(stripped.hp).toBe(foe.hp-(user.stats.magic-foe.stats.resistance-12));
  for (const key of ["sanctuary","fortifyBonus","aegis","imbue","iced","stealth"]) expect(stripped[key as keyof typeof stripped]).toBeUndefined();
  expect(get(landed,other.id).hp).toBe(other.hp-Math.round(Math.round((user.stats.magic-other.stats.resistance)*1.5)/2));
  expect(get(landed,other.id).chill).toBeUndefined();
  expect(get(landed,other.id).elementalShield).toBeUndefined();
  expect(get(landed,other.id).fortifyBonus).toBeUndefined();
  expect(get(landed,victim.id).hp).toBe(victim.hp-2*(user.stats.magic-victim.stats.resistance));
  expect(get(landed,victim.id).chill).toBeUndefined();
  expect(get(landed,user.id).hp).toBe(50);
  expect(get(landed,user.id).pinned).toBeUndefined();
  expect(get(landed,ally.id).hp).toBe(77);
  for (const key of ["chill","pinned","silencePhases","sunderedUntil"]) expect(get(landed,ally.id)).not.toHaveProperty(key);
  expect(get(landed,down.id)).toEqual(down);
  expect(landed.units.some(u => u.illusion)).toBe(false);
  expect(previewArea(s,user.id,"flame_cross",ally)!.hits.find(h => h.hit.id === ally.id)!.damage).toBeGreaterThan(0);
});

test("level 19, clipped corner, enemy avoidance and adjacent-only centres without a staff", () => {
  const lower = setup(18);
  expect(previewArea(lower.s,lower.user.id,fire,at(4))).toBeNull();
  const {s,user,foe} = setup(19);
  Object.assign(user,at(4,0));
  const pending = previewArea(s,user.id,fire,at(0,0))!.result;
  expect(channelMarks(pending)[0].tiles).toHaveLength(4);
  const safe = {...at(2,0),steps:1};
  expect(safePositions(pending,foe,[safe,{...at(1,1),steps:1}])).toEqual([safe]);
  Object.assign(user,at(4),{weapon:undefined});
  expect(areaCentres(user,user.skills.find(k => k.id === fire)!)).toHaveLength(4);
  expect(previewArea(s,user.id,fire,at(4,3))).toBeNull();
  expect(previewArea(s,user.id,fire,at(4,4))).toBeTruthy();
});

test.each([[10,4],[15,3],[20,2]])("Speed %i follows a unit for %i completions", (speed,turns) => {
  const {s,user,foe} = setup();
  Object.assign(user,{exactSpeed:speed});
  const cast = beginChannel(s,user.id,fire,{kind:"unit",unitId:foe.id});
  Object.assign(get(cast,foe.id),at(8,2));
  expect(channelMarks(cast)[0].centre).toEqual(at(8,2));
  let next = endPhase(cast);
  const enemies = next.units.filter(u => u.faction === "enemy");
  for (let i=0; i<turns; i++) {
    expect(channelMarks(next)[0].turns).toBe(turns-i);
    next = finishUnitTurn(next,enemies[i].id);
  }
  expect(get(next,foe.id).hp).toBeLessThan(foe.hp);
  expect(channelMarks(next)).toHaveLength(0);
});

test("caster deadline and interruption", () => {
  const {s,user,foe} = setup();
  s.units = [user,foe];
  const pending = previewArea(s,user.id,fire,foe)!.result;
  const next = endPhase(endPhase(pending));
  expect(channelMarks(next)[0].turns).toBe(3);
  expect(get(waitUnitById(next,user.id),foe.id).hp).toBeLessThan(foe.hp);
  expect(channelMarks(silence(next,foe.id,user.id))).toHaveLength(0);
});
