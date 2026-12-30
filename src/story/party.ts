import { z } from "zod";
import { storyUnit, canStartWith } from "../translate/storyField";
import type { Remember } from "./noteSchema";
import type { BattleInstruction } from "./schema";

const id = z.string().trim().min(1);
export const rosterId = storyUnit;
export const member = z.strictObject({ character: id, unit: rosterId, weapon: id.optional(), protagonist: z.literal(true).optional() })
  .refine(m => !m.weapon || canStartWith(m.unit, m.weapon), "This unit cannot start with that weapon.");
export const partySchema = z.array(member).min(1).max(12)
  .refine(list => list.filter(m => m.protagonist).length === 1, "The party needs exactly one protagonist.")
  .refine(list => new Set(list.map(m => m.character)).size === list.length, "Duplicate party member.");
export const ids = z.array(id).refine(list => new Set(list).size === list.length, "Duplicate id.");
export type Party = z.infer<typeof partySchema>;
export type Member = Party[number];

export function unitId(m: Member) {
  return m.protagonist ? "hero" : m.character;
}

export function changeParty(party: Party, entries: (Remember & { weapon?: string })[]) {
  for (const entry of entries) {
    if (entry.type === "leave") party = party.filter(m => m.character !== entry.character);
    if (entry.type === "recruit") party = [...party, { character: entry.character, unit: entry.unit, ...(entry.weapon && { weapon:entry.weapon }) }];
  }
  return party;
}

export function survivors(party: Party, dead: string[]) {
  return party.filter(m => !dead.includes(m.character));
}

export function mandatory(member: Member, battle: Pick<BattleInstruction, "required"> & { optionalHero?: boolean }) {
  if (battle.optionalHero) return false;
  return !!member.protagonist || !!battle.required?.includes(member.character);
}

function orderedParty(party: Party, battle: BattleInstruction & { optionalHero?: boolean }) {
  if (battle.optionalHero) return party;
  const priority = (m: Member) => m.protagonist ? 0 : mandatory(m, battle) ? 1 : 2;
  return [...party].sort((a, b) => priority(a) - priority(b));
}

export function defaultLineup(party: Party, battle: BattleInstruction) {
  return orderedParty(party, battle).slice(0, battle.lineup?.max ?? 4).map(m => m.character);
}

export function validLineup(party: Party, battle: BattleInstruction, chosen: string[]) {
  return chosen.length >= 1 && chosen.length <= (battle.lineup?.max ?? 4)
    && new Set(chosen).size === chosen.length
    && chosen.every(id => party.some(m => m.character === id))
    && party.every(m => !mandatory(m, battle) || chosen.includes(m.character));
}

export function toggleMember(party: Party, battle: BattleInstruction, chosen: string[], id: string) {
  if (battle.lineup?.max === 1 && validLineup(party, battle, [id])) return [id];
  const selected = new Set(chosen);
  if (selected.has(id)) selected.delete(id);
  else selected.add(id);
  const next = orderedParty(party, battle).map(m => m.character).filter(character => selected.has(character));
  return validLineup(party, battle, next) ? next : chosen;
}
