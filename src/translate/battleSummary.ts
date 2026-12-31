import { enemyShift } from "./fixedBattle";
import { identity, unitClass } from "./unitNames";
import { bagSchema, itemsById, type Bag } from "./itemRegistry";
import { objectName, wasDefeated } from "./battleWords";
import { counts } from "../engine/core/carriedItems";
import { z } from "zod";
import { isInBattle, type BattleState, type BattleUnit } from "../engine/core/battleState";
import { loadRegistries, wildKind } from "./registries";
import conditions from "../../data/conditions.json";

const { wounded } = z.strictObject({ wounded: z.number().min(0).max(1) }).parse(conditions);
const { vocab } = loadRegistries();
const keyEvent = z.strictObject({
  tag: z.enum(vocab.event_tags),
  unit_id: z.string().min(1),
  detail: z.string().min(1),
});

const previous = z.strictObject({
  schema_version: z.literal("1.3"),
  outcome: z.enum(["victory", "defeat"]),
  turns: z.int().positive(),
  key_events: z.array(keyEvent).max(6),
  unit_fates: z.record(z.string().min(1), z.enum(["standing", "down", "dead", "fled"])),
  items_used: bagSchema,
  items_left: bagSchema,
});
const current = previous.extend({
  schema_version: z.literal("1.4"),
  enemy_shift: enemyShift.refine(n => n !== 0).optional(),
  units: z.array(z.strictObject({
    id: z.string(), name: z.string(), role: z.string().optional(), class: z.string(),
    condition: z.enum(["wounded", "downed"]).optional(),
    kind: wildKind.optional(), leader: z.boolean().optional(), downAtVictory: z.boolean().optional(),
    faction: z.enum(["ally", "enemy"]), fate: z.enum(["standing", "down", "dead", "fled"]),
  })),
});
export const battleSummarySchema = z.discriminatedUnion("schema_version", [previous, current])
.refine(summary => summary.key_events.every(event =>
  Object.hasOwn(summary.unit_fates, event.unit_id)
), "Each event must refer to a unit with a fate");

export type BattleSummary = z.infer<typeof battleSummarySchema>;
type SummaryResult = { ok: true; summary: BattleSummary } | { ok: false; error: string };
type Candidate = {
  priority: number;
  turn: number;
  index: number;
  event: z.infer<typeof keyEvent>;
};

function unitFate(unit: BattleUnit) {
  if (unit.saved || unit.downed) return "down";
  if (unit.defeated) return "dead";
  if (unit.fled) return "fled";
  return "standing";
}

function condition(unit: BattleUnit, fell: Set<string>) {
  if (unit.faction !== "ally" || unit.guest || unit.creature || unit.companion || unit.wild) return;
  const fate = unitFate(unit);
  if (fate === "down") return "downed";
  if (fate === "standing" && (unit.hp / unit.maxHp <= wounded || fell.has(unit.id))) return "wounded";
}

function percentage(hp: number, unit: BattleUnit) {
  return Math.round(100 * hp / unit.maxHp);
}

function failedObjective(state: BattleState) {
  if (state.outcome !== "defeat") return;
  for (const objective of state.objectives.lose) {
    if (!("target_id" in objective)) continue;
    if (objective.type === "unit_dies" && state.rules.defeat_rule !== "fainted" &&
        state.keyDeathId !== objective.target_id) continue;
    const unit = state.units.find(unit => unit.id === objective.target_id);
    if (unit && (unit.defeated || (objective.type === "defeat_target" && !isInBattle(unit)))) {
      return unit;
    }
  }
}

function summaryEvents(state: BattleState) {
  const fell = new Set<string>();
  const units = new Map(state.units.map(unit => [unit.id, unit]));
  const failed = failedObjective(state);
  const candidates: Candidate[] = [];
  const lowest = new Map<string, { hp: number; turn: number; index: number }>();

  // Reuse the summary's hit ordering without expanding the actual battle log.
  const eventsForSummary = state.log.flatMap<BattleState["log"][number]>(entry => {
    if (entry.type !== "cast") return [entry];
    return entry.hits.filter(hit => !hit.cleansed && !hit.statusOnly).map(hit => ({
      ...hit, type: "attack" as const, turn: entry.turn, attackerId: entry.casterId,
      // A final down count consumed by this hit is an immediate kill.
      downCount: hit.defeated ? undefined : hit.downCount,
    }));
  });
  const falls = new Map<string, Candidate>();
  eventsForSummary.forEach((entry, index) => {
    if (entry.type === "outcome") return;
    const { turn } = entry;
    if (entry.type === "fled") {
      const unit = units.get(entry.unitId)!;
      const detail = `escaped at ${percentage(entry.hpAfter, unit)}% HP`;
      candidates.push({ priority: 3, turn, index, event: { tag: "fled", unit_id: unit.id, detail } });
      return;
    }

    if (entry.type === "died") {
      const unit = units.get(entry.unitId)!;
      if (unit.companion) return;
      if (state.rules.defeat_rule === "downed" || state.rules.defeat_rule === "easy") {
        const detail = `died on turn ${turn}`;
        candidates.push(unit === failed
          ? { priority: 0, turn, index, event: { tag: "objective_failed", unit_id: unit.id, detail: `${unit.name} ${detail}` } }
          : { priority: unit.faction === "ally" ? 1 : 4, turn, index, event: { tag: "unit_killed", unit_id: unit.id, detail } });
      }
      return;
    }
    // A revival also proves a fall from an indirect cause such as Bleed.
    if (entry.type === "revive" || (entry.type === "item" && itemsById.get(entry.itemId)?.effect.type === "revive")) {
      fell.add(entry.targetId);
    }
    if (entry.type !== "attack") return;
    const unit = units.get(entry.targetId)!;
    if (unit.creature || unit.companion) return;
    if (entry.downed || entry.downCount !== undefined) {
      fell.add(unit.id);
      if (unit.faction === "ally" && unitFate(unit) === "down") {
        const detail = `went down to ${objectName(units.get(entry.attackerId)!.name)} on turn ${turn}`;
        falls.set(unit.id, { priority: 1, turn, index, event: { tag: "unit_downed", unit_id: unit.id, detail } });
      }
      return;
    }
    if (entry.defeated) {
      const attacker = units.get(entry.attackerId)!;
      const cause = `by ${objectName(attacker.name)} on turn ${turn}`;
      const detail = unit.name === "You" ? `were defeated ${cause}` : `defeated ${cause}`;
      if (unit === failed) {
        candidates.push({
          priority: 0, turn, index,
          event: { tag: "objective_failed", unit_id: unit.id, detail: `${wasDefeated(unit.name)} ${cause}` },
        });
        return;
      }
      candidates.push({
        priority: unit.faction === "ally" ? 1 : 4, turn, index,
        event: { tag: "unit_killed", unit_id: unit.id, detail },
      });
    } else if (isInBattle(unit) && entry.targetHpAfter <= unit.maxHp / 4) {
      const previous = lowest.get(unit.id);
      if (!previous || entry.targetHpAfter < previous.hp) {
        lowest.set(unit.id, { hp: entry.targetHpAfter, turn, index });
      }
    }
  });

  for (const unit of units.values()) {
    if (unit.creature || unit.companion || unit.faction !== "ally" || unitFate(unit) !== "down") continue;
    // Indirect HP costs and bleeding can also put a unit down without an attack.
    const fall = falls.get(unit.id);
    const turn = unit.fallTurn ?? fall?.turn ?? state.turn;
    const detail = fall?.turn === turn ? fall.event.detail : `went down on turn ${turn}`;
    candidates.push({ priority: unit === failed ? 0 : 1, index: fall?.index ?? state.log.length, turn,
      event: unit === failed
        ? { tag: "objective_failed", unit_id: unit.id, detail: unit.name + " " + detail }
        : { tag: "unit_downed", unit_id: unit.id, detail } });
  }
  for (const [id, { hp, turn, index }] of lowest) {
    const detail = `survived at ${percentage(hp, units.get(id)!)}% HP, turn ${turn}`;
    candidates.push({ priority: 2, turn, index, event: { tag: "near_death", unit_id: id, detail } });
  }

  const events = candidates
    .sort((a, b) => a.priority - b.priority || a.turn - b.turn || a.index - b.index)
    .map(candidate => candidate.event);
  if (failed && !events.some(event => event.tag === "objective_failed")) {
    const detail = failed.defeated ? wasDefeated(failed.name) : `${failed.name} fled`;
    events.unshift({ tag: "objective_failed", unit_id: failed.id, detail });
  }
  return { keyEvents: events.slice(0, 6), fell };
}

export function summarizeBattle(state: BattleState): SummaryResult {
  if (!state.outcome) return { ok: false, error: "The battle is still in progress." };

  const participants = state.units.filter(u => !u.creature && !u.companion);
  const schema = battleSummarySchema.refine(summary =>
    Object.keys(summary.unit_fates).length === participants.length &&
    participants.every(unit => Object.hasOwn(summary.unit_fates, unit.id)),
    "Every battle unit must have a fate",
  );
  const used: Bag = [];
  for (const event of state.log) {
    if (event.type !== "item") continue;
    const stack = used.find(s => s.id === event.itemId);
    if (stack) stack.count++;
    else used.push({ id: event.itemId, count: 1 });
  }
  const left = state.stash ? counts(state.units.flatMap(u => u.slots ?? [])) : state.bag;
  const { keyEvents, fell } = summaryEvents(state);
  const result = schema.safeParse({
    schema_version: "1.4",
    ...(state.enemyShift && { enemy_shift: state.enemyShift }),
    units: state.units.map(u => {
      const status = condition(u, fell);
      return {
        ...(status && { condition: status }),
        // Enemy settlement records death even when the count was still running at victory.
        ...(u.wild && { ...u.wild, downAtVictory: state.outcome === "victory" && !!u.defeated && (u.downCount ?? 0) > 0 }),
        id: u.id, name: u.name, role: identity(u).displayRole, class: unitClass(u), faction: u.faction, fate: unitFate(u),
      };
    }),
    items_used: used, items_left: left,
    outcome: state.outcome,
    turns: state.turn,
    key_events: keyEvents,
    unit_fates: Object.fromEntries(participants.map(unit => [unit.id, unitFate(unit)])),
  });
  if (!result.success) return { ok: false, error: result.error.message };
  return { ok: true, summary: result.data };
}
