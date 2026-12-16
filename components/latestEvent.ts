import { itemsById } from "../src/translate/itemRegistry";
import { castText, skillText, label, objectName, shot } from "../src/translate/battleWords";
import type { BattleState } from "../src/engine/core/battleState";

export function latestEvent(state: Pick<BattleState, "log"> & { units: { id: string; name: string }[] }) {
  // The outcome has its own heading. Show the action that caused it.
  const event = state.log.at(state.log.at(-1)?.type === "outcome" ? -2 : -1);
  if (!event || event.type === "outcome") return null;
  const name = (id: string) => label(state.units.find(unit => unit.id === id)!.name);
  // Keep the cast visible through the exits and deaths it resolved.
  for (let i = state.log.length - 1; i >= 0; i--) {
    const entry = state.log[i];
    if (entry.type === "cast" && i + entry.followUps === state.log.length - 1) {
      return castText(name(entry.casterId), entry.skill, entry.hits.length);
    }
    if (!["died", "fled", "outcome"].includes(entry.type)) break;
  }
  if (event.type === "fled") return `${name(event.unitId)} fled the battle`;

  if (event.type === "item") {
    const item = itemsById.get(event.itemId)!;
    const action = skillText(name(event.unitId), item.name, name(event.targetId), event.unitId === event.targetId);
    return action + " · " + event.hpAfter + " HP";
  }
  if (event.type === "died") return `${name(event.unitId)} died`;
  if (event.type === "revive") return `${name(event.unitId)} revived ${objectName(name(event.targetId))} with ${event.hpAfter} HP`;
  if (event.type === "heal") return `${name(event.targetId)} healed to ${event.hpAfter} HP with ${event.skill}`;
  if (event.type !== "attack") return null;
  const attacker = name(event.attackerId);
  const subject = event.aimedId ? shot(attacker, name(event.aimedId)) : attacker;
  const target = objectName(name(event.targetId));
  if (event.downCount) {
    const fall = target === "you" ? "struck you down" : `struck down ${target}`;
    return `${subject} ${fall} (down count ${event.downCount} of 3)`;
  }
  if (event.defeated) return `${subject} defeated ${target}`;
  return `${subject} hit ${target} for ${event.damage} (${event.targetHpAfter} HP left)`;
}
