import { createUnits, openingSide, type BattleState } from "../engine/core/battleState";
import { GRID, placeUnits } from "../engine/core/placeUnits";
import { loadRegistries } from "../translate/registries";
import { unitId, validLineup, type Member, type Party } from "./party";
import type { BattleInstruction, Story } from "./schema";

const { roster } = loadRegistries();
export const classes = new Map(roster.units.map(u => [u.id, u]));

export function memberName(story: Story, m: Member) {
  return m.protagonist ? "You" : story.characters.find(c => c.id === m.character)!.name;
}

// Use the same placement and unit initialization as standalone fights. Guests
// retain their original display names and effective stats, including modifiers.
export function fieldParty(story: Story, battle: BattleInstruction, base: BattleState, party: Party, ids: string[]): BattleState {
  if (!validLineup(party, battle, ids)) throw Error("Invalid lineup.");
  const members = ids.map(id => party.find(m => m.character === id)!);
  const guests = base.units.filter(u => u.faction === "ally" && battle.guests?.includes(u.id));
  const enemies = base.units.filter(u => u.faction === "enemy");
  const recruits = members.map(m => ({
    id: unitId(m), roster_ref: m.unit, faction: "ally", disposition: "calm",
  }));
  const config = { units: [...recruits, ...guests.map(g => ({
    id: g.id, roster_ref: g.rosterRef, faction: "ally", disposition: "calm",
  }))] };
  const placement = placeUnits(config, GRID.columns, GRID.rows);
  if (!placement.ok) throw Error(placement.error);
  const allies = createUnits({ units: recruits }, placement.positions, roster)
    .map((u, i) => ({ ...u, name: memberName(story, members[i]) }));
  const units = [...allies, ...guests.map(g => ({ ...g, ...placement.positions[g.id] })), ...enemies];
  const firstMover = enemies.length ? openingSide(units) : "ally";
  return { ...base, units, firstMover, phase: firstMover };
}

export function facing(state: BattleState) {
  const counts = new Map<string, number>();
  for (const unit of state.units) {
    if (unit.faction !== "enemy") continue;
    const name = classes.get(unit.rosterRef)!.name;
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => name + " x" + count).join(", ");
}
