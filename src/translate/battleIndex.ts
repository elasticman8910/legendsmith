import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bagSchema } from "./itemRegistry";
import { z } from "zod";
import index from "../../data/battles/index.json";
import { partySize, battleLevel } from "./fixedBattle";
import { validateBattleConfig } from "./battleConfig";

const line = z.string().trim().min(1).regex(/^[^\r\n]+$/);
const base = z.strictObject({
  id: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  file: z.string().regex(/^[a-z0-9_]+\.json$/).refine(file => file !== "index.json"),
  title: line,
  retired: z.literal(true).optional(),
  description: line,
  party: z.strictObject({ max: z.int().min(1).max(12) }).optional(),
  enemy_ai: z.enum(["priority", "scored"]).optional(),
  second_hit: z.boolean().optional(),
  defeat_rule: z.enum(["fainted", "downed", "death"]).optional(),
});

const supplied = base.extend({
  item_slots: z.literal(2),
  stash: bagSchema.refine(items => items.length > 0),
  party: base.shape.party.unwrap(),
});

const entry = z.union([
  base.extend({ bag: bagSchema.optional() }),
  supplied.extend({ schema_version: z.enum(["1.1", "1.2"]) }),
  supplied.extend({
    schema_version: z.literal("1.4"),
    level: battleLevel,
    party: z.strictObject({ max: partySize }),
    tuned: z.strictObject({ min: partySize, max: partySize }).refine(range => range.min <= range.max),
    story_file: base.shape.file.optional(),
    story_bag: bagSchema.optional(),
    enemy_ai: z.literal("scored"),
    second_hit: z.literal(true),
    defeat_rule: z.enum(["downed", "fainted"]),
  }),
]);

export const battleIndexSchema = z.array(entry).min(1)
  .refine(entries => new Set(entries.map(item => item.id)).size === entries.length,
    "Battle IDs must be unique")
  .refine(entries => new Set(entries.map(item => item.file)).size === entries.length,
    "Each battle file must appear only once");

export function loadBattleIndex() {
  return battleIndexSchema.parse(index);
}

export function playableBattles() {
  return loadBattleIndex().filter(battle => !battle.retired);
}

export function loadBattle(id: string, mode?: "standalone" | "story") {
  const entry = loadBattleIndex().find(item => item.id === id);
  if (!entry) return null;
  // Temporary story bridge. Story validation also calls loadBattle without a mode.
  const battle = mode !== "standalone" && "story_file" in entry && entry.story_file
    ? { id, title: entry.title, file: entry.story_file, defeat_rule: entry.defeat_rule,
        party: undefined, bag: entry.story_bag, second_hit: undefined, enemy_ai: undefined }
    : entry;

  // Only filenames from the validated index can reach the filesystem.
  const path = join(process.cwd(), "data", "battles", battle.file);
  const input: unknown = JSON.parse(readFileSync(path, "utf8"));
  const result = validateBattleConfig(input);
  const level = "level" in battle ? battle.level : undefined;
  if (result.ok && (result.config.schema_version === "1.4") !== (level !== undefined)) {
    throw Error("A 1.4 battle needs a matching scaled index entry.");
  }
  return { retired: entry.retired, level, party: battle.party, bag: "bag" in battle ? battle.bag : undefined,
    stash: "stash" in battle ? battle.stash : undefined, title: battle.title, second_hit: battle.second_hit,
    enemy_ai: battle.enemy_ai,
    defeat_rule: battle.defeat_rule, result };
}
