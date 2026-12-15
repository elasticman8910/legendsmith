import { expect, test } from "vitest";
import input from "../data/stories/the_pass_at_dusk.json";
import { stories } from "../src/story/catalog";
import { storySchema } from "../src/story/schema";
import {
  startStory, advance, currentLine, earlierLines, visibleChoices, choose, ending, fitsStory,
} from "../src/story/reader";

const story = stories[0];
const now = "2026-12-15T12:00:00.000Z";

test("the indexed story validates and its text is preserved", () => {
  expect(storySchema.parse(input)).toEqual(input);
  expect(story).toEqual(input);
});

function rejects(change: (draft: typeof story) => void, problem: RegExp) {
  const draft = structuredClone(story);
  change(draft);
  expect(() => storySchema.parse(draft)).toThrow(problem);
}

test("rejects unknown fields and destinations", () => {
  rejects(s => Object.assign(s.scenes[0].lines[0], { extra: 1 }), /expression|unrecognized/i);
  rejects(s => { s.start = "lost"; }, /unknown start/i);
  rejects(s => { s.scenes[0].next = { type: "goto", scene: "lost" }; }, /unknown destination/i);
  rejects(s => {
    const next = s.scenes[0].next;
    if (next.type === "choices") next.choices[0].goto = "lost";
  }, /unknown destination/i);
});

test("validates speaker and expression, including missing and unexpected expressions", () => {
  rejects(s => { s.scenes[0].lines[1].speaker = "unknown"; }, /unknown speaker/i);
  rejects(s => Object.assign(s.scenes[0].lines[1], { expression: "puzzled" }), /expression/i);
  rejects(s => Reflect.deleteProperty(s.scenes[0].lines[1], "expression"), /expression/i);
  rejects(s => Object.assign(s.scenes[0].lines[0], { expression: "sad" }), /expression/i);
});

test("character, scene and choice ids are unique in their respective lists", () => {
  rejects(s => s.characters.push(s.characters[0]), /duplicate character/i);
  rejects(s => s.scenes.push(s.scenes[0]), /duplicate scene/i);
  rejects(s => {
    const next = s.scenes[1].next;
    if (next.type === "choices") next.choices[0].id = "hold";
  }, /duplicate choice/i);
});

test("requires reachable scenes and at least one end", () => {
  rejects(s => s.scenes.push({ ...s.scenes[2], id: "isolated" }), /unreachable scene isolated/i);
  rejects(s => {
    for (const scene of s.scenes) {
      if (scene.next.type === "end") scene.next = { type: "goto", scene: "road" };
    }
  }, /needs an ending/i);
});

test.each([1, 5])("rejects %i choices", count => {
  rejects(s => {
    const next = s.scenes[0].next;
    if (next.type === "choices") {
      next.choices = Array.from({ length: count }, (_, i) => ({ ...next.choices[i % 3], id: String(i) }));
    }
  }, /two choices|four choices/i);
});

test.each([
  { path: ["hold", "wait"], text: "The pass holds." },
  { path: ["hold", "charge"], text: "The pass holds, barely." },
  { path: ["fall_back"], text: "The gate holds. The pass is lost." },
  { path: ["runner"], text: "The garrison rides out." },
])("reads $path to $text without modifying inputs", ({ path, text }) => {
  const original = structuredClone(story);
  let save = startStory(story, now);
  let decisions = 0;
  for (let i = 0; i < 30 && !save.finished; i++) {
    const before = structuredClone(save);
    const line = currentLine(story, save);
    const previous = earlierLines(story, save);
    const options = visibleChoices(story, save);
    expect(ending(story, save)).toBeNull();
    if (options.length) {
      const choice = options.find(c => c.id === path[decisions])!;
      decisions++;
      expect(advance(story, save, now)).toBe(save);
      const next = choose(story, save, choice.id, now);
      expect(earlierLines(story, next)).toEqual([
        { speaker: "char_player", text: choice.text, expression: "neutral" },
      ]);
      expect(save).toEqual(before);
      save = next;
    } else {
      const next = advance(story, save, now);
      if (!visibleChoices(story, next).length) {
        expect(earlierLines(story, next)).toEqual([...previous, line]);
      } else {
        expect(currentLine(story, next)).toEqual(line);
        expect(earlierLines(story, next)).toEqual(previous);
      }
      expect(save).toEqual(before);
      save = next;
    }
    expect(fitsStory(story, save)).toBe(true);
  }
  expect(save.choices.map(c => c.choice_id)).toEqual(path);
  expect(ending(story, save)).toBe(text);
  expect(currentLine(story, save)).toBeNull();
  expect(advance(story, save, now)).toBe(save);
  expect(story).toEqual(original);
});

test("a jump enters the next scene without carrying over earlier lines", () => {
  const draft = structuredClone(story);
  draft.scenes[2].next = { type: "goto", scene: "gate" };
  const save = { ...startStory(draft, now), line_index: 8 };
  const hold = choose(draft, save, "hold", now);
  const wait = choose(draft, { ...hold, line_index: 4 }, "wait", now);
  const gate = advance(draft, { ...wait, line_index: 2 }, now);
  expect(gate).toMatchObject({ scene_id: "gate", line_index: 0 });
  expect(earlierLines(draft, gate)).toEqual([]);
  expect(fitsStory(draft, gate)).toBe(true);
});
