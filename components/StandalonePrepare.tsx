"use client";

import { useEffect, useMemo, useState } from "react";
import { applyMode } from "../src/translate/mode";
import { assign, remaining, slotsFor } from "../src/engine/core/carriedItems";
import { classes } from "../src/story/lineupBattle";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import {
  enemyFor, enemyLimit, enemyTraining, focusForParty, candidates, defaultTicks, fieldLineup, preferencesFor, practicePreferences, togglePick,
} from "../src/translate/standaloneParty";
import { scaledBattle } from "../src/translate/fixedBattle";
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

export default function StandalonePrepare({ id, screen, max: defaultSize }: Props) {
  const initial = screen.initialState!;
  const [max, setMax] = useState(defaultSize);
  const [enemy, setEnemy] = useState(() => enemyFor(initial, 1));
  const [chosen, setChosen] = useState(() => defaultTicks(initial));
  const stash = initial.stash;
  const [slots, setSlots] = useState(() => slotsFor(stash ?? [], chosen));
  const [mode, setMode] = useState<"easy" | "standard">("standard");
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
  const current = useMemo(() => screen.scaled
    ? scaledBattle(screen.scaled, level, max) : initial, [screen.scaled, level, max, initial]);
  const [forming, setForming] = useState(false);

  useEffect(() => {
    const raw = loadStandaloneLineup(id);
    setMode(raw && typeof raw === "object" && "mode" in raw && raw.mode === "easy" ? "easy" : "standard");
    const practice = initial.fixedLevel ? practicePreferences(initial, defaultSize, raw) : null;
    const stored = practice ? practice.saved : raw;
    if (practice && !stored) return;
    const saved = practice ?? preferencesFor(initial, defaultSize, stored);
    if (practice) setMax(practice.size);
    const savedFocus = focusForParty(stored);
    setEnemy(enemyFor(initial, saved.level, stored));
    setFocus(savedFocus);
    const classes = practice && !Array.isArray(practice.saved?.promotions) ? { promotions: candidates } : stored;
    changePromotions(eligiblePromotions(classes, saved.level, savedFocus, initial), stored);
    setChosen(saved.chosen);
    setSlots(slotsFor(initial.stash ?? [], saved.chosen, stored));
    setLevel(saved.level);
  }, [id, initial, defaultSize]);

  if (!current) return <main className="prepare">No free square for a beast.</main>;
  const selection = initial.fixedLevel ? undefined : enemy;
  const lineup = fieldLineup(current, max, chosen, level, focus, promotions, weapons, selection, slots, steps, beasts);
  if (forming) {
    return <FormationScreen {...screen} initialState={lineup && applyMode(lineup, mode)} size={max}
      onStart={() => saveStandaloneLineup(id, chosen, level, focus, promotions, weapons, selection ?? { size: max }, stash && slots, steps, beasts, mode)} />;
  }
  return <PrepareView screen={{ ...screen, initialState: current }} guests={current.units.filter(u => u.guest).map(u => u.id)} rows={rows} bag={initial.bag} chosen={chosen} max={max}
    levelChoice={{ mode, setMode, opponents: lineup?.units.filter(u => u.faction === "enemy" && !u.companion),
      setSize: screen.scaled ? size => {
        setMax(size);
        if (chosen.length <= size) return;
        const next = chosen.slice(0, size);
        setChosen(next);
        if (stash) setSlots(slotsFor(stash, next, { slots }));
      } : undefined,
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
        const paths = screen.scaled && level < 10 && value >= 10 ? candidates : promotions;
        changePromotions(eligiblePromotions({ promotions: paths }, value, focus, initial));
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
