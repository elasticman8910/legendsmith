import { z } from "zod";
import { growingStats, type Stat } from "../engine/core/focus";
import { skillsById, isPassive, startingSpell, type Skill } from "./skillRegistry";

function secondSpell(element: string) {
  return z.string().refine(id => {
    const skill = skillsById.get(id);
    return skill?.summoner_cost && skill.element === element && !startingSpell(skill);
  }, "Unknown second creature skill");
}

const creatureSkills = z.strictObject({
  creature_skills: z.tuple([secondSpell("fire"), secondSpell("ice"), secondSpell("lightning"), secondSpell("earth")]),
});
const grant = z.union([
  creatureSkills,
  z.strictObject({ stat: z.enum(growingStats) }),
  z.strictObject({ skill: z.string().refine(id => skillsById.has(id), "Unknown tree skill") }),
]);
const step = z.union([grant, z.strictObject({ choose: z.array(grant).min(2) })]);
export type Grant = z.infer<typeof grant>;

export function options(row: z.infer<typeof step>) {
  return "choose" in row ? row.choose : [row];
}

export function grantId(grant: Grant) {
  if ("creature_skills" in grant) return "creature_skills";
  return "stat" in grant ? grant.stat : grant.skill;
}

const stats = step.refine(s => options(s).every(g => "stat" in g));
const ability = (passive: boolean) => step.refine(s => options(s).every(g => {
  if ("creature_skills" in g) return !passive && !("choose" in s);
  const skill = "skill" in g && skillsById.get(g.skill);
  return skill && isPassive(skill.effect.type) === passive;
}));

export const treeSchema = z.strictObject({
  "13": stats, "16": ability(true).optional(), "19": ability(false).optional(), "22": stats,
});
export const stepLevels = ["13", "16", "19", "22"] as const;
type Level = typeof stepLevels[number];
type Tree = z.infer<typeof treeSchema>;
export type StepChoices = Partial<Record<Level, string>>;
export type PartySteps = Record<string, StepChoices>;
type Rule = { key: string; tree: Tree; mainStat: Stat };

export function treeSteps(rule: Rule, level: number, choices: StepChoices = {}, statsOnly = false) {
  return stepLevels.map(key => {
    const step = statsOnly && (key === "16" || key === "19") ? undefined : rule.tree[key];
    const grants = step ? options(step) : [];
    const selected = grants.find(g => grantId(g) === choices[key])
      ?? grants.find(g => "stat" in g && g.stat === rule.mainStat) ?? grants[0];
    return { key, grants, reached: level >= Number(key), selected };
  });
}

export function earned(rule: Rule | undefined, level: number, choices?: StepChoices, statsOnly = false) {
  const stats: Stat[] = [], skills: Skill[] = [];
  const creatureSkills: Skill[] = [];
  for (const step of rule ? treeSteps(rule, level, choices, statsOnly) : []) {
    if (!step.reached || !step.selected) continue;
    if ("stat" in step.selected) stats.push(step.selected.stat);
    else if ("creature_skills" in step.selected) creatureSkills.push(...step.selected.creature_skills.map(id => skillsById.get(id)!));
    else skills.push(skillsById.get(step.selected.skill)!);
  }
  return { stats, skills, ...(creatureSkills.length && { creatureSkills }) };
}
