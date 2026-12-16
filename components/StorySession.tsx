"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { pendingBattle, startStory } from "../src/story/reader";
import type { SavedStory, Story } from "../src/story/schema";
import { loadStory, saveStory } from "../src/story/storage";
import type { PreparedBattle } from "../src/translate/prepareBattle";

type Session = {
  story: Story;
  progress: SavedStory;
  update: (next: SavedStory) => void;
  battle?: PreparedBattle;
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
  battles: (PreparedBattle & { id: string })[];
  children: React.ReactNode;
}) {
  const [progress, setProgress] = useState<SavedStory | null>(null);
  const [started, setStarted] = useState(false);
  useEffect(() => {
    let active = true;
    loadStory(story).then(saved => {
      if (!active) return;
      const initial = saved ?? startStory(story, new Date().toISOString());
      setProgress(initial);
      if (!saved) void saveStory(initial);
    });
    return () => { active = false; };
  }, [story]);

  function update(next: SavedStory) {
    setProgress(next);
    void saveStory(next);
  }

  if (!progress) return <main className="reader" aria-busy="true" />;
  const pending = pendingBattle(story, progress);
  const battle = pending ? battles.find(item => item.id === progress.scene_id) : undefined;
  return (
    <Context.Provider value={{ story, progress, update, battle, started, setStarted }}>
      {children}
    </Context.Provider>
  );
}
