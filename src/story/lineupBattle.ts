import { battleGear } from "./gear";
import { identity } from "../translate/unitNames";
export { classes } from "../translate/storyField";
import type { BattleState } from "../engine/core/battleState";
import { memberChoices, fieldMembers, type FieldMember } from "../translate/storyField";
import { unitId, validLineup, type Member, type Party } from "./party";
import type { BattleInstruction, Story, SavedStory } from "./schema";

export function memberName(story: Story, m: Member) {
  return m.protagonist ? "You" : story.characters.find(c => c.id === m.character)!.name;
}

export function fieldMember(m: Member, setups: SavedStory["setups"] = [], progress: SavedStory["progress"] = []): FieldMember {
  const row = progress.find(p => p.character === m.character);
  const field = { progress: row && { level: row.level, growth: row.growth }, id: unitId(m), unit: m.unit, weapon: m.weapon, setup: setups.find(s => s.character === m.character)?.setup };
  const worn = setups.find(s => s.character === m.character)?.worn;
  if (!worn) return field;
  const gear = battleGear(worn, memberChoices(field,1).weapon);
  return gear ? { ...field, gear } : field;
}

export function nameAllies(state: BattleState, story: Story, party: Party) {
  return { ...state, units: state.units.map(u => {
    const member = party.find(m => unitId(m) === u.id);
    return member && u.faction === "ally" ? { ...u, name: memberName(story, member) } : u;
  }) };
}

export function fieldParty(story: Story, battle: BattleInstruction, base: BattleState, party: Party, ids: string[],
  setups: SavedStory["setups"] = [], stash: SavedStory["bag"] = [], mode?: SavedStory["mode"], progress: SavedStory["progress"] = []) {
  if (!validLineup(party, battle, ids)) throw Error("Invalid lineup.");
  const members = ids.map(id => fieldMember(party.find(m => m.character === id)!, setups, progress));
  return nameAllies(fieldMembers(base, { mode, members, guests: guestIds(battle), stash }), story, party);
}

export function facing(state: BattleState) {
  const counts = new Map<string, number>();
  for (const unit of state.units) {
    if (unit.faction !== "enemy" || unit.companion) continue;
    const role = identity(unit).displayRole ?? unit.name.replace(/ \d+$/, "");
    const name = state.enemyShift ? role + " Lv " + unit.level : role;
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
  type Trigger = NonNullable<NonNullable<BattleInstruction["talk"]>["during"]>[number]["when"];
  function fieldWhen(when: Trigger): Trigger {
    return "turn" in when ? when : "down" in when ? { down: field(when.down) } : { hurt: field(when.hurt) };
  }
  function lines(list: NonNullable<BattleInstruction["talk"]>["start"] = []) {
    return list.map(l => ({ ...l, speaker: field(l.speaker), speakerName:
      l.speaker === hero ? "You" : story.characters.find(c => c.id === l.speaker)?.name ?? l.speaker[0].toUpperCase() + l.speaker.slice(1) }));
  }
  return {
    start: lines(talk.start), win: lines(talk.win), loss: lines(talk.loss),
    during: (talk.during ?? []).map(e => ({
      when: fieldWhen(e.when),
      lines: lines(e.lines),
    })),
  };
}
export type BattleTalk = NonNullable<ReturnType<typeof resolveTalk>>;

// Restore just the current instruction for outcome processing after a reveal.
// The story held by the reader remains safe to reuse on the next visit.
export function revealedStory(story: Story, sceneId: string, cast?: NonNullable<BattleInstruction["encounter"]>["cast"]): Story {
  if (!cast) return story;
  return { ...story, scenes: story.scenes.map(scene => {
    const next = scene.next;
    if (scene.id !== sceneId || next.type !== "battle" || !next.encounter) return scene;
    return { ...scene, next: { ...next, encounter: { ...next.encounter, cast } } };
  }) };
}
