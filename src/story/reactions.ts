import { z } from "zod";
import type { SavedStory } from "./schema";

const id = z.string().trim().min(1);
const branch = z.strictObject({
  if_dead: id.optional(), if_absent: id.optional(), if_chose: id.optional(), goto: id,
});

export const sceneRoute = z.union([id, z.array(branch).min(1, "Include a final fallback destination.")], {
  error: "Use a scene id or a list of destinations with a final fallback.",
}).refine(route => typeof route === "string" || route.every((entry, i) => {
  const conditions = [entry.if_dead, entry.if_absent, entry.if_chose].filter(Boolean);
  return conditions.length === (i === route.length - 1 ? 0 : 1);
}), "Give each destination one condition and leave the last destination unconditional.");

export function destinations(route: string | { goto: string }[]) {
  return typeof route === "string" ? [route] : route.map(entry => entry.goto);
}

type History = Pick<SavedStory, "choices" | "party" | "battles" | "quest_log">;

export function died(history: History, character: string | null) {
  return character !== null && (history.battles.some(b => b.dead.includes(character)) ||
    history.quest_log.some(q => q.dead.includes(character)));
}

export function matches(entry: z.infer<typeof branch>, history: History) {
  if (entry.if_dead) return died(history, entry.if_dead);
  if (entry.if_absent) return !history.party.some(m => m.character === entry.if_absent);
  if (entry.if_chose) return history.choices.some(c => c.choice_id === entry.if_chose);
  return true;
}

export function sceneDestination(route: z.infer<typeof sceneRoute>, history: History) {
  if (typeof route === "string") return route;
  return route.find(entry => matches(entry, history))!.goto;
}
