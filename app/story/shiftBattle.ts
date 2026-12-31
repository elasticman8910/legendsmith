"use server";

import { stories } from "../../src/story/catalog";
import { prepareStoryScreen } from "../../src/story/storyBattle";
import { battleLevel, enemyShift, partySize } from "../../src/translate/fixedBattle";
import { prepareBattle } from "../../src/translate/prepareBattle";
import { screenBattle } from "../../components/screenBattle";

export async function shiftStoryBattle(id: string, scene: string, shift: number) {
  const story = stories.find(s => s.id === id);
  const fight = story?.scenes.find(s => s.id === scene)?.next;
  if (!story || fight?.type !== "battle") throw Error("Unknown battle.");
  return prepareStoryScreen(story, fight, enemyShift.parse(shift));
}

export async function shiftIndexedBattle(id: string, size: number, level: number, shift: number) {
  const battle = prepareBattle(id, "story", partySize.parse(size), battleLevel.parse(level),
    undefined, undefined, enemyShift.parse(shift));
  if (!battle?.initialState) throw Error("Unknown battle.");
  return screenBattle(id, battle);
}
