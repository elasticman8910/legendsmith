"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { pendingBattle, startStory } from "../src/story/reader";
import type { SavedStory, Story } from "../src/story/schema";
import { loadStory, saveStory } from "../src/story/storage";
import StoryStart from "./StoryStart";
import { goals } from "./battleGoals";
import { applyMode } from "../src/translate/mode";
import type { ScreenBattle } from "./screenBattle";

type Session = {
  story: Story;
  progress: SavedStory;
  update: (next: SavedStory) => void;
  battle?: ScreenBattle;
  campLevel: number;
  started: boolean;
  setStarted: (started: boolean) => void;
};

const Context = createContext<Session | null>(null);

export function useStory() {
  const session = useContext(Context);
  if (!session) throw new Error("Story session is missing.");
  return session;
}

// The shared layout survives navigation between the reader and its battle.
// Only the story position persists through a full reload.
export function StorySession({ story, battles, children }: {
  story: Story;
  battles: (ScreenBattle & { id: string })[];
  children: React.ReactNode;
}) {
  const path = usePathname();
  const router = useRouter();
  const [progress, setProgress] = useState<SavedStory | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    let active = true;
    loadStory(story).then(saved => {
      if (!active) return;
      if (story.id !== "playtest" && (!saved || new URLSearchParams(location.search).has("begin"))) {
        setChoosing(true);
        return;
      }
      const initial = saved ?? startStory(story, new Date().toISOString());
      setProgress(initial);
      if (!saved) void saveStory(initial);
    });
    return () => { active = false; };
  }, [story]);

  useEffect(() => {
    const reader = "/story/" + story.id;
    if (path === reader) setStarted(false);
    if (choosing && path === reader + "/camp") router.replace(reader);
  }, [path, story.id, choosing, router]);

  function update(next: SavedStory) {
    if (progress?.finished && !next.finished) {
      if (story.id !== "playtest") return setChoosing(true);
      next = { ...next, mode: progress.mode };
    }
    setProgress(next);
    void saveStory(next);
  }

  if (choosing) return <StoryStart title={story.title} begin={mode => {
    const fresh = startStory(story, new Date().toISOString(), mode);
    void saveStory(fresh);
    setProgress(fresh);
    setChoosing(false);
    window.history.replaceState(null, "", "/story/" + story.id);
  }} />;
  if (!progress) return <main className="reader" aria-busy="true" />;
  const pending = pendingBattle(story, progress);
  let battle = pending ? battles.find(item => item.id === progress.scene_id) : undefined;
  if (battle?.initialState && progress.mode === "easy") {
    const initialState = applyMode(battle.initialState, "easy");
    const { objectives } = initialState;
    initialState.objectives = { ...objectives, lose: objectives.lose.filter(g => g.type !== "unit_dies" || g.target_id !== "hero") };
    battle = { ...battle, initialState, goalText: battle.goalText && { ...battle.goalText, lose: goals(initialState, "lose") } };
  }
  const previous = progress.battles.at(-1)?.scene_id;
  const campLevel = battle?.initialState?.fixedLevel
    ?? battles.find(b => b.id === previous)?.initialState?.fixedLevel
    ?? battles[0]?.initialState?.fixedLevel ?? 1;
  return (
    <Context.Provider value={{ story, progress, update, battle, campLevel, started, setStarted }}>
      {children}
    </Context.Provider>
  );
}
