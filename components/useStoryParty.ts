import { changeWeapon, equip, wearer } from "../src/story/gear";
import type { GearEditor } from "./camp/Gear";
import { available } from "../src/story/telling";
import { train, canPromote } from "../src/story/progress";
import { dress, fillGear, editSetup, saveSlots } from "../src/story/loadouts";
import type { LoadoutEditor } from "./camp/Loadouts";
import { useState } from "react";
import { assign, remaining, slotsFor, type Loadout } from "../src/engine/core/carriedItems";
import { defaultLineup, mandatory, toggleMember, validLineup } from "../src/story/party";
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
  equipment: GearEditor;
  loadouts: LoadoutEditor;
  training: ReturnType<typeof memberChoices>["training"];
  eligible: boolean;
  xp: number;
  level: number; editor: FocusEditor; choice: PromotionChoice; tree: TreeEditor; beast: BeastEditor; supplies: Supplies;
};

export function useStoryParty(story: Story, save: SavedStory, battle: BattleInstruction, level: number, picked?: string[]) {
  const { party, bag } = save;
  const allowed = available(party, battle, save.resting);
  const [chosen, select] = useState(() => picked && validLineup(allowed, battle, picked) ? picked :
    defaultLineup(available(party, battle, save.resting, true), battle));
  const [progress, setProgress] = useState(save.progress);
  const [setups, edit] = useState(save.setups);
  const gear = (id: string) => setups.find(row => row.character === id)?.setup;
  const [slots, setSlots] = useState(() => handOut(bag, chosen.map(id => ({ id, setup: gear(id) }))));
  function toggle(id: string) {
    const next = toggleMember(allowed, battle, chosen, id);
    const desired = { ...slots };
    const previous = gear(id)?.items;
    if (!chosen.includes(id) && previous) desired[id] = previous;
    setSlots(slotsFor(bag, next, { slots: desired }));
    select(next);
  }

  const { rows, supplies } = storyRows(story, { ...save, progress }, level, setups, slots, (next, deal, trained) => {
    if (trained) setProgress(trained);
    edit(next);
    if (deal) setSlots(deal);
  }, battle);
  return { chosen, progress, rows, toggle, supplies, preferences: () => saveSlots(setups, slots) };
}

export function storyRows(story: Story, save: SavedStory, level: number | undefined, setups: SavedStory["setups"],
  slots: Loadout, edit: (rows: SavedStory["setups"], deal?: Loadout, trained?: SavedStory["progress"]) => void, battle?: BattleInstruction) {
  const { party, bag } = save;
  const names = Object.fromEntries(party.map(member => [member.character, memberName(story, member)]));
  const supplies: Supplies = {
    slots, left: remaining(bag, slots),
    choose: (id, index, item) => edit(setups, assign(bag, slots, id, index, item)),
  };
  const rows = party.map(member => {
    const id = member.character;
    const choices = memberChoices(fieldMember(member, setups, save.progress), level ?? 1);
    const { ref, training, focus, promotion, weapon, steps, beasts } = choices;
    const role = classes.get(ref)!;
    const held = promotionWeapon(ref, promotion, weapon);
    const mounted = !!promotion?.mount || beasts[ref] === "horse";
    const move = equippedMove(classMove(ref, promotion), held, loadout(role.equipment, promotion, weapon)) + Number(mounted);
    const range = mounted && weapon === "daggers" ? 2 : held.range;
    const rest = save.resting.find(r => r.character === id);
    const locked = !!battle && mandatory(member, battle);
    const unavailable = !!battle && !!rest && !available(party,battle,save.resting).includes(member);
    const suffix = member.protagonist && locked ? " · always comes" : locked ? " · must come" : "";
    const company = { ...save, setups };
    function change(patch: Setup, deal?: Loadout) {
      const next = editSetup(setups,id,patch);
      edit(changeWeapon({ ...company, setups: next },id,weapon), deal);
    }
    const className = promotion?.name ?? role.name;
    const sheet: StorySheet = {
      equipment: { company, edit,  names, user: wearer(company,id), gear: choices.gear,
        put: (slot,key,from,plain) => edit(equip(company,id,slot,key,from,plain)) },
      level: choices.level, training, eligible: canPromote(choices), supplies,
      xp: save.progress.find(p => p.character === id)!.xp,
      loadouts: {
        kit: { id, role: className, weapon, weapons: classWeapons(ref, promotion), bag, slots, names },
        places: setups.find(row => row.character === id)?.loadouts ?? [],
        store: places => edit(editSetup(setups, id, {}, places)),
        equip: (deal, key, plan) => edit(dress(company,id,key,plan),deal),
        fill: (deal, missing) => edit(fillGear(company,id,missing),deal),
      },
      editor: { focus, trained: !!save.battles.length, change: stats => edit(setups, undefined, train(save, id, stats)) },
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
    return { ...member, id, unit: ref, name: names[id], className, held, locked: locked || unavailable, sheet, rest, unavailable,
      detail: className + " · Lv " + choices.level + " · Move " + move + " · Range " + range + suffix + (rest ? " · Resting" : "") };
  });

  return { rows, supplies };
}
