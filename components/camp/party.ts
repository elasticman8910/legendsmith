import type { SavedStory, Story } from "../../src/story/schema";
import { handOut } from "../../src/translate/storyField";
import { saveSlots } from "../../src/story/loadouts";
import { storyRows } from "../useStoryParty";

export function campGroups(save: SavedStory) {
  const ids = save.party.map(m => m.character);
  const last = save.battles.at(-1);
  if (!last) return [{ title: "Party", ids }];
  return [
    { title: "Last line-up", ids: last.lineup.filter(id => ids.includes(id)) },
    { title: "Also in camp", ids: ids.filter(id => !last.lineup.includes(id)) },
  ];
}

export function campParty(story: Story, save: SavedStory, level: number, update: (next: SavedStory) => void) {
  const groups = campGroups(save);
  const members = groups.flatMap(group => group.ids).map(id => ({
    id, setup: save.setups.find(row => row.character === id)?.setup,
  }));
  const slots = handOut(save.bag, members);
  const { rows } = storyRows(story, save, level, save.setups, slots, (setups, deal) => {
    update({ ...save, setups: deal ? saveSlots(setups, deal) : setups });
  });
  return { groups, rows, slots };
}
