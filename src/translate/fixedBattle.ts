import { z } from "zod";
import { openingSide, type BattleState } from "../engine/core/battleState";
import { placeBeasts } from "../engine/core/beasts";
import { withBeasts } from "./beastChoice";
import { candidates, enemyTraining, trainUnit } from "./standaloneParty";
import { promotionFor, promotionWeapon, selectedPromotion } from "./promotions";
import { loadRegistries } from "./registries";

const roster = loadRegistries().roster;
const identity = {
  id: z.string().regex(/\S/, "Expected a nonblank unit ID"),
  roster_ref: z.string().refine(id => candidates.includes(id), "Expected a class unit from the party roster"),
};
const level = z.int().min(1).max(40);
const opponent = z.strictObject({
  ...identity, faction: z.literal("enemy"), level,
  promotion: z.string().optional(), weapon: z.string().optional(), beast: z.string().optional(),
  steps: z.strictObject({ "13": z.string().optional(), "22": z.string().optional() }).optional(),
  name: z.string().trim().min(1).optional(),
});
type Opponent = z.infer<typeof opponent>;

// A fixed slot gets its own set of lineup preferences, even if another slot
// trains the same starting class. Pure paths also accept their explicit name.
function training(u: Opponent) {
  const id = u.roster_ref;
  const pure = promotionFor(id)!;
  const key = u.promotion === id + ":" + promotionFor(pure.base)!.name.toLowerCase()
    ? id : u.promotion ?? id;
  const setup = enemyTraining(u.level, [id], {
    promotions: [key], weapons: { [id]: u.weapon }, steps: { [key]: u.steps }, beasts: { [id]: u.beast },
  });
  return { ...setup, key };
}

export const fixedUnit = z.discriminatedUnion("faction", [
  z.strictObject({ ...identity, faction: z.literal("ally") }), opponent,
]).superRefine((u, ctx) => {
  if (u.faction === "ally" || !candidates.includes(u.roster_ref) || !level.safeParse(u.level).success) return;
  function issue(field: string, message: string) {
    ctx.addIssue({ code: "custom", path: [field], message });
  }
  const id = u.roster_ref;
  const setup = training(u);
  const rule = selectedPromotion(id, setup.promotions);
  if (u.promotion !== undefined && !selectedPromotion(id, [setup.key])) {
    issue("promotion", `Unknown promotion for ${id}: ${u.promotion}`);
  } else if (u.promotion !== undefined && !setup.promotions.includes(setup.key)) {
    issue("promotion", `Level ${u.level} does not qualify for ${u.promotion}`);
  }
  const base = roster.units.find(entry => entry.id === id)!;
  if (u.weapon !== undefined && promotionWeapon(base.weapons!, rule, u.weapon).id !== u.weapon) {
    issue("weapon", `${id} cannot equip ${u.weapon} on this path`);
  }
  if (u.beast !== undefined && setup.beasts[id] !== u.beast) issue("beast", "Invalid beast for this promotion");
  for (const key of ["13", "22"] as const) {
    if (u.steps?.[key] !== setup.steps[setup.key]?.[key]) issue("steps", `Invalid choice at level ${key}`);
  }
});

export function fixedBattle(state: BattleState, slots: z.infer<typeof fixedUnit>[], level: number) {
  const byId = new Map(slots.filter(slot => slot.faction === "enemy")
    .map(slot => [slot.id, { slot, setup: training(slot) }]));
  const units = state.units.map(unit => {
    const enemy = byId.get(unit.id);
    if (!enemy) return trainUnit(unit, level, {}, [], {});
    const { slot, setup } = enemy;
    const trained = trainUnit(unit, slot.level, setup.focus, setup.promotions, setup.weapons, setup.steps);
    return slot.name ? { ...trained, name: unit.name } : trained;
  });
  const firstMover = openingSide(units);
  const team = units.flatMap(unit => {
    const enemy = byId.get(unit.id);
    return enemy ? withBeasts([unit], {}, enemy.setup.beasts) : [unit];
  });
  return placeBeasts({ ...state, fixedLevel: level, units: team, firstMover, phase: firstMover });
}
