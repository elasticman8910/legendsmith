import { deploymentZone } from "../engine/core/formation";
import type { BattleConfig } from "../translate/battleConfig";
import type { Remember } from "./noteSchema";
import { changeParty, mandatory, unitId, type Party } from "./party";

type Battle = {
  type: "battle"; battle: string; lineup?: { max: number }; required?: string[]; guests?: string[];
};
type Source = {
  start: string; party?: Party;
  scenes: { id: string; remember?: Remember[]; next: Battle | { type: "goto" | "choices" | "end" } }[];
};
type Report = (message: string) => void;

export function validateEncounter(next: Battle, config: BattleConfig, characters: Set<string>, report: Report) {
  const guests = next.guests ?? [];
  for (const id of guests) {
    if (id === "hero" || !config.units.some(u => u.id === id && "guest" in u && u.guest)) {
      report(`Guest ${id} must be marked as a guest in the battle.`);
    }
  }
  for (const id of next.required ?? []) {
    if (!characters.has(id)) report(`Unknown required character ${id}.`);
  }
  for (const goal of [...config.objectives.win, ...config.objectives.lose]) {
    if (!("target_id" in goal)) continue;
    const id = goal.target_id;
    if (id !== "hero" && !guests.includes(id) && config.units.some(u => u.id === id && "guest" in u && u.guest)) {
      report(`Battle goal names ally ${id}. Only hero or a guest may be named.`);
    }
  }
  const capacity = (next.lineup?.max ?? 4) + guests.length;
  if (deploymentZone(capacity, config.deployment).length < capacity) report("Zone too small for lineup and guests.");
}

// Follow each distinct party and set of once-only changes through forks and loops.
export function validateParties(story: Source, characters: Set<string>, exits: Map<string, string[]>,
  encounters: Map<string, BattleConfig>, report: Report) {
  if (!story.party) return report("This story requires a party.");
  for (const m of story.party) if (!characters.has(m.character)) report(`Unknown party character ${m.character}.`);
  const scenes = new Map(story.scenes.map(s => [s.id, s]));
  const queue = [{ id: story.start, party: story.party, applied: new Set<string>() }];
  const seen = new Set<string>();
  while (queue.length) {
    let { id, party, applied } = queue.pop()!;
    const scene = scenes.get(id);
    const key = JSON.stringify([id, party, [...applied].sort()]);
    if (!scene || seen.has(key)) continue;
    seen.add(key);
    for (const entry of scene.remember ?? []) {
      if (applied.has(id) || (entry.type !== "recruit" && entry.type !== "leave")) continue;
      if (!characters.has(entry.character)) return report(`Unknown character ${entry.character} in ${id}.`);
      const existing = party.find(m => m.character === entry.character);
      if (entry.type === "leave" && existing?.protagonist) return report("The protagonist cannot leave.");
      if (entry.type === "recruit" && existing) return report(`${entry.character} is already in the party.`);
      party = changeParty(party, [entry]);
      if (party.length > 12) return report("Recruit would exceed 12 party members.");
    }
    if (scene.remember?.some(e => e.type === "recruit" || e.type === "leave")) applied = new Set(applied).add(id);
    const next = scene.next;
    if (next.type === "battle") {
      if (party.filter(m => mandatory(m, next)).length > (next.lineup?.max ?? 4)) {
        return report(`Required lineup exceeds maximum in ${id}.`);
      }
      const occupied = encounters.get(id)?.units.filter(u => u.faction === "enemy" || ("guest" in u && u.guest));
      for (const m of party) {
        if ((!m.protagonist && m.character === "hero") || occupied?.some(u => u.id === unitId(m))) {
          return report(`Party unit id collision in ${id}.`);
        }
      }
    }
    for (const target of exits.get(id) ?? []) queue.push({ id: target, party, applied });
  }
}
