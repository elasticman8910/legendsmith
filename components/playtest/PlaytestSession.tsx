"use client";

import { createContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { StorySession } from "../StorySession";
import TestTools from "./TestTools";
import { restore, type State } from "./session";

type Replacement = { raw: string; checked: NonNullable<State["checked"]> };
export const ReplacePlaytest = createContext<((next: Replacement) => void) | null>(null);
export const OpenEnds = createContext<string[] | null>(null);

export default function PlaytestSession({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const [state, setState] = useState<State>();
  useEffect(() => {
    let active = true;
    restore().then(value => { if (active) setState(value); });
    return () => { active = false; };
  }, []);
  if (!state) return <main aria-busy="true">Checking playtest story…</main>;
  if (path === "/story/playtest/tools" || !state.checked) {
    return <TestTools state={state} update={setState} />;
  }
  const { story, battles, openEnds } = state.checked;
  return (
    <OpenEnds.Provider value={openEnds}>
      <ReplacePlaytest.Provider value={setState}>
        <StorySession story={story} battles={battles}>{children}</StorySession>
      </ReplacePlaytest.Provider>
    </OpenEnds.Provider>
  );
}
