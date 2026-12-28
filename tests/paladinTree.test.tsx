import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SkillPanel, DownPanel } from "../components/BattleSkills";
import { UnitDetails } from "../components/UnitDetails";
import { latestEvent } from "../components/latestEvent";
import { endPhase, waitUnit, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { attackUnitById } from "../src/engine/core/combat";
import { previewArea } from "../src/engine/core/area";
import { moveUnit, undoMove } from "../src/engine/core/movement";
import { raiseShield } from "../src/engine/core/shield";
import { previewSkill, previewSkillById, useSkill, useItem } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { equippedSkills, skillsById } from "../src/translate/skillRegistry";
import { weaponsById } from "../src/translate/weapons";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const get = (state: BattleState, u: BattleUnit) => state.units.find(x => x.id === u.id)!;
const place = (u: BattleUnit, column: number, row: number) => Object.assign(u, { column, row });
const down = (u: BattleUnit, downCount = 2) => Object.assign(u, {hp:0, downed:true, downCount});
const sheet = (unit: BattleUnit) => renderToStaticMarkup(<UnitDetails unit={unit} inspecting={false} />);
function lab(staff = false, level = 20) {
  const id = staff ? "unit_acolyte" : "unit_guard";
  const s = fieldLineup(base,4,["unit_fighter",id,"unit_scout","unit_class_mage"], level,
    {[id]:["defense","resistance"]}, [id+":paladin"]);
  const pa = s.units.find(u => u.rosterRef === id && u.faction === "ally")!;
  const [up, left, right] = s.units.filter(u => u.faction === "ally" && u !== pa);
  const [foe, guard, , arch] = s.units.slice(4);
  place(pa,4,5); place(up,4,4); place(left,3,5); place(right,5,5);
  place(foe,4,6); place(guard,2,4); place(arch,6,4);
  s.phase = "ally";
  s.selectedUnitId = pa.id;
  return {s, pa, up, left, right, foe, guard, arch};
}

test.each([false,true])("Devotion reads exact personal Resistance for either origin (staff %s)", staff => {
  const {s,pa,up} = lab(staff);
  up.hp = 50;
  Object.assign(pa, {silencePhases:1,aegis:20,sanctuary:25,fortifyBonus:20});
  const result = waitUnit(s);
  const amount = staff ? 17 : 11; // 12.5% or 8% of 136.
  expect(get(result,up).hp).toBe(50+amount);
  expect(get(result,pa).judgment).toBe(amount);
  expect(sheet(pa)).toContain(staff ? "Devotion · 13%" : "Devotion · 8%");
  expect(latestEvent(result)).toBe("Devotion: Fighter +"+amount);
});

test("16 grants Devotion and only 19 grants a store", () => {
  for (const level of [15,16,18,19]) {
    const {s,pa,up} = lab(false,level);
    up.hp--;
    const result = waitUnit(s);
    expect(get(result,up).hp).toBe(up.hp + Number(level >= 16));
    expect(get(result,pa).judgment).toBe(level >= 19 ? 1 : undefined);
    expect(pa.skills.some(skill => skill.judgment)).toBe(level >= 19);
  }
});

test("Devotion skips self and full HP, ranks by share then HP then up, down, left, right", () => {
  const {s,pa,up,left,right,foe} = lab();
  pa.hp = 1;
  expect(waitUnit(s).log).toHaveLength(0);
  Object.assign(up,{hp:30,maxHp:100});
  Object.assign(left,{hp:40,maxHp:200});
  expect(get(waitUnit(s),left).hp).toBe(56);
  left.hp=60;
  expect(get(waitUnit(s),up).hp).toBe(38);
  const below = {...up, id:"below",column:4,row:6};
  place(foe,4,8);
  s.units.unshift(below);
  for (const u of [left,right]) Object.assign(u,{hp:30,maxHp:100});
  for (const u of [up,below,left,right]) {
    const result = waitUnit(s);
    expect(get(result,u).hp).toBe(38);
    expect(get(result,pa).hp).toBe(1);
    u.hp=u.maxHp;
  }
});

test("A creature is eligible and the minimum is one HP", () => {
  const {s,up,right} = lab();
  up.creature = {ownerId:right.id,element:"fire",leash:3};
  up.hp=2; up.maxHp=4;
  expect(get(waitUnit(s),up).hp).toBe(3);
});

test("Raise Shield, End turn, moving then acting and automatic wait all heal exactly once", () => {
  const {s,pa,up,foe} = lab();
  up.hp=50;
  const raised = raiseShield(s,"up");
  expect(get(raised,up).hp).toBe(61);
  expect(get(undoMove(raised),up).hp).toBe(50);
  expect(get(endPhase(raised),up).hp).toBe(61);
  expect(get(endPhase(s),up).hp).toBe(61);
  pa.hasMoved=true;
  expect(get(attackUnitById(s,pa.id,foe.id),up).hp).toBe(61);
  const a = lab(true);
  a.up.hp=50;
  place(a.up,4,3);
  place(a.foe,9,9);
  a.pa.silencePhases=1;
  a.pa.hasAttacked=true;
  a.pa.slots=[null,null];
  const moved = moveUnit(a.s,4,4);
  expect(get(moved,a.pa).hasActed).toBe(true);
  expect(get(moved,a.up).hp).toBe(67);
});

test("Heal and vigil happen together, Undo restores both, ticking precedes revival", () => {
  const {s,pa,up,left} = lab();
  up.hp=50;
  down(left);
  const waited = waitUnit(s);
  expect(get(waited,pa)).toMatchObject({judgment:11,vigil:left.id});
  expect(latestEvent(waited)).toBe("Devotion: Fighter +11 · Keeping vigil over Scout");
  expect(renderToStaticMarkup(<DownPanel state={waited} unit={left} />)).toContain("Vigil · revives next turn");
  const undo = undoMove(waited);
  expect(get(undo,up).hp).toBe(50);
  expect(get(undo,pa).judgment).toBe(0);
  expect(get(undo,pa).vigil).toBeUndefined();
  expect(undo.log).toEqual(s.log);
  const enemy = endPhase(waited);
  expect(get(enemy,left).downCount).toBe(1);
  const next = endPhase(enemy);
  expect(get(next,left)).toMatchObject({hp:9,downCount:2,downed:false,hasActed:false,hasMoved:false});
  expect(get(next,pa).judgment).toBe(20);
  expect(get(next,pa).vigil).toBeUndefined();
});

test("Vigil chooses the smallest count, breaks ties up first, never delays death or exceeds three", () => {
  const {s,pa,up,left} = lab();
  down(up); down(left);
  expect(get(waitUnit(s),pa).vigil).toBe(up.id);
  down(left,1);
  expect(get(waitUnit(s),pa).vigil).toBe(left.id);
  const result = endPhase(endPhase(s));
  expect(get(result,left).defeated).toBe(true);
  expect(get(result,up).downed).toBe(true);
  const capped = lab();
  down(capped.up,3);
  capped.pa.vigil = capped.up.id;
  capped.s.phase="enemy";
  expect(get(endPhase(capped.s),capped.up).downCount).toBe(3);
});

test("Push, a downed Paladin or an earlier revival breaks the vigil", () => {
  const {s,pa,up,left,guard,foe} = lab();
  down(left);
  place(up,5,4);
  place(guard,4,4);
  place(foe,7,7);
  const enemy = endPhase(s);
  const bash = previewSkillById(enemy,guard.id,"guard_bash",pa.id)!.result;
  expect(get(bash,pa).row).toBe(6);
  expect(get(bash,pa).vigil).toBeUndefined();
  expect(get(endPhase(bash),left).downed).toBe(true);
  Object.assign(get(enemy,pa),{hp:1,judgment:32});
  const fall = attackUnitById(enemy,guard.id,pa.id);
  expect(get(fall,pa)).toMatchObject({downed:true,judgment:0});
  expect(get(fall,pa).vigil).toBeUndefined();
  expect(get(endPhase(fall),left).downed).toBe(true);
  place(up,3,4);
  const waited = waitUnit(s);
  const revived = useItem({...waited,selectedUnitId:up.id},"smelling_salts",left.id);
  expect(get(revived,left).downed).toBe(false);
  expect(get(revived,pa).vigil).toBeUndefined();
});

test.each([false,true])("Judgment matches its weapon (staff %s) and spends the store once", staff => {
  const {s,pa,foe} = lab(staff);
  const skill = pa.skills.find(sk => sk.judgment)!;
  expect(skill).toMatchObject({range:staff?2:1,contact:staff?"ranged":"melee",cooldown:1});
  expect(equippedSkills([skill]).skills).toEqual([]);
  expect(gearBlocked()).toEqual(["axe","bow","daggers","fists","lance"]);
  pa.judgment=1;
  place(foe,4,7);
  expect(!!previewSkill(s,skill.id,foe.id)).toBe(staff);
  place(foe,4,6);
  Object.assign(pa,{aegis:20,fortifyBonus:30,sanctuary:30,exactSpeed:90});
  Object.assign(foe.stats,{defense:18,resistance:14});
  for (const [stored,damage] of [[1,1],[23,9],[41,27],[62,48],[83,69]]) {
    pa.judgment=stored;
    const preview = previewSkill(s,skill.id,foe.id)!;
    expect(preview.damage).toBe(damage);
    expect(get(preview.result,foe).hp).toBe(foe.hp-damage);
    expect(preview).not.toHaveProperty("secondDamage");
    expect(get(preview.result,pa)).toMatchObject({judgment:0,hasAttacked:true,cooldowns:{judgment_strike:1}});
    expect(undoMove(preview.result)).toBe(preview.result);
    expect(latestEvent(preview.result)).toContain("Judgment Strike on Enemy Slayer: "+damage+" damage");
    expect(renderToStaticMarkup(<SkillPanel state={s} user={pa} preview={preview} item={false} actionId={skill.id}/>))
      .toContain("Store "+stored);
    expect(sheet(pa)).toContain("Judgment · "+stored+" · cap 101");
  }
  pa.judgment=41;
  foe.aegis=100;
  expect(previewSkill(s,skill.id,foe.id)?.damage).toBe(11);
});

function gearBlocked() {
  return [...weaponsById].filter(([,weapon]) => !equippedSkills([skillsById.get("judgment_strike")!],weapon)
    .skills.length).map(([id]) => id).sort();
}

test.each([false,true])("Elemental Shield answers adjacent Judgment Strike (staff %s)", staff => {
  const {s,pa,foe} = lab(staff);
  pa.judgment=23;
  foe.elementalShield="fire";
  const next = useSkill(s,"judgment_strike",foe.id);
  expect(get(next,pa).judgment).toBe(0);
  expect(get(next,foe).elementalShield).toBeUndefined();
  expect(get(next,pa).hp).toBeLessThan(pa.hp);
  expect(get(next,foe).hp).toBeLessThan(foe.hp);
  expect(latestEvent(next)).toContain("Judgment Strike");
});

test("Mend credits actual healing across turns and items never add to it", () => {
  const {s,pa,up} = lab(true);
  up.hp-=7;
  const mend = useSkill(s,"mend",up.id);
  expect(get(mend,pa).judgment).toBe(7);
  expect(get(endPhase(endPhase(mend)),pa).judgment).toBe(7);
  pa.slots=["healing_tonic","smelling_salts"];
  const tonic = useItem(s,"healing_tonic",up.id);
  expect(get(tonic,up).hp).toBe(up.maxHp);
  expect(get(tonic,pa).judgment).toBe(0);
  pa.hp-=4;
  expect(get(useItem(s,"healing_tonic",pa.id),pa)).toMatchObject({hp:pa.maxHp,judgment:0});
  down(up);
  up.maxHp=50;
  pa.judgment=38;
  const salts = useItem(s,"smelling_salts",up.id);
  expect(get(salts,up).hp).toBe(25);
  expect(get(salts,pa).judgment).toBe(38);
});

test("Raise Shield credits prevented damage on both hits, only from the front", () => {
  const {s,pa,foe} = lab();
  Object.assign(foe,{exactSpeed:50});
  foe.stats.attack=46; // 21 each becomes 11 each
  for (const facing of ["up","down"] as const) {
    const enemy = endPhase(raiseShield(s,facing));
    const after = attackUnitById(enemy,foe.id,pa.id);
    expect(get(after,pa).judgment).toBe(facing==="down"?20:0);
  }
});

test.each([true,false])("Aegis credits the source for protection after Fortify on self or ally (self %s)", self => {
  const {s,pa,foe,up} = lab();
  const target = self ? pa : up;
  target.fortifyBonus=13;
  foe.stats.attack=70;
  if (!self) place(foe,4,3);
  const enemy = endPhase(useSkill(s,"aegis",up.id));
  expect(get(enemy,target).aegis).toBe(21);
  const hit = attackUnitById(enemy,foe.id,target.id);
  expect(get(hit,pa).judgment).toBe(8);
  expect(get(endPhase(hit),pa).judgment).toBe(8);
});

test("Aegis compares with Sanctuary on area hits and respects the damage floor", () => {
  const {s,pa,up,arch} = lab();
  up.sanctuary=16;
  arch.stats.magic=48;
  const enemy = endPhase(useSkill(s,"aegis",up.id));
  const hit = previewArea(enemy,arch.id,"flame_cross",up)!.result;
  // Focus increases both the actual hit and the comparison without Aegis.
  expect(get(hit,pa).judgment).toBe(30);
});

test("Aegis and a raised shield each credit only their own contribution", () => {
  const {s,pa,foe} = lab();
  foe.stats.attack=70;
  const enemy = endPhase(raiseShield(useSkill(s,"aegis",pa.id),"down"));
  const hit = attackUnitById(enemy,foe.id,pa.id);
  // Both take 12. Without Aegis 23, without shield 24.
  expect(get(hit,pa).judgment).toBe(23);
});

test("Devotion after a moved Judgment starts the next store, and Latest reports both", () => {
  const {s,pa,up,foe} = lab();
  pa.hasMoved=true;
  pa.judgment=23;
  up.hp-=12;
  const next = useSkill(s,"judgment_strike",foe.id);
  expect(get(next,pa).judgment).toBe(11);
  expect(latestEvent(next)).toContain("Judgment Strike on Enemy Slayer: 9 damage");
  expect(latestEvent(next)).toContain("Devotion: Fighter +11");
});

test("sword Judgment Strike uses magic and leaves an Ice Shield raised", () => {
  const {s,pa,foe} = lab(false);
  pa.judgment=23;
  foe.elementalShield="ice";
  const next = useSkill(s,"judgment_strike",foe.id);
  expect(get(next,foe).elementalShield).toBe("ice");
  expect(get(next,foe).hp).toBeLessThan(foe.hp);
  expect(get(next,pa).hp).toBe(pa.hp);
  expect(get(next,pa).chill).toBeUndefined();
});
