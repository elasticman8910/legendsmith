import { screenBattle } from "../../components/screenBattle";
import { defaultLineup } from "./party";
import { fieldMember, nameAllies, guestIds } from "./lineupBattle";
import { prepareBattle } from "../translate/prepareBattle";
import type { BattleInstruction, Story } from "./schema";

export function prepareStoryBattle(story: Story, instruction: BattleInstruction, card = false, shift = 0) {
  const party = story.party;
  // Recruits and departures are only known in the live save. The card needs the hero alone.
  const members = party && (card ? party.filter(m => m.protagonist)
    : defaultLineup(party, instruction).map(id => party.find(m => m.character === id)!));
  const lineup = members && {
    members: members.map(m => fieldMember(m)), stash: story.bag ?? [], guests: guestIds(instruction),
  };
  const scene = story.scenes.find(s => s.next === instruction);
  const battle = prepareBattle(instruction.encounter ?? instruction.battle!, "story",
    instruction.lineup?.max ?? 4, instruction.level, lineup,
    { seed: JSON.stringify([story.id, scene?.id]), characters: story.characters }, shift);
  if (!battle?.initialState) throw new Error(battle?.messages[0] ?? "Cannot prepare battle " + instruction.battle);
  return { ...battle, initialState: nameAllies(battle.initialState, story, party ?? []) };
}

export function prepareStoryScreen(story: Story, next: BattleInstruction, shift = 0) {
  return screenBattle(next.battle ?? "encounter", prepareStoryBattle(story, next, true, shift));
}

export function storyCard({ id, title, description }: Story) {
  return { id, title, description };
}

// Redact before serialization, including scenes the reader has not visited.
export function browserStory(story: Story, battles: { id: string; deployment?: { ambush?: boolean } }[]): Story {
  const copy = structuredClone(story);
  for (const { id, next } of copy.scenes) {
    if (next.type !== "battle" || !(next.encounter?.ambush || battles.some(b => b.id === id && b.deployment?.ambush))) continue;
    delete next.talk;
    if (next.encounter) Reflect.deleteProperty(next.encounter, "cast");
  }
  return copy;
}
