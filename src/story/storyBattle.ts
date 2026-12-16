import { prepareBattle } from "../translate/prepareBattle";
import type { BattleInstruction, Story } from "./schema";

export function prepareStoryBattle(story: Story, instruction: BattleInstruction) {
  const battle = prepareBattle(instruction.battle);
  if (!battle?.initialState) throw new Error(`Cannot prepare battle ${instruction.battle}`);
  const names = new Map(story.characters.map(c => [c.id, c.id === "char_player" ? "You" : c.name]));
  const units = battle.initialState.units.map(unit => {
    const character = instruction.cast?.[unit.id];
    return character ? { ...unit, name: names.get(character)! } : unit;
  });
  return { ...battle, initialState: { ...battle.initialState, units } };
}
