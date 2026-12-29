import { useState } from "react";
import { assign, remaining, slotsFor } from "../src/engine/core/carriedItems";
import { defaultLineup, mandatory, toggleMember } from "../src/story/party";
import { fieldMember, memberName, classes } from "../src/story/lineupBattle";
import type { Story, SavedStory, BattleInstruction } from "../src/story/schema";
import { handOut, memberChoices, type Setup } from "../src/translate/storyField";
import { classMove, loadout, promotionWeapon, selectedPromotion, switchWeapon } from "../src/translate/promotions";
import { equippedMove } from "../src/translate/weapons";
import type { Supplies } from "./ItemSlots";
import type { FocusEditor } from "./FocusPicker";
import type { PromotionChoice } from "./PromotionPanel";
import type { TreeEditor } from "./ClassTree";
import type { BeastEditor } from "./BeastChoice";

export type StorySheet = {
  level: number; editor: FocusEditor; choice: PromotionChoice; tree: TreeEditor; beast: BeastEditor; supplies: Supplies;
};

export function useStoryParty(story: Story, save: SavedStory, battle: BattleInstruction, level: number) {
  const { party, bag } = save;
  const [chosen, select] = useState(() => defaultLineup(party, battle));
  const [setups, edit] = useState(save.setups);
  const gear = (id: string) => setups.find(row => row.character === id)?.setup;
  const [slots, setSlots] = useState(() => handOut(bag, chosen.map(id => ({ id, setup: gear(id) }))));
  const supplies: Supplies = {
    slots, left: remaining(bag, slots), choose: (id, index, item) => setSlots(assign(bag, slots, id, index, item)),
  };
  function toggle(id: string) {
    const next = toggleMember(party, battle, chosen, id);
    const desired = { ...slots };
    const previous = gear(id)?.items;
    if (!chosen.includes(id) && previous) desired[id] = previous;
    setSlots(slotsFor(bag, next, { slots: desired }));
    select(next);
  }

  const rows = party.map(member => {
    const id = member.character;
    const { ref, focus, promotion, weapon, steps, beasts } = memberChoices(fieldMember(member, setups), level);
    const role = classes.get(ref)!;
    const held = promotionWeapon(ref, promotion, weapon);
    const mounted = !!promotion?.mount || beasts[ref] === "horse";
    const move = equippedMove(classMove(ref, promotion), held, loadout(role.equipment, promotion, weapon)) + Number(mounted);
    const range = mounted && weapon === "daggers" ? 2 : held.range;
    const locked = mandatory(member, battle);
    const suffix = member.protagonist ? " · always comes" : locked ? " · must come" : "";
    function change(patch: Setup) {
      const old = setups.find(row => row.character === id);
      edit([...setups.filter(row => row !== old), {
        character: id, setup: { ...old?.setup, ...patch }, loadouts: old?.loadouts ?? [],
      }]);
    }
    const sheet: StorySheet = {
      level, supplies,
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
    return { ...member, id, unit: ref, name: memberName(story, member), locked, sheet,
      detail: (promotion?.name ?? role.name) + " · Move " + move + " · Range " + range + suffix };
  });

  function preferences(): SavedStory["setups"] {
    return [...setups.filter(row => !chosen.includes(row.character)), ...chosen.map(character => ({
      character, setup: { ...gear(character), items: slots[character] },
      loadouts: setups.find(row => row.character === character)?.loadouts ?? [],
    }))];
  }
  return { chosen, rows, toggle, supplies, preferences };
}
