import type { RememberedBattle } from "./playtestBattle";
import type { PartySteps } from "../translate/classTree";
import type { Loadout } from "../engine/core/carriedItems";
import type { EnemyLineup } from "../translate/standaloneParty";
import type { PartyFocus } from "../engine/core/focus";
import { startingMemory } from "./notes";
import { saveSchema, type SavedStory } from "./saveSchema";
import type { Story } from "./schema";
import { fitsStory, replayParty } from "./reader";

function key(id: string) {
  return `legendsmith:story:${id}`;
}

export async function loadStory(story: Story): Promise<SavedStory | null> {
  try {
    const raw = localStorage.getItem(key(story.id));
    return raw ? checkStorySave(story, JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

// These were the permanent-loss battles before modes replaced the index rules.
const oldDeaths = new Set(["slay-the-brute", "the-rearguard", "the-burning-ford",
  "the-ember-circle", "the-night-riders", "the-proving-ground"]);

export function checkStorySave(story: Story, value: unknown): SavedStory | null {
  try {
    const result = saveSchema.safeParse(value);
    if (!result.success) return null;
    const data = result.data;
    if (data.schema_version === "1.8") return fitsStory(story, data) ? data : null;
    const records: (Pick<SavedStory["battles"][number], "scene_id" | "outcome"> & { turns?: number | null; lineup?: string[]; fallen?: string[] })[] = data.schema_version === "1.0" ? [] : data.battles;
    const save: SavedStory = {
      ...startingMemory(story), pins: [], attempted_pins: [], bag: [], party: [], setups: [], ...data,
      schema_version: "1.8", mode: "easy",
      battles: records.map(record => {
        const next = story.scenes.find(s => s.id === record.scene_id)?.next;
        const permanent = next?.type === "battle" && oldDeaths.has(next.battle);
        const fallen = record.fallen ?? [];
        return { scene_id: record.scene_id, outcome: record.outcome,
          turns: record.turns ?? null, lineup: record.lineup ?? [],
          down: permanent ? [] : fallen, dead: permanent ? fallen : [] };
      }),
    };
    // Pins snapshot the exact words. Carry Mira's revised lines forward at the same positions.
    if (story.id === "the-pass-at-dusk") {
      for (const pin of save.pins) {
        if (pin.speaker !== "char_mira") continue;
        const old = pin.scene_id === "road" ? "Six of them. Two carry bows." :
          ["hold_victory", "hold_victory_mira"].includes(pin.scene_id) ? "Six of them. I counted right." : null;
        const line = story.scenes.find(s => s.id === pin.scene_id)?.lines[pin.line_index];
        if (pin.text === old && line?.speaker === pin.speaker) pin.text = line.text;
      }
    }
    if ("party" in data) return fitsStory(story, save) ? save : null;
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
    return fitsStory(story, save) ? save : null;
  } catch {
    return null;
  }
}

export async function saveStory(save: SavedStory) {
  try {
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
