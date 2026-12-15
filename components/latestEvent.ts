import type { BattleState } from "../src/engine/core/battleState";

export function latestEvent(state: Pick<BattleState, "log"> & { units: { id: string; name: string }[] }) {
  // The outcome has its own heading. Show the action that caused it.
  const event = state.log.at(state.log.at(-1)?.type === "outcome" ? -2 : -1);
  if (!event || event.type === "outcome") return null;
  const name = (id: string) => state.units.find(unit => unit.id === id)!.name;
  if (event.type === "fled") return `${name(event.unitId)} fled the battle`;

  const attacker = name(event.attackerId);
  const subject = event.aimedId ? `${attacker}'s shot at ${name(event.aimedId)}` : attacker;
  const target = name(event.targetId);
  if (event.defeated) return `${subject} defeated ${target}`;
  return `${subject} hit ${target} for ${event.damage} (${event.targetHpAfter} HP left)`;
}
