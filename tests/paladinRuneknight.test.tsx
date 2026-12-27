import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { SkillPanel } from "../components/BattleSkills";
import { PromotionPanel } from "../components/PromotionPanel";
import { endPhase, type BattleState } from "../src/engine/core/battleState";
import { attackUnit, attackOptions, effectiveDefense, effectiveResistance } from "../src/engine/core/combat";
import { canRaiseShield, raiseShield } from "../src/engine/core/shield";
import { previewSkill, skillOptions, useSkill } from "../src/engine/core/skills";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions } from "../src/translate/promotions";
import { fieldLineup } from "../src/translate/standaloneParty";

const base = prepareBattle("the-proving-ground")!.initialState!;
const get = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;
const paths = [
  ["unit_guard","unit_guard_hp","paladin","resistance","sword",["guard_bash","raise_shield","aegis"]],
  ["unit_acolyte","unit_acolyte_magic","paladin","resistance","staff",["mend","aegis"]],
  ["unit_class_mage","unit_mage_speed","runeknight","magic","staff",["flame_cross","elemental_shield"]],
  ["unit_guard","unit_guard_hp","runeknight","magic","sword",["guard_bash","raise_shield","elemental_shield"]],
] as const;

for (const [id,variant,path,partner,weapon,skills] of paths) {
  test(id + " and its variant qualify for " + path + " at 10, keep their stats, weapons and own skills", () => {
    const pair = ["defense",partner] as const;
    const focus = { [id]: pair, [variant]: pair };
    const team = [id,variant];
    const promotions = team.map(key => key + ":" + path);
    expect(eligiblePromotions({ promotions },9,focus,base)).toEqual([]);
    expect(eligiblePromotions({ promotions },10,focus,base)).toEqual(promotions);
    const plain = fieldLineup(base,4,team,10,focus);
    const promoted = fieldLineup(base,4,team,10,focus,promotions);
    expect(promoted.units.map(u => u.stats)).toEqual(plain.units.map((u,i) =>
      path === "runeknight" && weapon === "staff" && i < 2 ? {...u.stats,move:2} : u.stats));
    expect(promoted.units.slice(2)).toEqual(plain.units.slice(2));
    for (const member of promoted.units.slice(0,2)) {
      expect(member.promotedLetters).toBe(path === "paladin" ? "PA" : "RK");
      expect(member.weapon?.id).toBe(weapon);
      expect(member.skills.map(s => s.id)).toEqual(skills);
      if (path === "paladin") {
        const state = { ...promoted, phase:"ally" as const, selectedUnitId:member.id };
        expect(get(useSkill(state,"aegis",member.id),member.id).aegis).toBe(14);
      }
    }
  });
}

function lab() {
  const state = fieldLineup(base,4,["unit_guard","unit_fighter","unit_scout","unit_class_mage"],
    10,{unit_guard:["defense","resistance"]},["unit_guard:paladin"]);
  state.phase = "ally";
  state.selectedUnitId = "guard";
  return state;
}

test("Guard has six options, compact unmet rows and full eligible rows", () => {
  const stats = get(lab(),"guard").stats;
  const html = renderToStaticMarkup(<PromotionPanel id="unit_guard" level={10} stats={stats} choice={{ active:false }} />);
  expect(html.match(/<article><b>\w+/g)).toEqual(["Guardian","Knight","Sentinel","Paladin","Runeknight","Outrider"].map(n => "<article><b>"+n));
  expect(html.match(/Promote to \w+/g)).toEqual(["Promote to Paladin"]);
  expect(html).toContain("Raise Defense and Resistance");
  expect(html.match(/needs 10</g)).toHaveLength(1);
  expect(html).not.toContain("Strike once");
});

test("Aegis covers self or self and one orthogonal ally, with real before and after values", () => {
  const s = lab();
  const user = get(s,"guard");
  const lone = useSkill(s,"aegis","guard");
  expect(lone.units.filter(u => u.aegis).map(u => u.id)).toEqual(["guard"]);
  expect(skillOptions(s,user.id,"aegis").map(o => o.hit.id).sort()).toEqual(["fighter","guard","scout"]);
  const preview = previewSkill(s,"aegis","fighter")!;
  const html = renderToStaticMarkup(<SkillPanel state={s} user={user} item={false} actionId="aegis" preview={preview} />);
  expect(html).toContain("Paladin · Def 16 → 30 · Res 11 → 25");
  expect(html).toContain("Fighter · Def 10 → 24 · Res 10 → 24");
  const next = preview.result;
  expect(next.units.filter(u => u.aegis).map(u => u.id)).toEqual(["fighter","guard"]);
  expect(attackOptions(next,"guard")).toEqual([]);
  expect(canRaiseShield(get(next,"guard"))).toBe(true);
  expect(get(next,"guard")).toMatchObject({ hasActed:false, hasAttacked:true, cooldowns:{aegis:1} });
  const enemy = endPhase(raiseShield(next,"up"));
  expect(get(enemy,"fighter").aegis).toBe(14);
  const own = endPhase(enemy);
  expect(own.units.some(u => u.aegis)).toBe(false);
  expect(skillOptions(own,"guard","aegis")).toEqual([]);
  expect(skillOptions(endPhase(endPhase(own)),"guard","aegis").length).toBeGreaterThan(0);
});

test("Aegis ignores existing buffs, takes each stat's highest bonus, then applies Sunder", () => {
  const s = lab();
  Object.assign(get(s,"guard"), { fortifyBonus:19, sanctuary:4, aegis:9 });
  Object.assign(get(s,"fighter"), { fortifyBonus:3, sanctuary:18, sunderedUntil:"enemy" });
  const result = useSkill(s,"aegis","fighter");
  const guard = get(result,"guard"), fighter = get(result,"fighter");
  expect(guard.aegis).toBe(14);
  expect(effectiveDefense(guard)).toBe(35);
  expect(effectiveResistance(guard)).toBe(25);
  expect(effectiveDefense(fighter)).toBe(12);
  expect(effectiveResistance(fighter)).toBe(28);
  expect(attackUnit(result,"scout")).toBe(result);
});

test("a stronger Aegis never amplifies the next Fortify or Sanctuary", () => {
  const state = fieldLineup(base,4,["unit_guard","unit_acolyte"],10,{},["unit_guard","unit_acolyte"]);
  state.phase = "ally";
  for (const [user,skill] of [[state.units[0],"fortify"],[state.units[1],"sanctuary"]] as const) {
    user.aegis = 14;
    state.selectedUnitId = user.id;
    const after = get(useSkill(state,skill,user.id),user.id);
    expect(after.fortifyBonus ?? after.sanctuary).toBe(9);
    expect(effectiveDefense(after)).toBe(user.stats.defense + 14);
    expect(effectiveResistance(after)).toBe(user.stats.resistance + 14);
  }
});
