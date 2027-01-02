import { legacyGold } from "./trade";
import { repairRoad } from "./road";
import { repairTravel } from "./trips";
import { pieces, repairGear } from "./gear";
import { fillBoard, newDay, type Notice } from "./quests";
import { migrateProgress } from "./progress";
import type { RememberedBattle } from "./playtestBattle";
import type { PartySteps } from "../translate/classTree";
import type { Loadout } from "../engine/core/carriedItems";
import type { EnemyLineup } from "../translate/standaloneParty";
import type { PartyFocus } from "../engine/core/focus";
import { startingMemory } from "./notes";
import { saveSchema, type SavedStory } from "./saveSchema";
import type { Story } from "./schema";
import { readScene, repairStop, fitsStory, pendingBattle, replayParty, resumeReading } from "./reader";

function key(id: string) {
  return `legendsmith:story:${id}`;
}

export async function loadCard(story: Pick<Story, "id">) {
  try {
    const data = saveSchema.safeParse(JSON.parse(localStorage.getItem(key(story.id)) ?? "null")).data;
    if (data?.story_id === story.id) return { finished: data.finished, mode: "mode" in data ? data.mode : "easy" };
  } catch { /* Storage is optional. */ }
  return null;
}

export async function loadStory(story: Story, pool?: Notice[], refill = true): Promise<SavedStory | null> {
  let value: unknown, raw: string | null;
  try {
    raw = localStorage.getItem(key(story.id));
    value = JSON.parse(raw ?? "null");
  } catch { return null; }
  const saved = saveSchema.safeParse(value).data;
  const verified = new Map<string, string[]>();
  if (saved && "mode" in saved) {
    // A redacted scene cannot verify a past opponent locally. Only check ids
    // already in the record. Never request the cast to open a save.
    for (const r of saved.battles) {
      const fight = story.scenes.find(s => s.id === r.scene_id)?.next;
      if (fight?.type !== "battle" || !fight.encounter || fight.encounter.cast) continue;
      const ids = [...r.down, ...r.dead].filter(id => !r.lineup.includes(id) &&
        !fight.encounter!.guests.some(g => g.character === id));
      if (!ids.length) continue;
      const { checkAmbushRecord } = await import("../../app/battle/reveal");
      if (!await checkAmbushRecord(story.id, r.scene_id, ids)) return null;
      verified.set(r.scene_id, [...verified.get(r.scene_id) ?? [], ...ids]);
    }
  }
  const opened = checkStorySave(story, saved, verified, pool, refill);
  if (opened && saved?.schema_version !== "1.19" && pool) await saveStory(opened, raw);
  return opened;
}

// These were the permanent-loss battles before modes replaced the index rules.
const oldDeaths = new Set(["slay-the-brute", "the-rearguard", "the-burning-ford",
  "the-ember-circle", "the-night-riders", "the-proving-ground"]);

export function checkStorySave(story: Story, value: unknown, verified?: Map<string, string[]>, pool?: Notice[], refill = true): SavedStory | null {
  try {
    const result = saveSchema.safeParse(value);
    if (!result.success) return null;
    const data = result.data;
    const gold = data.schema_version === "1.19" ? data.gold : data.schema_version === "1.0" ? 0 : legacyGold(story, data, pool);
    const chapter = story.scenes.find(s => s.id === data.scene_id)?.chapter ?? "";
    const first = newDay(data.story_id,data.updated_at);
    first.quests.chapter = chapter;
    const chat = { schema_version: "1.19" as const, gold, storyteller: "dawn" as const, requests: [] };
    const version = { ...chat, gear: [], mode_changed: false };
    const fresh = { ...version, story_mode: false, resting: [], rest_days: [] };
    const added = { ...first, ...fresh };
    function restore(save: SavedStory) {
      save = repairStop(story, save, verified);
      const entered = new Set<string>();
      if (!fitsStory(story, save, verified, entered)) return null;
      save = repairRoad(story, repairTravel(story, save, entered));
      if (save.tried !== save.scene_id || !pendingBattle(story, { ...save, place: undefined })) delete save.tried;
      save = repairGear({ ...save, resting: save.resting.filter(r => save.party.some(m => m.character === r.character)) });
      const board = save.quests;
      if (!board.board.some(o => o.quest === board.pinned)) delete board.pinned;
      for (const row of [...board.board,...save.quest_log]) if (!pieces.has(row.piece ?? "")) delete row.piece;
      save = resumeReading(story, save);
      return refill && pool ? { ...save, quests: fillBoard(save, readScene(story, save).chapter, pool, story) } : save;
    }
    if (data.schema_version === "1.19") return restore(data);
    if (data.schema_version === "1.18" || data.schema_version === "1.17" || data.schema_version === "1.16" || data.schema_version === "1.15") return restore({ ...data, schema_version: "1.19", gold });
    if (data.schema_version === "1.13" || data.schema_version === "1.14") return restore({ ...data, ...chat });
    if (data.schema_version === "1.11" || data.schema_version === "1.12") return restore({ ...data,
      gear: [], ...chat, mode_changed: data.schema_version === "1.12" && data.mode_changed });
    if (data.schema_version === "1.10") return restore({ ...data, ...fresh });
    if (data.schema_version === "1.9") return restore({ ...data, ...added });
    const upgrade = (old: SavedStory) => restore(migrateProgress(story, old));
    if (data.schema_version === "1.8") return upgrade({ ...data, ...added, progress: [] });
    const records: (Pick<SavedStory["battles"][number], "scene_id" | "outcome"> & { turns?: number | null; lineup?: string[]; fallen?: string[] })[] = data.schema_version === "1.0" ? [] : data.battles;
    const save: SavedStory = {
      ...startingMemory(story), pins: [], attempted_pins: [], bag: [], party: [], setups: [], ...data,
      ...added, progress: [], mode: "easy",
      battles: records.map(record => {
        const next = story.scenes.find(s => s.id === record.scene_id)?.next;
        const permanent = next?.type === "battle" && oldDeaths.has(next.battle ?? "");
        const fallen = record.fallen ?? [];
        return { scene_id: record.scene_id, outcome: record.outcome,
          turns: record.turns ?? null, lineup: record.lineup ?? [],
          down: permanent ? [] : fallen, dead: permanent ? fallen : [] };
      }),
    };
    if ("party" in data) return upgrade(save);
    const route = replayParty(story, save, true);
    if (!route) return null;
    save.party = route.party;
    save.battles = route.battles;
    save.remembered = [...new Set([...save.remembered, ...route.applied])];
    // Restore newly introduced recruit notes without replaying gifts or overwriting edits.
    for (const id of route.applied) {
      const entries = story.scenes.find(scene => scene.id === id)!.remember!;
      for (const entry of entries) {
        if (entry.type !== "set" || entry.note.kind !== "person") continue;
        const note = entry.note;
        if (!entries.some(e => e.type === "recruit" && e.character === note.character_id)) continue;
        if (!save.deleted.includes(note.id) && !save.notes.some(n => n.id === note.id)) {
          save.notes.push({ ...note, history: [], locked: false });
        }
      }
    }
    return upgrade(save);
  } catch {
    return null;
  }
}

export async function saveStory(save: SavedStory, original?: string | null) {
  try {
    // A migration waiting on an ambush check must not overwrite a newer save.
    if (original !== undefined && localStorage.getItem(key(save.story_id)) !== original) return;
    localStorage.setItem(key(save.story_id), JSON.stringify(save));
  } catch {
    // Keep reading in memory when storage is unavailable or full.
  }
}

export async function clearStory(id: string) {
  try {
    localStorage.removeItem(key(id));
  } catch {
    // Restarting in memory must still work.
  }
}

const playtestKey = "legendsmith:playtest:story";

export function readPlaytestStory() {
  try {
    return localStorage.getItem(playtestKey);
  } catch {
    return null;
  }
}

export function writePlaytestStory(raw: string) {
  try {
    localStorage.setItem(playtestKey, raw);
    return true;
  } catch {
    return false;
  }
}

export function removePlaytestStory() {
  try {
    localStorage.removeItem(playtestKey);
    return true;
  } catch {
    return false;
  }
}

// Standalone preferences never share a key or a document with story progress.
export function loadStandaloneLineup(id: string): unknown {
  try {
    const raw = localStorage.getItem(`legendsmith:lineup:${id}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveStandaloneLineup(id: string, chosen: string[], level = 1, focus?: PartyFocus, promotions?: string[], weapons?: Record<string, string>,
  enemy?: EnemyLineup, slots?: Loadout, steps?: PartySteps, beasts?: import("../engine/core/beasts").BeastChoices, mode: SavedStory["mode"] = "standard") {
  try {
    localStorage.setItem(`legendsmith:lineup:${id}`, JSON.stringify({ lineup: chosen, mode, level, focus, promotions, weapons, enemy, slots, steps, beasts }));
  } catch {
    // Storage is optional. Start the battle with the in-memory selection.
  }
}

const reachKey = "legendsmith:reach";

export function loadReach() {
  try {
    return localStorage.getItem(reachKey) !== "off";
  } catch {
    return true;
  }
}

export function saveReach(enabled: boolean) {
  try {
    localStorage.setItem(reachKey, enabled ? "on" : "off");
  } catch {
    // The toggle still works for this battle without browser storage.
  }
}

export function readMotion(): "normal" | "fast" | "off" {
  try {
    const mode = localStorage.getItem("legendsmith:motion");
    return mode === "fast" || mode === "off" ? mode : "normal";
  } catch {
    return "normal";
  }
}

export function saveMotion(mode: ReturnType<typeof readMotion>) {
  try {
    localStorage.setItem("legendsmith:motion", mode);
  } catch {
    // Keep the in-memory choice when storage is unavailable.
  }
}

export function loadPad() {
  try {
    return localStorage.getItem("legendsmith:pad") === "on";
  } catch {
    return false;
  }
}

export function savePad(enabled: boolean) {
  try {
    localStorage.setItem("legendsmith:pad", enabled ? "on" : "off");
  } catch {
    // The pad still works for this battle.
  }
}

const battleKey = "legendsmith:playtest:battle";

export function readPlaytestBattle(): RememberedBattle | null {
  try {
    const raw = localStorage.getItem(battleKey);
    const value = raw && JSON.parse(raw);
    const result = value?.result;
    return result?.mode && Array.isArray(result.down) && Array.isArray(result.dead) ? value : null;
  } catch {
    return null;
  }
}

export function writePlaytestBattle(save: SavedStory, result: RememberedBattle["result"]) {
  try {
    localStorage.setItem(battleKey, JSON.stringify({ story_id: save.story_id, count: save.battles.length, result }));
  } catch {
    // Copying a result is optional. Never interrupt the story.
  }
}

export function removePlaytestBattle() {
  try {
    if (readPlaytestBattle()?.story_id === "playtest") localStorage.removeItem(battleKey);
  } catch {
    // Keep restart and clear available when storage is blocked.
  }
}

export function readView() {
  try {
    return localStorage.getItem("legendsmith:view") === "diamonds" ? "diamonds" : "top";
  } catch {
    return "top";
  }
}

export function saveView(view: ReturnType<typeof readView>) {
  try {
    localStorage.setItem("legendsmith:view", view);
  } catch {
    // A blocked preference store doesn't prevent switching mid-battle.
  }
}

export function readSprites() {
  try {
    return localStorage.getItem("legendsmith:sprites") === "on";
  } catch {
    return false;
  }
}

export function saveSprites(enabled: boolean) {
  try {
    localStorage.setItem("legendsmith:sprites", enabled ? "on" : "off");
  } catch {
    // The in-memory setting still works.
  }
}
