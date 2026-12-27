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
    choices[id] = stored?.[id] === "horse" ? "horse" : beasts.find(b => b.id === stored?.[id])?.id ?? "wolf";
  }
  return choices;
}

export function withBeasts(team: BattleUnit[], choices: BeastChoices) {
  const companions: BattleUnit[] = [];
  const party = team.map(owner => {
    if (!owner.skills.some(s => s.effect.type === "companion")) return owner;
    const starting = owner.skills.filter(s => s.effect.type !== "companion");
    if (choices[owner.rosterRef] === "horse") return { ...owner, canRide: true as const, skills: starting };
    const entry = beasts.find(b => b.id === choices[owner.rosterRef]) ?? beasts.find(b => b.id === "wolf")!;
    const level = owner.level!;
    const { stats, exactSpeed } = statsAtLevel(entry, level);
    const skills = [entry.passive, entry.ability].map(id => skillsById.get(id)!);
    companions.push({
      id: owner.id + "_beast", name: entry.name, faction: owner.faction, role: "melee", rosterRef: entry.id,
      companion: { kind: entry.id, ownerId: owner.id }, ...(entry.flies && { flies: entry.flies }), level, stats, exactSpeed, hp: stats.hp, maxHp: stats.hp,
      column: owner.column, row: owner.row, facing: owner.facing, attackType: "physical", skills,
      downCount: 3, downed: false, defeated: false, fled: false, saved: false,
      cooldowns: {}, hasActed: false, hasMoved: false, hasAttacked: false, movedFrom: null,
    });
    return { ...owner, borrowed: { name: entry.name, skills },
      skills: [...starting, ...skills] };
  });
  return companions.length ? [...party, ...companions] : party;
}
