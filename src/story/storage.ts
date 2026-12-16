import { startingMemory } from "./notes";
import { saveSchema, type SavedStory } from "./saveSchema";
import type { Story } from "./schema";
import { fitsStory } from "./reader";

function key(id: string) {
  return `legendsmith:story:${id}`;
}

export async function loadStory(story: Story): Promise<SavedStory | null> {
  try {
    const raw = localStorage.getItem(key(story.id));
    if (!raw) return null;
    const result = saveSchema.safeParse(JSON.parse(raw));
    if (!result.success) return null;
    const data = result.data;
    let save: SavedStory;
    if (data.schema_version === "1.5") save = data;
    else if (data.schema_version === "1.4") save = { ...data, schema_version: "1.5", bag: [] };
    else {
      const battles = data.schema_version === "1.0" ? [] : data.battles;
      save = {
        ...startingMemory(story), pins: [], attempted_pins: [], ...data, schema_version: "1.5", bag: [],
        battles: battles.map(record => ({ ...record, turns: null, fallen: [] })),
      };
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
