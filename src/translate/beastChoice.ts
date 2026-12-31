import { riding } from "../engine/core/riding";
import { z } from "zod";
import { loadRegistries } from "./registries";
import { skillsById } from "./skillRegistry";
import { statsAtLevel, type BattleUnit } from "../engine/core/battleState";
import type { BeastChoices } from "../engine/core/beasts";

export const beasts = loadRegistries().roster.beasts;
const savedChoices = z.object({ beasts: z.record(z.string(), z.unknown()) });
export function beastsFor(saved: unknown, promotions: string[]) {
  const stored = savedChoices.safeParse(saved).data?.beasts;
  const choices: BeastChoices = {};
  for (const choice of promotions) {
    const [id, hybrid] = choice.split(":");
    if (hybrid !== "beastmaster") continue;
    choices[id] = beasts.find(b => b.id === stored?.[id])?.id ?? "wolf";
  }
  return choices;
}

// Wild and bonded beasts learn from the same level table.
export function beastBuild(entry: typeof beasts[number], level: number, skillLevel = level) {
  const steps = entry.steps;
  const skills = steps.filter(step => step.level <= skillLevel).flatMap(step => step.skills.map(id => skillsById.get(id)!));
  const stoop = skills.find(s => s.effect.type === "stoop")?.effect;
  const dive = skills.findIndex(s => s.dive);
  if (dive >= 0 && skills.some(s => s.effect.type === "harry")) {
    skills[dive] = { ...skills[dive], silence: true, ...(stoop?.type === "stoop" && {
      range: stoop.reach, description: "Strike over anything in the way · " + stoop.reach + " squares",
    }) };
  }
  return { ...statsAtLevel(entry, level), level, skills, ...(entry.flies && { flies: entry.flies }) };
}

export function startingStealth(skills: BattleUnit["skills"]) {
  if (!skills.some(s => s.effect.type === "lurk")) return {};
  const effect = skillsById.get("stealth")!.effect;
  return effect.type === "stealth" ? { stealth: { hidden: true, bonus: effect.bonus } } : {};
}

export function withBeasts(team: BattleUnit[], choices: BeastChoices, enemy: BeastChoices = {}, skillLevel?: number) {
  const companions: BattleUnit[] = [];
  const party = team.map(owner => {
    const fights = owner.skills.some(s => s.effect.type === "companion");
    if (!fights && !owner.canRide) return owner;
    const kind = fights ? (owner.faction === "enemy" ? enemy : choices)[owner.rosterRef] : "horse";
    const entry = beasts.find(b => b.id === kind) ?? beasts.find(b => b.id === "wolf")!;
    const horse = entry.id === "horse";
    const level = owner.level!;
    const build = beastBuild(entry, level, skillLevel);
    const skills = fights ? build.skills : [];
    const stealth = startingStealth(skills);
    companions.push({
      id: owner.id + (horse ? "_horse" : "_beast"), name: entry.name,
      faction: owner.faction, role: "melee", rosterRef: entry.id,
      companion: { kind: entry.id, ownerId: owner.id, ...(!fights && { mountOnly: true }),
        ...(horse && { coveredBy: owner.id }) },
      ...build, ...stealth, hp: build.stats.hp, maxHp: build.stats.hp,
      column: owner.column, row: owner.row, facing: owner.facing, attackType: "physical", skills, cooldowns: {},
      downCount: 3, downed: false, defeated: false, fled: false, saved: false,
      hasActed: !fights, hasMoved: !fights, hasAttacked: !fights, movedFrom: null,
    });
    const rider = horse ? riding({ ...owner, canRide: true }, true) : owner;
    if (!fights) return rider;
    const starting = owner.skills.filter(s => s.effect.type !== "companion");
    return { ...rider, ...stealth, borrowed: { name: entry.name, skills }, skills: [...starting, ...skills] };
  });
  return [...party, ...companions];
}
