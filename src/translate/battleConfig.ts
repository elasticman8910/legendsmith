import { fixedUnit } from "./fixedBattle";
import { GRID, placeUnits } from "../engine/core/placeUnits";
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

const objective = z.looseObject({
  type: known(vocab.objective_types, "condition type for objective"),
}).pipe(z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("defeat_target"), target_id: id }),
  z.strictObject({ type: z.literal("unit_dies"), target_id: id }),
  z.strictObject({ type: z.literal("defeat_all") }),
  z.strictObject({ type: z.literal("survive_turns"), turns: z.int().positive() }),
]));

const loseObjective = objective.refine(goal => goal.type !== "survive_turns", {
  error: "survive_turns is only allowed as a win objective",
});

const trigger = z.strictObject({
  condition: known(vocab.trigger_conditions, "condition type for exit trigger"),
  target_id: id,
  threshold: z.number({ error: "A numeric threshold is required" }).min(0).max(1),
  action: known(vocab.actions, "action"),
});

function bounds(size: number) {
  const coordinate = z.int().min(0).lt(size);
  return z.tuple([coordinate, coordinate]).refine(([a,b]) => a <= b, "Zone bounds must be in ascending order");
}

const deployment = z.strictObject({
  columns: bounds(GRID.columns).optional(),
  rows: bounds(GRID.rows).optional(),
  ambush: z.boolean().optional(),
}).refine(d => !!d.columns === !!d.rows, "Supply both columns and rows for the deployment zone");

const legacy = z.strictObject({
  schema_version: z.enum(["1.1", "1.2"]),
  deployment: deployment.optional(),
  narrative_context: z.string(),
  environment: z.strictObject({
    tags: z.array(z.string()),
    weather: z.string().optional(),
  }),
  mechanics: z.array(z.string()).default([]),
  units: z.array(unitSchema),
  objectives: z.strictObject({
    win: z.array(objective).min(1, "At least one win condition is required"),
    lose: z.array(loseObjective),
  }),
  exit_triggers: z.array(trigger).default([]),
});

const battleConfigSchema = z.discriminatedUnion("schema_version", [
  legacy,
  legacy.extend({ schema_version: z.literal("1.4"), units: z.array(fixedUnit) }),
]).superRefine((config, ctx) => {
  for (const faction of ["ally", "enemy"]) {
    if (!config.units.some(unit => unit.faction === faction)) {
      ctx.addIssue({ code: "custom", message: `At least one ${faction} unit is required.` });
    }
  }

  if (config.schema_version === "1.4") {
    const party = config.units.filter(u => u.faction === "ally" && !u.guest);
    if (!party.length || new Set(party.map(u => u.roster_ref)).size !== party.length) {
      ctx.addIssue({ code: "custom", message: "Expected distinct party slots and at least one non-guest ally." });
    }
    if (!config.units.some(u => u.faction === "enemy" && u.joins_at === 1)) {
      ctx.addIssue({ code: "custom", message: "At least one enemy must join at size 1." });
    }
    for (const goal of config.objectives.win) {
      if (!("target_id" in goal)) continue;
      const target = config.units.find(u => u.id === goal.target_id);
      if (target?.faction === "enemy" && target.joins_at !== 1) {
        ctx.addIssue({ code: "custom", message: `Win target ${target.id} must have joins_at 1.` });
      }
    }
  }

  const zone = config.deployment;
  if (zone && config.schema_version === "1.1") {
    ctx.addIssue({ code: "custom", message: "deployment requires schema_version 1.2" });
  }
  const allies = config.units.filter(u => u.faction === "ally");
  if (!zone?.columns && allies.length > GRID.columns * 2) {
    ctx.addIssue({ code: "custom", message: "The widened deployment zone holds at most two rows of allies." });
  }
  if (zone?.columns && zone.rows) {
    const [left, right] = zone.columns;
    const [top, bottom] = zone.rows;
    if ((right - left + 1) * (bottom - top + 1) < allies.length) {
      ctx.addIssue({ code: "custom", message: "The deployment zone is too small for the allies." });
    }
    const placement = placeUnits(config, GRID.columns, GRID.rows);
    if (placement.ok && config.units.some(u => {
      const { column, row } = placement.positions[u.id];
      return u.faction === "enemy" && column >= left && column <= right && row >= top && row <= bottom;
    })) ctx.addIssue({ code: "custom", message: "The deployment zone overlaps an enemy starting tile." });
  }

  const ids = new Set<string>();
  for (const unit of config.units) {
    if (ids.has(unit.id)) {
      ctx.addIssue({ code: "custom", message: `Duplicate unit ID "${unit.id}"` });
    }
    ids.add(unit.id);
  }

  function checkTargets(entries: (z.infer<typeof objective> | z.infer<typeof trigger>)[], field: string) {
    entries.forEach((entry, index) => {
      if (!("target_id" in entry)) return;
      const { target_id } = entry;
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

export function validateBattleConfig(input: unknown, { encounter = false } = {}): ValidationResult {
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
  if (!encounter && config.schema_version === "1.4" &&
      config.units.some(u => u.faction === "enemy" && !rosterIds.includes(u.roster_ref))) {
    return { ok: false, errors: ["Wild beasts are only available in story encounters."] };
  }
  config.mechanics = keepKnown(config.mechanics, mechanicIds, "mechanic");
  config.environment.tags = keepKnown(config.environment.tags, vocab.environment_tags, "environment tag");
  return { ok: true, config, warnings };
}
