import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";
import { SkillList } from "../components/BattleSkills";
import { UnitDetails } from "../components/UnitDetails";
import { endPhase, waitUnit, type BattleState } from "../src/engine/core/battleState";
import { attackUnitById } from "../src/engine/core/combat";
import { castingMoves } from "../src/engine/core/actionReach";
import { credit, judgmentCap } from "../src/engine/core/paladin";
import { previewSkill, previewSkillById, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { skillsById } from "../src/translate/skillRegistry";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
function battle(staff = false) {
  const origin = staff ? "unit_acolyte" : "unit_guard";
  const s = fieldLineup(base,4,["unit_fighter",origin],20,
    {[origin]:["defense","resistance"]}, [origin+":paladin"]);
  const [ally,pa,foe] = s.units;
  Object.assign(ally,{column:3,row:5});
  Object.assign(pa,{column:4,row:5});
  Object.assign(foe,{column:4,row:6});
  s.phase = "ally";
  s.selectedUnitId = pa.id;
  return {s,pa,ally,foe};
}

const paladin = (state: BattleState) => state.units[1];

test("empty Judgment cannot be aimed, confirmed or reached by moving first", () => {
  const {s,pa,foe} = battle();
  const list = () => renderToStaticMarkup(<SkillList state={s} user={pa} choose={vi.fn()} cancel={vi.fn()}/>);
  const button = list().split("</button>").find(row => row.includes("Judgment Strike"));
  expect(button).toContain("<button disabled");
  expect(button).toContain("Nothing stored");
  expect(button).toContain("Strike with what you have protected and healed. Magic damage.");
  expect(castingMoves(s,"judgment_strike")).toEqual([]);
  expect(previewSkill(s,"judgment_strike",foe.id)).toBeNull();
  expect(useSkill(s,"judgment_strike",foe.id)).toBe(s);
  pa.judgment=1;
  expect(list()).not.toContain("Nothing stored");
  const hit = previewSkill(s,"judgment_strike",foe.id)!;
  expect(hit.damage).toBe(1);
  const turn = endPhase(endPhase(hit.result));
  const next = paladin(turn);
  expect(next.cooldowns.judgment_strike).toBe(0);
  expect(renderToStaticMarkup(<SkillList state={turn} user={next} choose={vi.fn()} cancel={vi.fn()}/>))
    .toContain("Nothing stored");
});

test("Judgment ignores physical protections but respects Sanctuary and Aegis", () => {
  for (const staff of [true,false]) {
    const {s,pa,foe} = battle(staff);
    pa.judgment=41;
    const damage = () => previewSkill(s,"judgment_strike",foe.id)?.damage;
    Object.assign(foe,{fortifyBonus:9,sunderedUntil:"ally",facing:"up"});
    for (const stance of [{},{holding:true},{strike:true}] as const) {
      foe.shield={...stance,fraction:0.5,priorFacing:"up"};
      expect(damage()).toBe(27);
    }
    foe.sanctuary=6;
    expect(damage()).toBe(21);
    foe.aegis=9;
    expect(damage()).toBe(18);
  }
});

test("Hold Fast can save a target of Judgment Strike", () => {
  const {s,pa,foe} = battle();
  foe.hp=10;
  foe.skills=[...foe.skills, skillsById.get("hold_fast")!];
  pa.judgment=41;
  const hit=previewSkill(s,"judgment_strike",foe.id)!;
  expect(hit.targetHpAfter).toBe(1);
  expect(hit.result.units[2].holdFastUsed).toBe(true);
});

test.each([23,41,69])("sheet distinguishes stored %i from the current cap", stored => {
  const {pa} = battle();
  pa.judgment=stored;
  const sheet = renderToStaticMarkup(<UnitDetails unit={pa} inspecting={false}/>);
  expect(sheet).toContain("Judgment · "+stored+" · cap 41");
});

test("Devotion and prevention use the live Aegis cap, and expiry cannot trim it", () => {
  const {s,pa,foe,ally} = battle();
  expect(judgmentCap(pa)).toBe(41);
  pa.judgment=40;
  ally.hp-=40;
  expect(paladin(waitUnit(s)).judgment).toBe(41);
  const ward = useSkill(s,"aegis",ally.id);
  expect(judgmentCap(paladin(ward))).toBe(83);
  const waited = waitUnit(ward);
  expect(paladin(waited).judgment).toBe(51);
  const enemy = endPhase(waited);
  const attacker = enemy.units.find(u => u.id===foe.id)!;
  attacker.stats.attack=70;
  Object.assign(attacker,{exactSpeed:50});
  const hit = attackUnitById(enemy,foe.id,pa.id);
  expect(paladin(hit).judgment).toBe(83);
  const next = endPhase(hit);
  expect(judgmentCap(paladin(next))).toBe(41);
  expect(paladin(next).judgment).toBe(83);
  expect(paladin(waitUnit({...next,selectedUnitId:pa.id})).judgment).toBe(83);
});

test("Sunder reduces room for gains and never removes credit", () => {
  const {s,pa,foe} = battle();
  pa.judgment=83;
  const enemy = endPhase(s);
  const hit = previewSkillById(enemy,foe.id,"sunder",pa.id)!.result;
  const cut = paladin(hit);
  expect(judgmentCap(cut)).toBe(29);
  expect(cut.judgment).toBe(83);
  expect(credit(cut,10).judgment).toBe(83);
  expect(credit({...cut,judgment:25},10).judgment).toBe(29);
});

test("Fortify and Sanctuary compete independently with Aegis without inflating its grant", () => {
  const {s,pa} = battle();
  pa.fortifyBonus=25;
  pa.sanctuary=15;
  expect(credit(pa,100).judgment).toBe(81);
  const shielded = paladin(useSkill(s,"aegis",pa.id));
  expect(shielded.aegis).toBe(21);
  expect(credit(shielded,100).judgment).toBe(87);
  expect(credit({...shielded,sunderedUntil:"enemy"},100).judgment).toBe(62);
});

test("Mend fills only to the cap active when the Paladin heals", () => {
  const {s,pa,ally} = battle(true);
  pa.judgment=40;
  ally.hp-=40;
  expect(paladin(useSkill(s,"mend",ally.id)).judgment).toBe(41);
  pa.sanctuary=12;
  expect(paladin(useSkill(s,"mend",ally.id)).judgment).toBe(53);
});
