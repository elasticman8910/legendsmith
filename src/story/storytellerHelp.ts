import { chapterCard, currentScene, pendingBattle, visibleChoices } from "./reader";
import type { Story, SavedStory } from "./schema";
import { travelHint } from "./trips";
import { scenePlace } from "./places";
import { voice } from "./storytellers";

type Row = { name: string; detail: string; button: string; href: string };

// Only the public Battle ahead caption travels with the story here.
export function storytellerHelp(story: Story & { ahead?: { title: string; goal: string } },
  save: SavedStory, openEnds: readonly string[]) {
  const lines = voice(save.storyteller);
  const rows: Row[] = [];
  if (save.finished) return { text: lines.finished, rows };
  if (!save.after && openEnds.includes(save.scene_id)) return { text: lines.open, rows };
  const trip = travelHint(story, save);
  if (trip) {
    const text = lines.away.replace(/\{place\}|\{days\}/g, key => key === "{place}" ? trip.place : trip.days);
    return { text, rows, trip };
  }
  if (save.after) return { text: lines.reading.replace("{place}", () => scenePlace(story, currentScene(story, save))!.name), rows };
  if (chapterCard(story, save)) return { text: lines.chapter, rows };
  if (pendingBattle(story, save) && story.ahead) {
    const { title, goal } = story.ahead;
    if (save.tried !== save.scene_id) {
      const win = goal.charAt(0).toLowerCase() + goal.slice(1);
      return { text: lines.fight.replace(/\{title\}|\{goal\}/g, key => key === "{title}" ? title : win), rows };
    }
    const root = "/story/" + story.id;
    const camp = root + "/camp";
    const settings = camp + "?settings";
    rows.push({ name: "Camp", detail: "Gear, loadouts and training", button: "Open", href: camp });
    const count = save.quests.board.length;
    if (count) rows.push({ name: "A quest", detail: count + " on the board, for XP", button: "See", href: camp + "?tab=quests" });
    if (save.mode === "standard" && !save.mode_changed)
      rows.push({ name: "Easier difficulty", detail: "Your one change", button: "Settings", href: settings });
    if (!save.story_mode)
      rows.push({ name: "Story mode", detail: "Send them, or lower the enemy", button: "Settings", href: settings });
    else rows.push({ name: "Send them", detail: "Hear how it went", button: "Send", href: root + "/send" });
    return { text: lines.stuck.replace("{title}", () => title), rows };
  }
  const line = visibleChoices(story, save).length ? lines.choice : lines.reading;
  return { text: line.replace("{place}", () => currentScene(story, save).place), rows };
}
