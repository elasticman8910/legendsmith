"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { pendingBattle, readScene, resumeReading, startStory } from "../src/story/reader";
import type { SavedStory, Story } from "../src/story/schema";
import { loadStory, saveStory } from "../src/story/storage";
import { QuestPool } from "./camp/QuestPool";
import { roadFight } from "../src/story/road";
import { fallenMembers, fillBoard, settleQuest } from "../src/story/quests";
import StoryStart from "./StoryStart";
import { goals } from "./battleGoals";
import { applyMode } from "../src/translate/mode";
import type { ScreenBattle } from "./screenBattle";

import type { rewards, XP } from "../src/story/progress";
type Results = {
  title: string; outcome: "victory" | "defeat"; paid: (ReturnType<typeof rewards>[number] & { hurt?: boolean })[];
  gold?: number; road?: boolean; quest?: boolean; piece?: string; found?: string; fallen?: ReturnType<typeof settleQuest>["results"]["fallen"];
};

export type Plan = {
  quest?: string; chosen: string[]; shift: number; xp: XP; screen?: ScreenBattle;
};

type Session = {
  story: Story;
  progress: SavedStory;
  update: (next: SavedStory) => void;
  battle?: ScreenBattle;
  results?: Results;
  finishQuest: (id: string, lineup: string[], result: Parameters<typeof settleQuest>[5]) => void;
  finish: (next: SavedStory, paid: Results["paid"]) => void;
  plan?: Plan;
  pick: (plan?: Plan) => void;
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
  const pool = useContext(QuestPool);
  const path = usePathname();
  const router = useRouter();
  const [progress, setProgress] = useState<SavedStory | null>(null);
  const settledFrom = useRef<SavedStory | null>(null);
  const [results, setResults] = useState<Results>();
  const [choosing, setChoosing] = useState(false);
  const [plan, pick] = useState<Plan>();
  const [started, setStarted] = useState(false);
  useEffect(() => {
    let active = true;
    loadStory(story,pool).then(saved => {
      if (!active) return;
      if (story.id !== "playtest" && (!saved || new URLSearchParams(location.search).has("begin"))) {
        setProgress(saved);
        setChoosing(true);
        return;
      }
      if (!saved && location.pathname.endsWith("/storyteller")) router.replace("/story/" + story.id);
      const initial = saved ?? startStory(story, new Date().toISOString());
      setProgress(initial);
      if (!saved || (story.places && !initial.after)) void saveStory(initial);
    });
    return () => { active = false; };
  }, [story,pool,router]);

  useEffect(() => {
    const reader = "/story/" + story.id;
    if (path === reader || path === reader + "/send") setStarted(false);
    if (path === reader || path === reader + "/results") pick(undefined);
    if (path !== reader + "/results") setResults(undefined);
    if (choosing && (path === reader + "/camp" || path === reader + "/results" || path === reader + "/storyteller")) router.replace(reader);
  }, [path, story.id, choosing, router]);

  function update(next: SavedStory) {
    next = resumeReading(story, next);
    if (progress?.finished && !next.finished) {
      if (story.id !== "playtest") return setChoosing(true);
      next = { ...next, mode: progress.mode, storyteller: progress.storyteller };
    }
    const chapter = readScene(story, next).chapter;
    next = { ...next, quests: fillBoard(next, chapter, pool, story) };
    setProgress(next);
    void saveStory(next);
  }

  if (choosing) return <StoryStart title={story.title} begin={(mode, storyteller) => {
    const fresh = startStory(story, new Date().toISOString(), mode, false, storyteller);
    void saveStory(fresh);
    setProgress(fresh);
    setChoosing(false);
    window.history.replaceState(null, "", "/story/" + story.id);
  }} />;
  if (!progress) return <main className="reader" aria-busy="true" />;
  const pending = pendingBattle(story, progress);
  let battle: ScreenBattle | undefined = pending ? battles.find(item => item.id === progress.scene_id) : undefined;
  if (pending && started && !plan?.quest && plan?.screen) battle = plan.screen;
  if (battle?.initialState && progress.mode === "easy") {
    const initialState = applyMode(battle.initialState, "easy");
    const { objectives } = initialState;
    initialState.objectives = { ...objectives, lose: objectives.lose.filter(g => g.type !== "unit_dies" || g.target_id !== "hero") };
    battle = { ...battle, initialState, goalText: battle.goalText && { ...battle.goalText, lose: goals(initialState, "lose") } };
  }
  function startBattle(value: boolean) {
    setStarted(value);
    if (value && pending && progress && progress.tried !== progress.scene_id) {
      update({ ...progress, tried: progress.scene_id, updated_at: new Date().toISOString() });
    }
  }
  function finish(next: SavedStory, paid: Results["paid"]) {
    const record = next.battles.at(-1);
    if (!progress || !battle || !record || next === progress) return;
    update(next);
    setStarted(false);
    const reader = "/story/" + story.id;
    if (paid.length || record.told) {
      const fallen = record.told ? fallenMembers(story, progress, record.dead, battle.initialState?.fixedLevel ?? 1) : undefined;
      setResults({ title: battle.title, outcome: record.outcome, paid, fallen, gold: next.gold - progress.gold });
      if (started || record.told) router.replace(reader + "/results");
      else router.push(reader + "/results");
    } else if (started) router.replace(reader);
  }
  function finishQuest(id: string, lineup: string[], result: Parameters<typeof settleQuest>[5]) {
    if (!progress || progress === settledFrom.current) return;
    const road = !!roadFight(progress,id);
    if (!road && !progress.quests.board.some(o => o.quest === id)) return;
    const settled = settleQuest(story, progress, pool, id, lineup, result, new Date().toISOString());
    settledFrom.current = progress;
    update(settled.next);
    const reader = "/story/" + story.id;
    if (settled.reset) return router.replace(reader + (road ? "/camp?place" : "/camp?tab=quests"));
    setResults({ ...settled.results, road });
    router.replace(reader + (road ? "/results?road=1" : "/results?quest=1"));
  }
  return (
    <Context.Provider value={{ story, progress, update, plan, pick, battle, results, finish, finishQuest, started, setStarted: startBattle }}>
      {children}
    </Context.Provider>
  );
}
