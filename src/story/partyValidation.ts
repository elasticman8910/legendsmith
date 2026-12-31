import { deploymentZone } from "../engine/core/formation";
import type { BattleConfig } from "../translate/battleConfig";
import type { Remember } from "./noteSchema";
import { changeParty, mandatory, unitId, type Party } from "./party";

import type { BattleInstruction as Battle } from "./schema";
type Source = {
  schema_version: string; start: string; party?: Party;
  scenes: { id: string; remember?: Remember[]; next: Battle | { type: "goto" | "chapter_end" | "choices" | "end" } }[];
};
type Report = (message: string) => void;

export function validateEncounter(next: Battle, config: BattleConfig, characters: Set<string>, report: Report) {
  const guests = next.encounter?.guests.map(g => g.character) ?? next.guests ?? [];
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
  const reachable = new Map<string, Set<string>>();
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
      const members = reachable.get(id) ?? new Set<string>();
      party.forEach(m => members.add(m.character));
      reachable.set(id, members);
      const occupied = encounters.get(id)?.units.filter(u => u.faction === "enemy" || ("guest" in u && u.guest));
      for (const m of party) {
        if ((!m.protagonist && m.character === "hero") || occupied?.some(u => u.id === unitId(m))) {
          return report(`Party unit id collision in ${id}.`);
        }
      }
    }
    for (const target of exits.get(id) ?? []) queue.push({ id: target, party, applied });
  }
  if (story.schema_version !== "1.9" && story.schema_version !== "1.10") return;
  for (const { id, next } of story.scenes) {
    if (next.type !== "battle") continue;
    const possible = reachable.get(id) ?? new Set<string>();
    const extras = next.encounter ? [
      ...next.encounter.guests.map(g => g.character),
      ...next.encounter.cast.flatMap(c => c.character ? [c.character] : []),
    ] : next.guests ?? [];
    for (const who of extras) {
      if (next.encounter && !characters.has(who)) report("Unknown encounter character " + who);
      if (possible.has(who) || next.required?.includes(who) || who === "hero") report("Duplicate fighter " + who + " in " + id);
      possible.add(who);
    }
    function check(who?: string) {
      if (who && !possible.has(who)) report(who + " cannot be in the fight at " + id);
    }
    for (const exit of [next.victory, next.defeat]) {
      if (Array.isArray(exit)) exit.forEach(e => check(e.if_dead ?? e.if_down));
    }
    const talk = next.talk;
    if (!talk) continue;
    const limit = encounters.get(id)?.objectives.win.find(g => g.type === "survive_turns");
    const triggers = new Set<string>();
    for (const { when, lines } of talk.during ?? []) {
      const key = JSON.stringify(when);
      if (triggers.has(key)) report("Duplicate talk moment in " + id);
      triggers.add(key);
      if ("turn" in when) {
        if (limit && when.turn > limit.turns) report("Talk after the last turn in " + id);
      } else check("hurt" in when ? when.hurt : when.down);
      lines.forEach(l => check(l.speaker));
    }
    for (const lines of [talk.start, talk.win, talk.loss]) lines?.forEach(l => check(l.speaker));
  }
}
