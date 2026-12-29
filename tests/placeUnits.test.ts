import { expect, test } from "vitest";
import skirmish from "../data/battles/test_skirmish_legacy.json";
import { placeUnits } from "../src/engine/core/placeUnits";
import { validateBattleConfig } from "../src/translate/battleConfig";

function validated(input: unknown) {
  const result = validateBattleConfig(input);
  if (!result.ok) throw new Error(result.errors.join(", "));
  return result.config;
}

const config = validated(skirmish);

function withSideSize(faction: string, count: number) {
  const units = [...config.units];
  const side = units.filter(unit => unit.faction === faction);
  for (let i = side.length; i < count; i++) {
    units.push({ ...side[0], id: `${faction}_${i}` });
  }
  // Exercise the placement safeguard even when validation catches overflow first.
  if (count === 21 && faction === "ally") {
    expect(validateBattleConfig({ ...config, units }).ok).toBe(false);
    return { ...config, units };
  }
  return validated({ ...config, units });
}

test("centers both sides in config order and rounds left", () => {
  expect(placeUnits(config, 10, 10)).toEqual({
    ok: true,
    positions: {
      hero: { column: 4, row: 9 },
      archer: { column: 5, row: 9 },
      grunt_1: { column: 3, row: 0 },
      grunt_2: { column: 4, row: 0 },
      bandit_leader: { column: 5, row: 0 },
    },
  });
});

test("placement is deterministic", () => {
  expect(placeUnits(config, 10, 10)).toEqual(placeUnits(config, 10, 10));
});

test.each(["ally", "enemy"])("centers the eleventh %s on the next row", faction => {
  const result = placeUnits(withSideSize(faction, 11), 10, 10);
  if (!result.ok) throw new Error(result.error);
  expect(result.positions[`${faction}_10`]).toEqual({ column: 4, row: faction === "ally" ? 8 : 1 });
});

test("no tiles are shared at full capacity", () => {
  const allies = withSideSize("ally", 20).units.filter(unit => unit.faction === "ally");
  const enemies = withSideSize("enemy", 20).units.filter(unit => unit.faction === "enemy");
  const units = [...allies, ...enemies];
  const result = placeUnits(validated({ ...config, units }), 10, 10);
  if (!result.ok) throw new Error(result.error);
  const tiles = Object.values(result.positions).map(({ column, row }) => `${column},${row}`);
  expect(new Set(tiles).size).toBe(40);
});

test.each(["ally", "enemy"])("rejects 21 %s units without partial placement", faction => {
  expect(placeUnits(withSideSize(faction, 21), 10, 10)).toEqual({
    ok: false, error: expect.stringContaining(faction),
  });
});
