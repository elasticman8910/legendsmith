"use client";

import { useEffect, useState } from "react";
import { assign, remaining, slotsFor } from "../src/engine/core/carriedItems";
import { classes } from "../src/story/lineupBattle";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import {
  enemyFor, enemyLimit, enemyTraining, focusForParty, candidates, defaultTicks, fieldLineup, preferencesFor, togglePick,
} from "../src/translate/standaloneParty";
import { beastsFor } from "../src/translate/beastChoice";
import { changedWeapons, changePromotion, eligiblePromotions, savedSteps, weaponsFor, type WeaponChoices } from "../src/translate/promotions";
import { shuffleEnemy } from "./LabPanels";
import FormationScreen from "./FormationScreen";
import { PrepareView } from "./Prepare";
import type { ScreenBattle } from "./screenBattle";

const rows = candidates.map(id => {
  const { name, stats } = classes.get(id)!;
  return { id, name, unit: id, detail: `Move ${stats.move} · Range ${stats.range}` };
});

type Props = { id: string; screen: ScreenBattle; max: number };

export default function StandalonePrepare({ id, screen, max }: Props) {
  const initial = screen.initialState!;
  const [enemy, setEnemy] = useState(() => enemyFor(initial, 1));
  const [chosen, setChosen] = useState(() => defaultTicks(initial));
  const stash = initial.stash;
  const [slots, setSlots] = useState(() => slotsFor(stash ?? [], chosen));
  const [level, setLevel] = useState(initial.fixedLevel ?? 1);
  // Train reserves too, so swapping a unit in never needs to reapply a removed promotion.
  const [defaults] = useState(() => initial.fixedLevel && initial.fixedLevel >= 10
    ? enemyTraining(initial.fixedLevel, candidates) : undefined);
  const [focus, setFocus] = useState(() => defaults?.focus ?? focusForParty());
  const [promotions, setPromotions] = useState<string[]>(defaults?.promotions ?? []);
  const [weapons, setWeapons] = useState<WeaponChoices>(defaults?.weapons ?? {});
  const [beasts, setBeasts] = useState(() => beastsFor(null, []));
  const [steps, setSteps] = useState(() => savedSteps(null, []));
  function changePromotions(next: string[], saved: unknown = { weapons: changedWeapons(promotions, next, weapons), steps, beasts }) {
    setBeasts(beastsFor(saved, next));
    setSteps(savedSteps(saved, next));
    setPromotions(next);
    setWeapons(weaponsFor(saved, next));
  }
  const [forming, setForming] = useState(false);

  useEffect(() => {
    const stored = loadStandaloneLineup(id);
    if (defaults && stored === null) return;
    const saved = preferencesFor(initial, max, stored);
    const savedFocus = focusForParty(stored);
    setEnemy(enemyFor(initial, saved.level, stored));
    setFocus(savedFocus);
    changePromotions(eligiblePromotions(stored, saved.level, savedFocus, initial), stored);
    setChosen(saved.chosen);
    setSlots(slotsFor(initial.stash ?? [], saved.chosen, stored));
    setLevel(saved.level);
  }, [id, initial, max, defaults]);

  if (forming) {
    const selection = initial.fixedLevel ? undefined : enemy;
    const withLineup = (state: typeof initial) => fieldLineup(state, max, chosen, level, focus, promotions, weapons, selection, slots, steps, beasts);
    return <FormationScreen {...screen} initialState={withLineup(initial)} afterReveal={withLineup}
      onStart={() => saveStandaloneLineup(id, chosen, level, focus, promotions, weapons, selection, stash && slots, steps, beasts)} />;
  }
  return <PrepareView screen={screen} rows={rows} bag={initial.bag} chosen={chosen} max={max}
    levelChoice={{
      supplies: stash && {
        slots, left: remaining(stash, slots),
        choose: (id, index, item) => setSlots(assign(stash, slots, id, index, item)),
      },
      enemy: {
        ...enemy, max: enemyLimit, level,
        toggle: id => {
          const chosen = togglePick(enemy.chosen, id, enemyLimit);
          setEnemy({ chosen, ...enemyTraining(level, chosen, enemy) });
        },
        reset: () => setEnemy(enemyFor(initial, level)),
        shuffle: () => setEnemy(shuffleEnemy(enemy, Math.random, level)),
        chooseWeapon: (id, weapon) => setEnemy({ ...enemy, weapons: { ...enemy.weapons, [id]: weapon } }),
        tree: { steps: enemy.steps, change: steps => setEnemy({ ...enemy, steps }) },
        beast: id => ({ selected: enemy.beasts[id], choose: kind =>
          setEnemy({ ...enemy, beasts: { ...enemy.beasts, [id]: kind } }) }),
        togglePromotion(id, key) {
          const promotions = changePromotion(enemy.promotions, id, key);
          const weapons = changedWeapons(enemy.promotions, promotions, enemy.weapons);
          setEnemy({ ...enemy, ...enemyTraining(level, enemy.chosen, { ...enemy, promotions, weapons }) });
        },
      },
      level, focus, beast: id => ({ selected: beasts[id], choose: kind => setBeasts({ ...beasts, [id]: kind }) }), tree: { steps, change: setSteps },
      promotions, weapons, chooseWeapon: (id, weapon) => setWeapons({ ...weapons, [id]: weapon }),
      togglePromotion(unit, key) {
        const next = changePromotion(promotions, unit, key);
        changePromotions(eligiblePromotions({ promotions: next }, level, focus, initial));
      },
      setLevel(value) {
        changePromotions(eligiblePromotions({ promotions }, value, focus, initial));
        const next = enemyFor(initial, value, { enemy });
        setEnemy({ ...next, weapons: changedWeapons(enemy.promotions, next.promotions, enemy.weapons) });
        setLevel(value);
      },
      chooseFocus(unit, stats) {
        const next = { ...focus, [unit]: stats };
        changePromotions(eligiblePromotions({ promotions }, level, next, initial));
        setFocus(next);
      },
    }}
    toggle={id => {
      const next = togglePick(chosen, id, max);
      setChosen(next);
      if (stash) setSlots(slotsFor(stash, next, { slots }));
    }} start={() => setForming(true)} />;
}
