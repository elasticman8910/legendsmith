import { nameUnits } from "./unitNames";
import type { Encounter, Naming, fitCast } from "./encounter";
import { memberChoices } from "./storyField";
import { z } from "zod";
import { earned } from "./classTree";
import { createBattleState, openingSide, statsAtLevel } from "../engine/core/battleState";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { placeBeasts } from "../engine/core/beasts";
import { equipItems } from "../engine/core/carriedItems";
import { beasts, beastBuild, startingStealth, withBeasts } from "./beastChoice";
import { candidates, enemyTraining, trainUnit } from "./standaloneParty";
import { classWeapons, promotionFor, selectedPromotion } from "./promotions";
import { loadRegistries, wildKind } from "./registries";
import type { BattleConfig } from "./battleConfig";
import type { Bag } from "./itemRegistry";

const { roster } = loadRegistries();
const encounterRoster = { ...roster, units: [...roster.units, ...beasts.filter(b => b.id !== "horse")
  .map(({ id, name, stats }) => ({ id, name, stats, role: "melee", skills: [] }))] };
const id = z.string().regex(/\S/, "Expected a nonblank unit ID");
const classRef = z.string().refine(ref => candidates.includes(ref), "Expected a class unit from the party roster");
export const enemyShift = z.int().min(-2).max(2);
export const shiftedLevel = (level: number, shift: number) => Math.min(40, Math.max(1, level + shift));
export const partySize = z.int().min(1).max(8);
export const battleLevel = z.int().min(1).max(40);
const opponent = z.strictObject({
  id, roster_ref: classRef.or(wildKind), faction: z.literal("enemy"),
  level_offset: z.int().default(0), joins_at: partySize.default(1),
  promotion: z.string().optional(), weapon: z.string().optional(), beast: z.string().optional(),
  steps: z.strictObject({ "13": z.string().optional(), "22": z.string().optional() }).optional(),
  name: z.string().trim().min(1),
});
type Opponent = z.infer<typeof opponent>;

function path(u: Opponent) {
  const ref = u.roster_ref;
  const pure = promotionFor(ref)!;
  return u.promotion === ref + ":" + promotionFor(pure.base)!.name.toLowerCase()
    ? ref : u.promotion ?? ref;
}

function training(u: Opponent, level: number) {
  const ref = u.roster_ref, key = path(u);
  const setup = enemyTraining(level, [ref], {
    promotions: [key], weapons: { [ref]: u.weapon }, steps: { [key]: u.steps }, beasts: { [ref]: u.beast },
  });
  // A path determines training even before the unit qualifies for promotion.
  setup.focus[ref] = selectedPromotion(ref, [key])!.needs.stats.map(n => n.stat);
  return setup;
}

export const fixedUnit = z.discriminatedUnion("faction", [
  z.strictObject({ id, faction: z.literal("ally"), guest: z.literal(true).optional(),
    roster_ref: z.string().refine(ref => roster.units.some(unit => unit.id === ref), "Unknown guest") }),
  opponent,
]).superRefine((u, ctx) => {
  if (u.faction === "ally") {
    if (!u.guest && !candidates.includes(u.roster_ref)) issue("roster_ref", "Expected a class unit");
    return;
  }
  if (!candidates.includes(u.roster_ref)) return;
  function issue(field: string, message: string) {
    ctx.addIssue({ code: "custom", path: [field], message: u.id + ": " + message });
  }
  const ref = u.roster_ref, key = path(u);
  const rule = selectedPromotion(ref, [key]);
  if (!rule) return issue("promotion", `Unknown promotion for ${ref}: ${key}`);
  if (u.weapon !== undefined && (!classWeapons(ref).includes(u.weapon) || !classWeapons(ref, rule).includes(u.weapon))) {
    issue("weapon", `${ref} cannot equip ${u.weapon} both before and after promotion to ${rule.name}`);
  }
  const setup = training(u, 40);
  if (u.beast !== undefined && setup.beasts[ref] !== u.beast) issue("beast", "Invalid beast for this promotion");
  for (const step of ["13", "22"] as const) {
    if (u.steps?.[step] !== setup.steps[key]?.[step]) issue("steps", `Invalid choice at level ${step}`);
  }
});

export type ScaledBattle = {
  config: Extract<BattleConfig, { schema_version: "1.4" }>;
  stash: Bag;
  seed?: string;
  guests?: Encounter["guests"];
  characters?: Naming["characters"];
  cast?: (ReturnType<typeof fitCast>[number] & { id: string })[];
};

export function scaledBattle(source: ScaledBattle, level: number, size: number, shift = 0) {
  enemyShift.parse(shift);
  const { config, stash } = source;
  battleLevel.parse(level);
  partySize.parse(size);
  let slots = 0;
  const units = config.units.filter(u => {
    if (u.faction === "enemy") return u.joins_at <= size;
    if (u.guest) return true;
    slots++;
    return slots <= size;
  });
  const ids = new Set(units.map(u => u.id));
  const present = (row: { type: string } | { target_id: string }) => !("target_id" in row) || ids.has(row.target_id);
  const objectives = { win: config.objectives.win.filter(present), lose: config.objectives.lose.filter(present) };
  const active = { ...config, units, objectives, exit_triggers: config.exit_triggers.filter(present) };
  const placement = placeUnits(active, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const state = createBattleState(active, placement.positions, source.cast ? encounterRoster : roster, {
    enemy_ai: "scored", second_hit: true, defeat_rule: "downed",
  }, [], level);
  const team = equipItems(state.units, stash).flatMap((unit, i) => {
    const slot = units[i];
    if (slot.faction === "ally") {
      const guest = source.guests?.find(g => g.character === slot.id);
      if (!guest) return [unit];
      const m = memberChoices({ id: slot.id, unit: guest.class, weapon: guest.weapon }, level);
      const trained = trainUnit(unit, level, { [m.ref]: m.focus }, m.promotions, { [m.ref]: m.weapon });
      return [{ ...trained, name: source.characters?.find(c => c.id === slot.id)?.name ?? trained.name }];
    }
    const rank = shiftedLevel(level, slot.level_offset);
    const adjusted = shiftedLevel(level + slot.level_offset, shift);
    const entry = source.cast?.find(row => row.id === slot.id)?.entry;
    if (entry?.beast) {
      const kind = entry.beast, leader = !!entry.leader;
      const build = beastBuild(beasts.find(b => b.id === kind)!, adjusted, rank);
      const hp = leader ? Math.round(build.stats.hp * 1.5) : build.stats.hp;
      return [{ ...unit, ...build, ...startingStealth(build.skills), wild: { kind, leader },
        stats: { ...build.stats, hp }, maxHp: hp, hp }];
    }
    const setup = training(slot, rank);
    let trained = trainUnit(unit, rank, setup.focus, setup.promotions, setup.weapons, setup.steps);
    // Lock the build first. Only the six growing stats use the adjusted level.
    if (adjusted !== rank) {
      const ref = slot.roster_ref;
      const rule = trained.promotedLetters ? selectedPromotion(ref, setup.promotions) : undefined;
      const steps = earned(rule, rank, rule && setup.steps[rule.key]);
      const base = roster.units.find(u => u.id === ref)!;
      const { stats, exactSpeed } = statsAtLevel(base, adjusted, trained.statMods, setup.focus[ref],
        trained.weapon, steps.stats, rule?.needs.stats.map(n => n.stat));
      trained = { ...trained, level: adjusted, exactSpeed, hp: stats.hp, maxHp: stats.hp,
        stats: { ...stats, move: trained.stats.move, range: trained.stats.range } };
    }
    return withBeasts([{ ...trained, name: unit.name }], {}, setup.beasts, rank);
  });
  const firstMover = openingSide(team);
  return placeBeasts({ ...state, ...(shift && { enemyShift: shift }), stash, fixedLevel: level, units: nameUnits(team, source), firstMover, phase: firstMover });
}
