"use client";

import { createContext } from "react";
import type { Notice } from "../../src/story/quests";

export const QuestPool = createContext<Notice[]>([]);

export function QuestProvider({ pool, children }: { pool: Notice[]; children: React.ReactNode }) {
  return <QuestPool.Provider value={pool}>{children}</QuestPool.Provider>;
}
