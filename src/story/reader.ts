import type { SavedStory, Story, StoryLine } from "./schema";

export function startStory(story: Story, now: string): SavedStory {
  return {
    schema_version: "1.0", story_id: story.id, scene_id: story.start,
    line_index: 0, choices: [], finished: false, updated_at: now,
  };
}

export function currentScene(story: Story, save: SavedStory) {
  return story.scenes.find(scene => scene.id === save.scene_id)!;
}

// One past the last line denotes a choice prompt or an end card.
export function currentLine(story: Story, save: SavedStory): StoryLine | null {
  if (save.finished) return null;
  const { lines } = currentScene(story, save);
  return lines[save.line_index] ?? lines.at(-1)!;
}

export function earlierLines(story: Story, save: SavedStory): StoryLine[] {
  const { lines } = currentScene(story, save);
  const count = save.finished ? lines.length : Math.min(save.line_index, lines.length - 1);
  const history = lines.slice(0, count);
  const last = save.choices.at(-1);
  if (last) {
    const next = story.scenes.find(scene => scene.id === last.scene_id)?.next;
    if (next?.type === "choices") {
      const choice = next.choices.find(option => option.id === last.choice_id);
      if (choice?.goto === save.scene_id) {
        history.unshift({ speaker: "char_player", expression: "neutral", text: choice.text });
      }
    }
  }
  return history;
}

export function visibleChoices(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return next.type === "choices" && save.line_index === lines.length ? next.choices : [];
}

export function ending(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  return save.finished && next.type === "end" ? next.ending : null;
}

export function advance(story: Story, save: SavedStory, now: string): SavedStory {
  const { lines, next } = currentScene(story, save);
  if (save.line_index >= lines.length) return save;
  const index = save.line_index + 1;
  if (index === lines.length && next.type === "goto") {
    return { ...save, scene_id: next.scene, line_index: 0, updated_at: now };
  }
  return {
    ...save, line_index: index, updated_at: now,
    finished: index === lines.length && next.type === "end",
  };
}

export function choose(story: Story, save: SavedStory, id: string, now: string): SavedStory {
  const choice = visibleChoices(story, save).find(option => option.id === id);
  if (!choice) return save;
  return {
    ...save, scene_id: choice.goto, line_index: 0, updated_at: now,
    choices: [...save.choices, { scene_id: save.scene_id, choice_id: id }],
  };
}

// Replay only scene transitions. Bound automatic jumps in case a story contains a loop.
export function fitsStory(story: Story, save: SavedStory) {
  if (save.story_id !== story.id) return false;
  let id = story.start;
  function followJumpsTo(target: string) {
    const visited = new Set<string>();
    while (id !== target) {
      const next = story.scenes.find(scene => scene.id === id)?.next;
      if (next?.type !== "goto" || visited.has(id)) return false;
      visited.add(id);
      id = next.scene;
    }
    return true;
  }
  for (const selection of save.choices) {
    if (!followJumpsTo(selection.scene_id)) return false;
    const next = story.scenes.find(scene => scene.id === id)?.next;
    if (next?.type !== "choices") return false;
    const choice = next.choices.find(option => option.id === selection.choice_id);
    if (!choice) return false;
    id = choice.goto;
  }
  if (!followJumpsTo(save.scene_id)) return false;
  const { lines, next } = currentScene(story, save);
  if (save.line_index < lines.length) return !save.finished;
  if (save.line_index !== lines.length) return false;
  return save.finished ? next.type === "end" : next.type === "choices";
}
