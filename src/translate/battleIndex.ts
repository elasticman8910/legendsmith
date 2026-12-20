import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bagSchema } from "./itemRegistry";
import { z } from "zod";
import index from "../../data/battles/index.json";
import { validateBattleConfig } from "./battleConfig";

const line = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const entry = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  file: z.string().regex(/^[a-z0-9_]+\.json$/).refine(file => file !== "index.json"),
  title: line,
  bag: bagSchema.optional(),
  description: line,
  party: z.strictObject({ max: z.int().min(1).max(12) }).optional(),
  second_hit: z.boolean().optional(),
  defeat_rule: z.enum(["fainted", "downed", "death"]).optional(),
});

export const battleIndexSchema = z.array(entry).min(1)
  .refine(entries => new Set(entries.map(item => item.id)).size === entries.length,
    "Battle IDs must be unique")
  .refine(entries => new Set(entries.map(item => item.file)).size === entries.length,
    "Each battle file must appear only once");

export function loadBattleIndex() {
  return battleIndexSchema.parse(index);
}

export function loadBattle(id: string) {
  const battle = loadBattleIndex().find(item => item.id === id);
  if (!battle) return null;

  // Only filenames from the validated index can reach the filesystem.
  const path = join(process.cwd(), "data", "battles", battle.file);
  const input: unknown = JSON.parse(readFileSync(path, "utf8"));
  return { party: battle.party, bag: battle.bag, title: battle.title, second_hit: battle.second_hit,
    defeat_rule: battle.defeat_rule, result: validateBattleConfig(input) };
}
