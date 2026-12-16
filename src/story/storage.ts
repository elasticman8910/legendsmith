import { saveSchema, type SavedStory, type Story } from "./schema";
import { fitsStory } from "./reader";

function key(id: string) {
  return `legendsmith:story:${id}`;
}

export async function loadStory(story: Story): Promise<SavedStory | null> {
  try {
    const raw = localStorage.getItem(key(story.id));
    if (!raw) return null;
    const result = saveSchema.safeParse(JSON.parse(raw));
    return result.success && fitsStory(story, result.data) ? result.data : null;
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
