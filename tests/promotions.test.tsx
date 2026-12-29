import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import { UnitSheet } from "../components/Prepare";
import { UnitDetails } from "../components/UnitDetails";
import { endPhase, statsAtLevel, type BattleState } from "../src/engine/core/battleState";
import { effectiveDefense, hitResult, skillImpact } from "../src/engine/core/combat";
import { priorityAction } from "./priorityAction";
import { previewSkillById, useSkill } from "../src/engine/core/skills";
import { classLabel } from "../src/engine/scene/token";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import { prepareBattle } from "../src/translate/prepareBattle";
import { eligiblePromotions, promotionSchema } from "../src/translate/promotions";
import { loadRegistries } from "../src/translate/registries";
import { presentations, skillsById } from "../src/translate/skillRegistry";
import { fieldLineup, focusForParty, preferencesFor } from "../src/translate/standaloneParty";
import data from "../data/promotions.json";

const id = "the-proving-ground";
const base = prepareBattle(id)!.initialState!;
const team = ["unit_fighter", "unit_monk", "unit_fighter_speed", "unit_monk_defense"];
const focus = focusForParty();
const picks = { promotions: team };
const unit = (state: BattleState, id: string) => state.units.find(u => u.id === id)!;
const lab = (level = 10) => fieldLineup(base, 4, team, level, focus, team);

test("promotion data rejects unknown grants, invalid needs and duplicate class assignments", () => {
  for (const change of [{ skills: ["missing"] }, { base: "bad" }, { variant: "unit_fighter" },
    { needs: { level: 0, stat: "move", value: 5 } }]) {
    const promotions = [{ ...data.promotions[0], ...change }];
    expect(promotionSchema.safeParse({ ...data, promotions }).success).toBe(false);
  }
});

test("level and shown stat both gate promotion, including variants and automatic enemy promotion", () => {
  expect(eligiblePromotions(picks, 5, focus, base)).toEqual([]);
  expect(eligiblePromotions(picks, 10, focus, base)).toEqual(team.slice(0, 2));
  expect(eligiblePromotions(picks, 10, { ...focus, unit_fighter: ["speed"] }, base)).toEqual(["unit_monk"]);
  const plain = fieldLineup(base, 4, team, 20);
  const promoted = lab(20);
  expect(promoted.units.map(u => u.stats)).toEqual(plain.units.map((u,i) => {
    if (i < 2) return { ...u.stats, attack: u.stats.attack + 4 };
    if (i < 4) return { ...u.stats, hp: u.stats.hp + 18 };
    return u.stats;
  }));
  expect(promoted.units.map(u => u.name)).toEqual(["Slayer", "Speed Slayer", "Juggernaut", "Defense Juggernaut",
    "Enemy Slayer", "Enemy Guardian", "Enemy Assassin", "Enemy Archmage", "Enemy Juggernaut"]);
  expect(promoted.units.slice(0,4).map(u => classLabel(u.rosterRef, u.name, u.promotedLetters)))
    .toEqual(["SL", "SLs", "JU", "JUd"]);
  expect([promoted.units[0], promoted.units[2]].map(u => u.skills.map(s => s.id)))
    .toEqual([["sunder", "executioner", "whirlwind"], ["recovery", "body_slam", "composure", "bull_rush"]]);
  expect(lab(5).units.every(u => !u.promotedLetters)).toBe(true);
});

afterEach(() => vi.unstubAllGlobals());

test("the same lineup entry supports promotion, Undo, legacy choices and dropped promotions", () => {
  const values = new Map<string,string>();
  vi.stubGlobal("local" + "Storage", {
    getItem: (k: string) => values.get(k), setItem: (k: string, v: string) => values.set(k, v),
  });
  const restore = () => eligiblePromotions(loadStandaloneLineup(id), 10, focus, base);
  saveStandaloneLineup(id, team, 10, focus);
  expect(restore()).toEqual([]);
  saveStandaloneLineup(id, team, 10, focus, team);
  expect(restore()).toEqual(team.slice(0,2));
  saveStandaloneLineup(id, team, 10, focus, ["unit_monk"]);
  expect(restore()).toEqual(["unit_monk"]);
  expect(values.size).toBe(1);
});

test("saved Guard promotions load by roster ID with the current names, tokens and skill", () => {
  const lineup = ["unit_guard", "unit_guard_hp"];
  const entry = JSON.stringify({ lineup, level: 20, promotions: lineup,
    focus: { unit_guard: ["defense"], unit_guard_hp: ["hp"] } });
  vi.stubGlobal("local" + "Storage", {
    getItem: (key: string) => key === "legendsmith:lineup:" + id ? entry : null,
  });
  const saved = loadStandaloneLineup(id);
  const { chosen, level } = preferencesFor(base, 4, saved);
  const presets = focusForParty(saved);
  const active = eligiblePromotions(saved, level, presets, base);
  const state = fieldLineup(base, 4, chosen, level, presets, active);
  const allies = state.units.filter(u => u.faction === "ally");
  expect(allies.map(u => [u.name, classLabel(u.rosterRef, u.name, u.promotedLetters)])).toEqual([
    ["Guardian", "GD"], ["HP Guardian", "GDh"],
  ]);
  for (const ally of allies) {
    expect(ally.skills).toContainEqual(expect.objectContaining({ id: "fortify", name: "Fortify" }));
  }
});

test("the sheet shows current needs, Undo and the new skill only for a promoted unit", () => {
  function sheet(active: boolean, level: number, id = "unit_fighter") {
    return renderToStaticMarkup(<UnitSheet member={{ name: "Fighter", unit: id, id, detail: "" }}
      level={level} choice={{ active, toggle: vi.fn() }} editor={focus[id] && { focus: focus[id], change: vi.fn() }} back={vi.fn()} />);
  }
  expect(sheet(false, 5)).not.toContain("Promote to Slayer");
  expect(sheet(false, 10)).toContain("Attack 36");
  expect(sheet(false, 10)).toMatch(/<button(?![^>]*disabled)[^>]*>Promote to Slayer<\/button>/);
  expect(sheet(true, 10)).toContain("Promoted from Fighter");
  expect(sheet(true, 10)).toContain("Undo");
  expect(sheet(true, 10)).toContain('Sunder<i class="promotion-tag">New');
  expect(sheet(false, 10, "unit_mage")).not.toContain("Promotion");
  for (const grant of ["Hold the Line", "Fortify"]) {
    expect(sheet(false, 10, "unit_guard")).toContain(`Gains <b>${grant}</b>`);
    expect(sheet(true, 10, "unit_guard")).toContain(`${grant}<i class="promotion-tag">New`);
  }
});

function adjacent(id = "fighter") {
  const s = lab();
  const user = unit(s,id);
  const target = unit(s,"enemy_guard");
  Object.assign(user, { row: 5, column: 4, facing: "left", exactSpeed: 30 });
  Object.assign(target, { row: 4, column: 4 });
  s.selectedUnitId = id;
  s.phase = "ally";
  return { s, user, target };
}

test("Sunder strikes before the cut, including through a shield, and expires even if the Slayer falls", () => {
  const { s, target, user } = adjacent();
  target.shield = { fraction: .5, priorFacing: "down" };
  target.facing = "down";
  expect(target.stats.defense).toBe(17);
  const result = useSkill(s, "sunder", target.id);
  expect(result.log).toEqual([expect.objectContaining({ skill: "Sunder", damage: 10 })]);
  expect(result.log[0]).not.toHaveProperty("secondDamage");
  expect(unit(result,user.id)).toMatchObject({ facing: "up", cooldowns: { sunder: 1 } });
  expect(effectiveDefense(target)).toBe(17);
  const next = endPhase(result);
  const cut = unit(next,target.id);
  expect(effectiveDefense(cut)).toBe(9);
  expect(renderToStaticMarkup(<UnitDetails unit={cut} inspecting />)).toContain("Sundered");
  Object.assign(unit(next,user.id), { downed: true, hp: 0 });
  expect(effectiveDefense(unit(endPhase(next),target.id))).toBe(17);
});

test("Defense bonus precedes the cut, which refreshes without stacking and applies to all physical hits", () => {
  const { s, target, user } = adjacent();
  const guard = loadRegistries().roster.units.find(u => u.id === target.rosterRef)!;
  target.stats = statsAtLevel(guard, 10, { defense: 2 }).stats;
  const once = useSkill(s, "sunder", target.id);
  const ally = unit(once,"unit_monk");
  Object.assign(ally, { row: 4, column: 3, exactSpeed: 30 });
  const cut = unit(once,target.id);
  expect(effectiveDefense(cut)).toBe(17);
  expect(hitResult(ally,cut,true)).toMatchObject({ damage: 9, secondDamage: 9 });
  expect(previewSkillById(once,ally.id,"body_slam",target.id)?.damage).toBe(17);
  expect(skillImpact(user,cut,{ type: "damage", fraction: .75 }).damage).toBe(14);
  expect(skillImpact(user,cut,{ type: "damage", fraction: .5 }).damage).toBe(10);
  const magic = { ...user, attackType: "magic" as const };
  expect(hitResult(magic,cut).damage).toBe(hitResult(magic,target).damage);
  const second = unit(once,"unit_fighter_speed");
  Object.assign(second,{ row: 4, column: 5, skills: user.skills });
  const again = previewSkillById(once,second.id,"sunder",target.id)!;
  expect(again.damage).toBe(13);
  expect(effectiveDefense(unit(again.result,target.id))).toBe(17);
});

test.each([[171, 17], [133, 10], [100, 5], [1, 1]])("Body Slam at %i current HP uses its own floor", (hp, damage) => {
  const { s, target, user } = adjacent("unit_monk");
  expect(user.maxHp).toBe(171);
  user.hp = hp;
  const preview = previewSkillById(s,user.id,"body_slam",target.id)!;
  expect(preview.damage).toBe(damage);
  expect(unit(preview.result,target.id).hp).toBe(target.hp - damage);
  expect(unit(preview.result,user.id)).toMatchObject({ facing: "up", cooldowns: { body_slam: 1 } });
  expect(preview.result.log[0]).not.toHaveProperty("secondDamage");
  target.shield = { fraction: .5, priorFacing: "down" };
  target.facing = "down";
  expect(previewSkillById(s,user.id,"body_slam",target.id)?.damage).toBe(Math.ceil(damage / 2));
});

test.each([["body_slam","strong"],["sunder","light"]])("%s targets adjacent opponents and uses a steel burst", (skill, style) => {
  const { s, user, target } = adjacent(skill === "sunder" ? "fighter" : "unit_monk");
  expect(user.skills).toContainEqual(skillsById.get(skill));
  const ally = s.units.find(u => u !== user && u.faction === "ally")!;
  Object.assign(ally,{ row: 6, column: 4 });
  target.row = 3;
  for (const id of [ally.id,target.id,user.id]) expect(previewSkillById(s,user.id,skill,id)).toBeNull();
  expect(presentations.get(skill)).toEqual({ pose: "strike", effects: [
    { type: "burst", color: "steel" }, { type: "shake", style },
  ] });
});

function enemyStrike(id: string, hp: number, acted: boolean) {
  const s = lab();
  const user = Object.assign(unit(s,id), { row: 4, column: 4, hp });
  const target = Object.assign(unit(s,"fighter"), { row: 5, column: 4 });
  const friend = Object.assign(unit(s,"enemy_guard"), { row: 5, column: 7, hasActed: acted });
  s.units = [user,friend,target];
  s.phase = "enemy";
  const event = priorityAction(s).log.find(e => e.type === "attack");
  expect(event?.targetId).toBe(target.id);
  return event?.skill;
}

test("enemy Slayer checks follow-up movement and Juggernaut compares current HP damage", () => {
  expect(enemyStrike("enemy_fighter",96,false)).toBe("Sunder");
  expect(enemyStrike("enemy_fighter",96,true)).toBeUndefined();
  expect(enemyStrike("enemy_monk",171,true)).toBe("Body Slam");
  expect(enemyStrike("enemy_monk",130,true)).toBeUndefined();
});

test.each([false, true])("only promotions that lose the equipped bow warn about switching (enemy %s)", enemy => {
  const id = "unit_scout";
  const sheet = renderToStaticMarkup(<UnitSheet member={{ name: "Scout", unit: id, id, detail: "" }}
    level={10} choice={{ active: false, enemy, weapon: "bow", toggle: vi.fn() }} back={vi.fn()} />);
  const rows = sheet.split("<article>").map(row => row.split("</article>")[0]);
  expect(rows.find(row => row.startsWith("<b>Assassin</b>"))).toContain("Switches from bow to daggers");
  const ranger = rows.find(row => row.startsWith("<b>Ranger</b>"));
  expect(ranger).toBeDefined();
  expect(ranger).not.toContain("Switches from");
});
