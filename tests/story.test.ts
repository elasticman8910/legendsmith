import { expect, test } from "vitest";
import { prepareBattle } from "../src/translate/prepareBattle";
import { goals } from "../components/battleGoals";
import input from "../data/stories/the_pass_at_dusk.json";
import { stories } from "../src/story/catalog";
import { storySchema } from "../src/story/schema";
import {
  pendingBattle, continueStory, startStory, advance, currentLine, earlierLines, visibleChoices, choose, ending, fitsStory,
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
    s.scenes[1].next = {
      type: "choices",
      choices: [
        { id: "hold", text: "Wait", goto: "hold_victory" },
        { id: "retreat", text: "Run", goto: "hold_defeat" },
      ],
    };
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
  { path: ["hold"], outcome: "victory" as const, text: "The pass holds." },
  { path: ["hold"], outcome: "defeat" as const, text: "The pass is lost. The gate still stands." },
  { path: ["fall_back"], text: "The gate holds. The pass is lost." },
  { path: ["runner"], text: "The garrison rides out." },
])("reads $path to $text without modifying inputs", ({ path, text, outcome }) => {
  const original = structuredClone(story);
  let save = startStory(story, now, "easy");
  let decisions = 0;
  for (let i = 0; i < 30 && !save.finished; i++) {
    const before = structuredClone(save);
    const line = currentLine(story, save);
    const previous = earlierLines(story, save);
    const options = visibleChoices(story, save);
    expect(ending(story, save)).toBeNull();
    if (pendingBattle(story, save)) {
      expect(line).toBeNull();
      expect(outcome).toBeDefined();
      const next = continueStory(story, save, { outcome: outcome!, turns: 8, unit_fates: {} }, now);
      expect(save).toEqual(before);
      expect(next).toMatchObject({ scene_id: "hold_" + outcome, line_index: 0 });
      expect(earlierLines(story, next)).toEqual([]);
      save = next;
    } else if (options.length) {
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
  expect(save.battles).toEqual(outcome ? [{ scene_id: "hold", outcome, turns: 8, down: [], dead: [], lineup: save.party.map(m => m.character) }] : []);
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
  const wait = continueStory(draft, { ...hold, line_index: 6 }, { outcome: "victory", turns: 8, unit_fates: {} }, now);
  const gate = advance(draft, { ...wait, line_index: 2 }, now);
  expect(gate).toMatchObject({ scene_id: "gate", line_index: 0 });
  expect(earlierLines(draft, gate)).toEqual([]);
  expect(fitsStory(draft, gate)).toBe(true);
});

test("1.0 stories still load but cannot declare a battle", () => {
  const legacy = structuredClone(story);
  legacy.scenes = legacy.scenes.filter(s => !s.id.startsWith("hold_victory_"));
  legacy.scenes[1].next = { type: "battle", battle: "hold-the-pass", victory: "hold_victory", defeat: "hold_defeat" };
  delete legacy.bag;
  for (const scene of legacy.scenes) delete scene.picture;
  delete legacy.party;
  legacy.scenes[1].remember = legacy.scenes[1].remember?.filter(e => e.type !== "recruit");
  legacy.schema_version = "1.3";
  expect(storySchema.parse(legacy)).toEqual(legacy);
  for (const scene of legacy.scenes) for (const line of scene.lines) delete line.pin;
  legacy.schema_version = "1.2";
  expect(storySchema.parse(legacy)).toEqual(legacy);
  delete legacy.notes;
  for (const scene of legacy.scenes) {
    delete scene.remember;
    if (scene.next.type === "end") delete scene.next.recap;
  }
  legacy.schema_version = "1.1";
  expect(storySchema.parse(legacy)).toEqual(legacy);
  legacy.schema_version = "1.0";
  expect(() => storySchema.parse(legacy)).toThrow(/version 1.1/);
  legacy.scenes[1].next = { type: "choices", choices: [
    { id: "wait", goto: "hold_victory", text: "Wait" },
    { id: "charge", goto: "hold_defeat", text: "Charge" },
  ] };
  expect(storySchema.parse(legacy)).toEqual(legacy);
});

test("requires an indexed battle and two real exits, both counted for reachability", () => {
  const next = story.scenes[1].next;
  if (next.type !== "battle") throw new Error("Expected Hold the Pass");
  expect(storySchema.parse(story).scenes.filter(s => s.next.type === "end")).toHaveLength(10);
  rejects(s => { s.scenes[1].next = { ...next, battle: "missing" }; }, /unknown battle/i);
  for (const exit of ["victory", "defeat"]) {
    rejects(s => { s.scenes[1].next = { ...next, [exit]: "missing" }; }, /unknown destination/i);
    rejects(s => Reflect.deleteProperty(s.scenes[1].next, exit), new RegExp(exit));
  }
  rejects(s => { s.scenes[1].next = { ...next, victory: next.defeat }; }, /unreachable scene hold_victory/i);
});

function atBattle() {
  const road = { ...startStory(story, now), line_index: 8 };
  const hold = choose(story, road, "hold", now);
  return { ...hold, line_index: 6 };
}

test("battle card replaces the last line only after it is read and cannot advance by tapping", () => {
  const last = { ...atBattle(), line_index: 5 };
  expect(currentLine(story, { ...last, line_index: 3 })?.text).toBe("The first torch rounds the bend.");
  expect(currentLine(story, last)?.text).toBe("Three against that many? Make it four. I can burn a path.");
  expect(pendingBattle(story, last)).toBeNull();
  expect(continueStory(story, last, { outcome: "victory", turns: 8, unit_fates: {} }, now)).toBe(last);
  const card = advance(story, last, now);
  expect(pendingBattle(story, card)?.battle).toBe("hold-the-pass");
  expect(earlierLines(story, card).at(-1)).toEqual(currentLine(story, last));
  expect(currentLine(story, card)).toBeNull();
  expect(visibleChoices(story, card)).toEqual([]);
  expect(advance(story, card, now)).toBe(card);
  expect(fitsStory(story, card)).toBe(true);
});

test("replay requires every battle record to match the route in order, including repeated battles", () => {
  const draft = structuredClone(story);
  draft.scenes[2].next = { type: "battle", battle: "hold-the-pass", victory: "runner", defeat: "gate" };
  const first = continueStory(draft, atBattle(), { outcome: "victory", turns: 8, unit_fates: {} }, now);
  const second = continueStory(draft, { ...first, mode: "easy", line_index: 3 }, { outcome: "defeat", turns: 8, unit_fates: {} }, now);
  expect(fitsStory(draft, second)).toBe(true);
  expect(fitsStory(draft, { ...second, scene_id: "runner" })).toBe(false);
  expect(fitsStory(draft, { ...second, battles: first.battles })).toBe(false);
  expect(fitsStory(draft, { ...second, battles: [...second.battles].reverse() })).toBe(false);
  expect(fitsStory(draft, { ...first, battles: second.battles })).toBe(false);
  expect(fitsStory(draft, { ...first, choices: [] })).toBe(false);
  expect(fitsStory(draft, { ...first, scene_id: "hold_defeat" })).toBe(false);
});

test("the story card uses the indexed battle title and the same prepared goals as standalone play", () => {
  const battle = pendingBattle(story, atBattle())!;
  const prepared = prepareBattle(battle.battle!)!;
  expect(prepared.title).toBe("Hold the Pass");
  expect(prepared.messages).toEqual([]);
  expect(goals(prepared.initialState!, "win")).toBe("survive until the end of turn 8");
  expect(goals(prepared.initialState!, "lose")).toBe("");
  expect(prepareBattle("unknown")).toBeNull();
});
