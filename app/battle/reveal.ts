"use server";

import { stories } from "../../src/story/catalog";
import { resolveTalk } from "../../src/story/lineupBattle";
import { partySize, battleLevel, enemyShift } from "../../src/translate/fixedBattle";
import { prepareBattle } from "../../src/translate/prepareBattle";

// Both modes request the indexed hidden roster only at Start battle.
export async function revealBattle(id: string, size: unknown, level: unknown, shift = 0) {
  const battle = prepareBattle(id, "story", partySize.parse(size), battleLevel.parse(level), undefined, undefined, enemyShift.parse(shift));
  if (!battle?.scaled || !battle.deployment?.ambush || !battle.initialState) throw new Error("Ambush unavailable");
  const { units, objectives, exit_triggers } = battle.initialState;
  return { units: units.filter(u => u.faction === "enemy"), objectives, exit_triggers };
}

export async function revealPractice(id: string, size: unknown, level: unknown) {
  return revealBattle(id, size, level);
}

function sceneBattle(id: string, sceneId: string) {
  const story = stories.find(s => s.id === id);
  const next = story?.scenes.find(s => s.id === sceneId)?.next;
  if (!story || next?.type !== "battle") throw Error("Unknown battle.");
  return { story, next };
}

export async function checkAmbushRecord(id: string, sceneId: string, ids: string[]) {
  const { next } = sceneBattle(id, sceneId);
  return !!next.encounter?.ambush && ids.every(who => next.encounter!.cast.some(e => e.character === who));
}

export async function revealStoryBattle(id: string, sceneId: string, shift = 0) {
  const { story, next } = sceneBattle(id, sceneId);
  const battle = prepareBattle(next.encounter ?? next.battle!, "story", next.lineup?.max ?? 4, next.level,
    undefined, { seed: JSON.stringify([id, sceneId]), characters: story.characters }, enemyShift.parse(shift));
  if (!battle?.deployment?.ambush || !battle.initialState) throw Error("Ambush unavailable");
  const { units, objectives, exit_triggers } = battle.initialState;
  return { units: units.filter(u => u.faction === "enemy"), objectives, exit_triggers,
    talk: resolveTalk(story, next), cast: next.encounter?.cast };
}
