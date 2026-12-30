import { identity } from "../translate/unitNames";
export { classes } from "../translate/storyField";
import type { BattleState } from "../engine/core/battleState";
import { fieldMembers, type FieldMember } from "../translate/storyField";
import { unitId, validLineup, type Member, type Party } from "./party";
import type { BattleInstruction, Story, SavedStory } from "./schema";

export function memberName(story: Story, m: Member) {
  return m.protagonist ? "You" : story.characters.find(c => c.id === m.character)!.name;
}

export function fieldMember(m: Member, setups: SavedStory["setups"] = []): FieldMember {
  return { id: unitId(m), unit: m.unit, weapon: m.weapon, setup: setups.find(s => s.character === m.character)?.setup };
}

export function nameAllies(state: BattleState, story: Story, party: Party) {
  return { ...state, units: state.units.map(u => {
    const member = party.find(m => unitId(m) === u.id);
    return member && u.faction === "ally" ? { ...u, name: memberName(story, member) } : u;
  }) };
}

export function fieldParty(story: Story, battle: BattleInstruction, base: BattleState, party: Party, ids: string[],
  setups: SavedStory["setups"] = [], stash: SavedStory["bag"] = [], mode?: SavedStory["mode"]) {
  if (!validLineup(party, battle, ids)) throw Error("Invalid lineup.");
  const members = ids.map(id => fieldMember(party.find(m => m.character === id)!, setups));
  return nameAllies(fieldMembers(base, { mode, members, guests: guestIds(battle), stash }), story, party);
}

export function facing(state: BattleState) {
  const counts = new Map<string, number>();
  for (const unit of state.units) {
    if (unit.faction !== "enemy" || unit.companion) continue;
    const name = identity(unit).displayRole ?? unit.name.replace(/ \d+$/, "");
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].map(([name, count]) => name + " x" + count).join(", ");
}

export function guestIds(battle: BattleInstruction) {
  return battle.encounter?.guests.map(g => g.character) ?? battle.guests ?? [];
}

export function resolveTalk(story: Story, fight: BattleInstruction) {
  const talk = fight.talk;
  if (!talk) return;
  const hero = story.party?.find(m => m.protagonist)?.character;
  const field = (id: string) => id === hero ? "hero" : id;
  function lines(list: NonNullable<BattleInstruction["talk"]>["start"] = []) {
    return list.map(l => ({ ...l, speaker: field(l.speaker), speakerName:
      l.speaker === hero ? "You" : story.characters.find(c => c.id === l.speaker)?.name ?? l.speaker }));
  }
  return {
    start: lines(talk.start), win: lines(talk.win), loss: lines(talk.loss),
    during: (talk.during ?? []).map(e => ({
      when: "turn" in e.when ? e.when : "down" in e.when ? { down: field(e.when.down) } : { hurt: field(e.when.hurt) },
      lines: lines(e.lines),
    })),
  };
}
export type BattleTalk = NonNullable<ReturnType<typeof resolveTalk>>;
