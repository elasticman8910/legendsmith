import { editSetup, saveSlots } from "../src/story/loadouts";
import type { LoadoutEditor } from "./camp/Loadouts";
import { useState } from "react";
import { assign, remaining, slotsFor, type Loadout } from "../src/engine/core/carriedItems";
import { defaultLineup, mandatory, toggleMember } from "../src/story/party";
import { fieldMember, memberName, classes } from "../src/story/lineupBattle";
import type { Story, SavedStory, BattleInstruction } from "../src/story/schema";
import { handOut, memberChoices, type Setup } from "../src/translate/storyField";
import { classMove, classWeapons, loadout, promotionWeapon, selectedPromotion, switchWeapon } from "../src/translate/promotions";
import { equippedMove } from "../src/translate/weapons";
import type { Supplies } from "./ItemSlots";
import type { FocusEditor } from "./FocusPicker";
import type { PromotionChoice } from "./PromotionPanel";
import type { TreeEditor } from "./ClassTree";
import type { BeastEditor } from "./BeastChoice";

export type StorySheet = {
  loadouts: LoadoutEditor;
  level: number; editor: FocusEditor; choice: PromotionChoice; tree: TreeEditor; beast: BeastEditor; supplies: Supplies;
};

export function useStoryParty(story: Story, save: SavedStory, battle: BattleInstruction, level: number) {
  const { party, bag } = save;
  const [chosen, select] = useState(() => defaultLineup(party, battle));
  const [setups, edit] = useState(save.setups);
  const gear = (id: string) => setups.find(row => row.character === id)?.setup;
  const [slots, setSlots] = useState(() => handOut(bag, chosen.map(id => ({ id, setup: gear(id) }))));
  function toggle(id: string) {
    const next = toggleMember(party, battle, chosen, id);
    const desired = { ...slots };
    const previous = gear(id)?.items;
    if (!chosen.includes(id) && previous) desired[id] = previous;
    setSlots(slotsFor(bag, next, { slots: desired }));
    select(next);
  }

  const { rows, supplies } = storyRows(story, save, level, setups, slots, (next, deal) => {
    edit(next);
    if (deal) setSlots(deal);
  }, battle);
  return { chosen, rows, toggle, supplies, preferences: () => saveSlots(setups, slots) };
}

export function storyRows(story: Story, save: SavedStory, level: number, setups: SavedStory["setups"],
  slots: Loadout, edit: (rows: SavedStory["setups"], deal?: Loadout) => void, battle?: BattleInstruction) {
  const { party, bag } = save;
  const names = Object.fromEntries(party.map(member => [member.character, memberName(story, member)]));
  const supplies: Supplies = {
    slots, left: remaining(bag, slots),
    choose: (id, index, item) => edit(setups, assign(bag, slots, id, index, item)),
  };
  const rows = party.map(member => {
    const id = member.character;
    const { ref, focus, promotion, weapon, steps, beasts } = memberChoices(fieldMember(member, setups), level);
    const role = classes.get(ref)!;
    const held = promotionWeapon(ref, promotion, weapon);
    const mounted = !!promotion?.mount || beasts[ref] === "horse";
    const move = equippedMove(classMove(ref, promotion), held, loadout(role.equipment, promotion, weapon)) + Number(mounted);
    const range = mounted && weapon === "daggers" ? 2 : held.range;
    const locked = !!battle && mandatory(member, battle);
    const suffix = member.protagonist ? " · always comes" : locked ? " · must come" : "";
    function change(patch: Setup) {
      edit(editSetup(setups, id, patch));
    }
    const className = promotion?.name ?? role.name;
    const sheet: StorySheet = {
      level, supplies,
      loadouts: {
        kit: { id, role: className, weapon, weapons: classWeapons(ref, promotion), bag, slots, names },
        places: setups.find(row => row.character === id)?.loadouts ?? [],
        store: places => edit(editSetup(setups, id, {}, places)),
        equip: (deal, key) => edit(key ? editSetup(setups, id, { weapon: key }) : setups, deal),
      },
      editor: { focus, change: stats => change({ focus: [...stats] }) },
      choice: {
        promotion, active: !!promotion, weapon, equip: key => change({ weapon: key }),
        toggle: key => {
          const next = key ? selectedPromotion(ref, [key]) : undefined;
          change({ promotion: key ?? null, weapon: switchWeapon(ref, promotion, next, weapon).id });
        },
      },
      tree: { steps, change: next => { if (promotion) change({ steps: next[promotion.key] }); } },
      beast: { selected: beasts[ref], choose: beast => change({ beast }) },
    };
    return { ...member, id, unit: ref, name: names[id], className, held, locked, sheet,
      detail: className + " · Move " + move + " · Range " + range + suffix };
  });

  return { rows, supplies };
}
