import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import DialogueBox from "../components/DialogueBox";
import input from "../data/stories/the_pass_at_dusk.json";
import { advance, choose, currentLine, startStory } from "../src/story/reader";
import { storySchema } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";

const story = storySchema.parse(input);

test("The Pass at Dusk uses the three backgrounds on the intended scenes", () => {
  expect(story.schema_version).toBe("1.11");
  expect(Object.fromEntries(story.scenes.map(s => [s.id, s.picture]))).toEqual({
    road: "pass_dusk", hold: "pass_dusk", hold_victory: "pass_dusk",
    hold_victory_aldric: "pass_dusk", hold_victory_mira: "pass_dusk", hold_victory_player: "pass_dusk",
    hold_victory_aldric_dead: "pass_dusk", hold_victory_mira_dead: "pass_dusk", hold_victory_tobin_dead: "pass_dusk",
    runner: "pass_night", gate: "gate_night", hold_defeat: "gate_night",
  });
});

test("a save partway through the original 1.8 story opens on the same line", () => {
  const original = storySchema.parse({
    ...input, schema_version: "1.8", scenes: input.scenes.map(({ picture, ...scene }) => scene),
  });
  const now = "2026-12-15T12:00:00.000Z";
  let save = startStory(original, now);
  for (const line of original.scenes[0].lines) {
    expect(currentLine(original, save)).toEqual(line);
    save = advance(original, save, now);
  }
  save = advance(original, choose(original, save, "hold", now), now);
  expect(save).toMatchObject({ scene_id: "hold", line_index: 1 });
  const reopened = checkStorySave(story, JSON.parse(JSON.stringify(save)));
  expect(reopened).toEqual(save);
  expect(currentLine(story, reopened!)).toEqual(currentLine(original, save));
});

test("the dialogue hint appears only for a tap that advances the line", () => {
  const line = story.scenes[0].lines[0];
  const render = (more: boolean, onNext?: () => void) => renderToStaticMarkup(
    <DialogueBox storyId={story.id} line={line} more={more} onNext={onNext} />
  );
  expect(render(true, () => {})).toContain("Tap to go on");
  expect(render(false)).not.toContain("Tap to go on");
  expect(render(true)).not.toContain("Tap to go on");
});
