"use server";

import { z } from "zod";
import { screenBattle, type ScreenBattle } from "../../components/screenBattle";
import { prepareBattle } from "../../src/translate/prepareBattle";
import { enemyShift, battleLevel, partySize } from "../../src/translate/fixedBattle";
import { roadQuest } from "../../src/story/road";
import { quests } from "./questCatalog";

const word = z.string().trim().min(1);
const requestSchema = z.strictObject({
  shift: enemyShift.optional(), id: word, level: battleLevel, size: partySize, storyId: word,
  characters: z.array(z.strictObject({ id: word, name: word })),
});
export type QuestRequest = z.infer<typeof requestSchema>;

function build(request: QuestRequest) {
  const { id, level, size, storyId, characters, shift } = requestSchema.parse(request);
  const q = quests.find(q => q.id === id) ?? roadQuest(id);
  if (!q || level < q.from || size > q.max) throw Error("Quest unavailable");
  const fight = structuredClone(q.fight);
  const used = new Set(characters.map(c => c.name.toLowerCase()));
  function unique(name: string) {
    let value = name;
    for (let n = 2; used.has(value.toLowerCase()); n++) value = name + " " + n;
    used.add(value.toLowerCase());
    return value;
  }
  function reserve(id: string, name: string) {
    while (characters.some(c => c.id === id)) id += "_";
    characters.push({ id, name });
    return id;
  }
  if (q.guest) fight.guests[0].character = reserve("quest_guest",q.guest);
  if (q.named) fight.cast.find(c => c.character)!.character = reserve("quest_named",unique(q.named));
  const battle = prepareBattle(fight, "story", size, level, undefined,
    { characters, seed: JSON.stringify([storyId,id,level]) }, shift);
  if (!battle?.initialState) throw Error("Quest unavailable");
  for (const unit of battle.initialState.units) if (unit.wild) unit.name = unique(unit.name);
  return battle;
}

export async function questBattle(request: QuestRequest): Promise<ScreenBattle> {
  const safe = screenBattle(request.id,build(request));
  // Even visible encounters keep the original cast and scaling inputs on the server.
  const { title, description, deployment, messages, initialState, ambushId, goalText } = safe as ScreenBattle;
  return { title, description, deployment, messages, initialState, ambushId, goalText };
}

export async function revealQuest(request: QuestRequest) {
  const battle = build(request);
  if (!battle.deployment?.ambush) throw Error("No ambush here");
  const { units, objectives, exit_triggers } = battle.initialState!;
  return { units: units.filter(u => u.faction === "enemy"), objectives, exit_triggers };
}
