"use client";

import { useEffect, useState } from "react";
import { classes } from "../src/story/lineupBattle";
import { loadStandaloneLineup, saveStandaloneLineup } from "../src/story/storage";
import {
  allocationsFor, candidates, changePartyLevel, defaultTicks, fieldLineup, preferencesFor, togglePick,
} from "../src/translate/standaloneParty";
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
  const [chosen, setChosen] = useState(() => defaultTicks(initial));
  const [level, setLevel] = useState(1);
  const [allocations, setAllocations] = useState(() => allocationsFor(1));
  const [forming, setForming] = useState(false);

  useEffect(() => {
    const stored = loadStandaloneLineup(id);
    const saved = preferencesFor(initial, max, stored);
    setAllocations(allocationsFor(saved.level, stored));
    setChosen(saved.chosen);
    setLevel(saved.level);
  }, [id, initial, max]);

  if (forming) {
    const withLineup = (state: typeof initial) => fieldLineup(state, max, chosen, level, allocations);
    return <FormationScreen {...screen} initialState={withLineup(initial)} afterReveal={withLineup}
      onStart={() => saveStandaloneLineup(id, chosen, level, allocations)} />;
  }
  return <PrepareView screen={screen} rows={rows} bag={initial.bag} chosen={chosen} max={max}
    levelChoice={{
      level, allocations,
      setLevel(next) {
        setAllocations(current => changePartyLevel(current, level, next));
        setLevel(next);
      },
      train(unit, points) {
        setAllocations(current => ({ ...current, [unit]: points }));
      },
    }}
    toggle={id => setChosen(current => togglePick(current, id, max))} start={() => setForming(true)} />;
}
