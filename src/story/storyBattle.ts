import { screenBattle } from "../../components/screenBattle";
import { defaultLineup } from "./party";
import { fieldParty } from "./lineupBattle";
import { prepareBattle } from "../translate/prepareBattle";
import type { BattleInstruction, Story } from "./schema";

export function prepareStoryBattle(story: Story, instruction: BattleInstruction) {
  const battle = prepareBattle(instruction.battle, "story");
  if (!battle?.initialState) throw new Error(`Cannot prepare battle ${instruction.battle}`);
  if (story.party) {
    const ids = defaultLineup(story.party, instruction);
    return { ...battle, initialState: fieldParty(story, instruction, battle.initialState, story.party, ids) };
  }
  const names = new Map(story.characters.map(c => [c.id, c.id === "char_player" ? "You" : c.name]));
  const units = battle.initialState.units.map(unit => {
    const character = instruction.cast?.[unit.id];
    return character ? { ...unit, name: names.get(character)! } : unit;
  });
  return { ...battle, initialState: { ...battle.initialState, units } };
}

// Keep displayable goal text, but defer hidden enemy IDs until Start battle.
export function prepareStoryScreen(story: Story, next: BattleInstruction) {
  // Only the protagonist and guests can appear in ally goals. Other members
  // may have joined or left by this scene, so defer their placement to Prepare.
  const template = story.party ? { ...next, required: [], lineup: { max: 1 } } : next;
  const screen = screenBattle(next.battle, prepareStoryBattle(story, template));
  if (!screen.deployment?.ambush || !screen.initialState) return screen;
  return { ...screen, initialState: { ...screen.initialState, objectives: { win: [], lose: [] }, exit_triggers: [] } };
}
