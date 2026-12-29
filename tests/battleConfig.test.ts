import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { validateBattleConfig } from "../src/translate/battleConfig";

function expectError(input: unknown, problem: string) {
  const result = validateBattleConfig(input);
  if (result.ok) throw new Error(`Expected rejection for ${problem}`);
  expect(result.errors.join(" ")).toContain(problem);
}

test("the skirmish passes unchanged without warnings", () => {
  expect(validateBattleConfig(skirmish)).toEqual({ ok: true, config: skirmish, warnings: [] });
});

test("rejects a wrong version and missing or empty win conditions", () => {
  expectError({ ...skirmish, schema_version: "2.0" }, "schema_version");
  for (const win of [undefined, []]) {
    expectError({ ...skirmish, objectives: { ...skirmish.objectives, win } }, "objectives.win");
  }
});

test.each(["roster_ref", "faction", "disposition", "behavior"])("rejects unknown %s", field => {
  const units = [{ ...skirmish.units[0], [field]: "unknown" }, ...skirmish.units.slice(1)];
  expectError({ ...skirmish, units }, `units.0.${field}`);
});

test.each(["id", "roster_ref", "faction", "disposition"])("requires unit %s", field => {
  const units = [{ ...skirmish.units[0], [field]: undefined }, ...skirmish.units.slice(1)];
  expectError({ ...skirmish, units }, `units.0.${field}`);
});

test("rejects duplicate unit IDs even with different roster references", () => {
  const input = structuredClone(skirmish);
  input.units[1].id = "hero";
  expectError(input, 'Duplicate unit ID "hero"');
});

test.each(["win", "lose"] as const)("checks %s targets and condition types", side => {
  const input = structuredClone(skirmish);
  const objective = input.objectives[side][0];
  objective.target_id = "unit_bandit_grunt";
  expectError(input, `objectives.${side}[0].target_id`);
  objective.target_id = "hero";
  objective.type = "unknown";
  expectError(input, "Unknown condition type");
});

test.each([
  ["action", "unknown", "Unknown action"],
  ["condition", "unknown", "Unknown condition type"],
  ["target_id", "missing", "exit_triggers[0].target_id"],
  ["threshold", -0.01, "threshold"],
  ["threshold", 1.01, "threshold"],
] as const)("rejects exit trigger %s set to %s", (field, value, problem) => {
  const exit_triggers = [{ ...skirmish.exit_triggers[0], [field]: value }];
  expectError({ ...skirmish, exit_triggers }, problem);
});

test.each([0, 1])("accepts threshold %s", threshold => {
  const input = structuredClone(skirmish);
  input.exit_triggers[0].threshold = threshold;
  expect(validateBattleConfig(input).ok).toBe(true);
});

test("accepts optional fields and defaults omitted lists", () => {
  const input = {
    ...skirmish,
    mechanics: undefined,
    exit_triggers: undefined,
    environment: { ...skirmish.environment, weather: "light drizzle" },
    units: structuredClone(skirmish.units),
  };
  Object.assign(input.units[1], { behavior: "protect_hero", stat_mods: { attack: 1.25 } });
  expect(validateBattleConfig(input)).toEqual({
    ok: true,
    config: { ...input, mechanics: [], exit_triggers: [] },
    warnings: [],
  });
});

test("removes unknown mechanics and tags with separate warnings without mutating input", () => {
  const input = {
    ...skirmish,
    mechanics: ["unknown_module"],
    environment: { tags: ["narrow", "unknown_tag"] },
  };
  const original = structuredClone(input);
  const result = validateBattleConfig(input);
  if (!result.ok) throw new Error(result.errors.join(", "));
  expect(result.config).toEqual(skirmish);
  expect(result.warnings).toHaveLength(2);
  expect(result.warnings).toContainEqual(expect.stringMatching(/mechanic.*unknown_module/));
  expect(result.warnings).toContainEqual(expect.stringMatching(/environment tag.*unknown_tag/));
  expect(input).toEqual(original);
});

test.each(["ally", "enemy"])("rejects a battle missing the %s side", missing => {
  const units = skirmish.units.map(unit => ({
    ...unit,
    faction: missing === "ally" ? "enemy" : "ally",
  }));
  expectError({ ...skirmish, units }, `At least one ${missing} unit is required`);
});

test.each([0, -0.5, "2", null])("rejects invalid stat modifier %s and names its unit", attack => {
  const units = skirmish.units.map(unit =>
    unit.id === "archer" ? { ...unit, stat_mods: { attack } } : unit
  );
  expectError({ ...skirmish, units }, "Unit archer: stat_mods.attack");
});
