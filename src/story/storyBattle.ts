import { screenBattle } from "../../components/screenBattle";
import { defaultLineup } from "./party";
import { fieldMember, nameAllies } from "./lineupBattle";
import { prepareBattle } from "../translate/prepareBattle";
import type { BattleInstruction, Story } from "./schema";

export function prepareStoryBattle(story: Story, instruction: BattleInstruction, card = false) {
  const party = story.party;
  // Recruits and departures are only known in the live save. The card needs the hero alone.
  const members = party && (card ? party.filter(m => m.protagonist)
    : defaultLineup(party, instruction).map(id => party.find(m => m.character === id)!));
  const lineup = members && {
    members: members.map(m => fieldMember(m)), stash: story.bag ?? [], guests: instruction.guests ?? [],
  };
  const battle = prepareBattle(instruction.battle, "story", instruction.lineup?.max ?? 4, instruction.level, lineup);
  if (!battle?.initialState) throw new Error(battle?.messages[0] ?? "Cannot prepare battle " + instruction.battle);
  return { ...battle, initialState: nameAllies(battle.initialState, story, party ?? []) };
}

export function prepareStoryScreen(story: Story, next: BattleInstruction) {
  return screenBattle(next.battle, prepareStoryBattle(story, next, true));
}
