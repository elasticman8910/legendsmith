import raw from "../../data/quests.json";
import { notice, questSchema } from "../../src/story/quests";

export const quests = questSchema.parse(raw);
export const notices = quests.map(notice);
