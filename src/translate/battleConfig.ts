import { z } from "zod";
import { loadRegistries, statsSchema } from "./registries";

const { roster, vocab, mechanics } = loadRegistries();
const mechanicIds = mechanics.mechanics.map(entry => entry.id);
const rosterIds = roster.units.map(unit => unit.id);
const id = z.string().regex(/\S/, "Expected a nonblank unit ID");

function known(values: string[], field: string) {
  return z.string().refine(value => values.includes(value), {
    error: issue => `Unknown ${field} "${issue.input}"`,
  });
}

const unitSchema = z.strictObject({
  id,
  roster_ref: known(rosterIds, "roster_ref"),
  faction: known(vocab.factions, "faction"),
  disposition: known(vocab.dispositions, "disposition"),
  behavior: known(vocab.behaviors, "behavior").optional(),
  stat_mods: z.partialRecord(statsSchema.keyof(), z.number().positive()).optional(),
});

const objective = z.strictObject({ type: known(vocab.objective_types, "condition type for objective"), target_id: id });
const trigger = z.strictObject({
  condition: known(vocab.trigger_conditions, "condition type for exit trigger"),
  target_id: id,
  threshold: z.number({ error: "A numeric threshold is required" }).min(0).max(1),
  action: known(vocab.actions, "action"),
});

const battleConfigSchema = z.strictObject({
  schema_version: z.literal("1.0"),
  narrative_context: z.string(),
  environment: z.strictObject({
    tags: z.array(z.string()),
    weather: z.string().optional(),
  }),
  mechanics: z.array(z.string()).default([]),
  units: z.array(unitSchema),
  objectives: z.strictObject({
    win: z.array(objective).min(1, "At least one win condition is required"),
    lose: z.array(objective),
  }),
  exit_triggers: z.array(trigger).default([]),
}).superRefine((config, ctx) => {
  for (const faction of ["ally", "enemy"]) {
    if (!config.units.some(unit => unit.faction === faction)) {
      ctx.addIssue({ code: "custom", message: `At least one ${faction} unit is required.` });
    }
  }

  const ids = new Set<string>();
  for (const unit of config.units) {
    if (ids.has(unit.id)) {
      ctx.addIssue({ code: "custom", message: `Duplicate unit ID "${unit.id}"` });
    }
    ids.add(unit.id);
  }

  function checkTargets(entries: { target_id: string }[], field: string) {
    entries.forEach(({ target_id }, index) => {
      if (!ids.has(target_id)) {
        ctx.addIssue({
          code: "custom",
          message: `${field}[${index}].target_id refers to unknown unit "${target_id}"`,
        });
      }
    });
  }

  checkTargets(config.objectives.win, "objectives.win");
  checkTargets(config.objectives.lose, "objectives.lose");
  checkTargets(config.exit_triggers, "exit_triggers");
});

export type BattleConfig = z.infer<typeof battleConfigSchema>;
type ValidationResult =
  | { ok: true; config: BattleConfig; warnings: string[] }
  | { ok: false; errors: string[] };

export function validateBattleConfig(input: unknown): ValidationResult {
  const result = battleConfigSchema.safeParse(input);
  if (!result.success) {
    const errors = result.error.issues.map(issue => {
      const [section, index, key, stat] = issue.path;
      if (section === "units" && typeof index === "number" && key === "stat_mods" && stat) {
        const source = z.object({ units: z.array(z.unknown()) }).safeParse(input);
        const unit = z.object({ id: z.string() }).safeParse(source.data?.units[index]);
        const name = unit.data?.id ?? `units.${index}`;
        return `Unit ${name}: stat_mods.${String(stat)} must be a known stat with a number greater than 0.`;
      }
      const field = issue.path.join(".") || "Battle config";
      return `${field}: ${issue.message}`;
    });
    return { ok: false, errors };
  }

  const warnings: string[] = [];
  function keepKnown(entries: string[], allowed: string[], field: string) {
    return entries.filter(entry => {
      if (allowed.includes(entry)) return true;
      warnings.push(`Removed unknown ${field} "${entry}"`);
      return false;
    });
  }

  const config = result.data;
  config.mechanics = keepKnown(config.mechanics, mechanicIds, "mechanic");
  config.environment.tags = keepKnown(config.environment.tags, vocab.environment_tags, "environment tag");
  return { ok: true, config, warnings };
}
