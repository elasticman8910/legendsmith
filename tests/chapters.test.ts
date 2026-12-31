import { expect, test } from "vitest";
import { POST } from "../app/api/playtest/route";
import { notices } from "../app/story/questCatalog";
import { editRecap } from "../src/story/notes";
import { displayedPosition, storyChapters } from "../src/story/pins";
import { turnText, withOpenEnds } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { startLevel } from "../src/story/progress";
import { fillBoard, settleQuest } from "../src/story/quests";
import { sceneDestination } from "../src/story/reactions";
import {
  advance, chapterCard, choose, continueStory, currentLine, earlierLines, fitsStory, nextChapter,
  pendingBattle, resumeReading, startStory, visibleChoices,
} from "../src/story/reader";
import { storySchema, type SavedStory, type Story } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { storytellerHelp } from "../src/story/storytellerHelp";
import { storytellers } from "../src/story/storytellers";
import raw from "./fixtures/chapters.json";
import ridge from "./fixtures/ridge.json";

const story = storySchema.parse(raw);
const now = "2026-01-01T00:00:00Z";
const first = startStory(story, now);
const read = (save: SavedStory) => advance(story, save, now);
const jump = (id: string) => jumpToScene(story, id, now)!;
const card = read(read(jump("bell")));

function cross(choice = "wait", killed = false, source = story) {
  const gate = advance(source, startStory(source, now), now);
  const pass = choose(source, gate, choice, now);
  return continueStory(source, advance(source, pass, now), {
    outcome: "victory", turns: 8, unit_fates: { hesta: killed ? "dead" : "standing" },
  }, now);
}

function questDeath(save: SavedStory) {
  const quests = fillBoard(save, save.quests.chapter, notices);
  return settleQuest(story, { ...save, quests }, notices, quests.board[0].quest, ["hesta"],
    { outcome: "victory", unit_fates: { hesta: "dead" }, items_used: [] }, now).next;
}

test("1.10 inherits encounter, talk and battle rules", () => {
  expect(storySchema.parse({ ...ridge, schema_version: "1.10" }).scenes[0].next).toEqual(storySchema.parse(ridge).scenes[0].next);
  expect(storySchema.safeParse({ ...ridge, schema_version: "1.10", party: [] }).success).toBe(false);
});

function replacing(id: string, next: unknown) {
  return { ...raw, scenes: raw.scenes.map(s => s.id === id ? { ...s, next } : s) };
}

test.each(["goto", "chapter_end"])("%s lists validate every condition and target", type => {
  const recap = type === "chapter_end" ? { recap: raw.scenes[6].next.recap } : {};
  const check = (scene: unknown) => storySchema.safeParse(replacing(type === "goto" ? "trail" : "bell", { type, ...recap, scene }));
  const fallback = { goto: "council" };
  for (const key of ["if_dead", "if_absent"]) {
    expect(check([{ ...fallback, [key]: "nobody" }, fallback]).error?.message).toMatch(/Unknown character/);
    expect(check([{ ...fallback, [key]: "hero" }, fallback]).error?.message).toMatch(/protagonist/);
  }
  expect(check([{ ...fallback, if_chose: "gone" }, fallback]).error?.message).toMatch(/Unknown choice/);
  expect(check([{ goto: "lost", if_dead: "hesta" }, fallback]).error?.message).toMatch(/Unknown destination/);
  for (const scene of [[], [fallback, fallback], [{ ...fallback, if_dead: "hesta" }],
    [{ ...fallback, if_dead: "hesta", if_chose: "wait" }, fallback]]) {
    expect(check(scene).error?.message).toMatch(/condition|fallback/);
  }
});

test("through 1.9 neither feature is legal, including a chapter ending with one destination", () => {
  const simple = structuredClone(replacing("trail", { type: "goto", scene: "bell" }));
  simple.scenes[6].next = { ...raw.scenes[6].next, scene: "council" };
  for (let i = 0; i <= 9; i++) {
    const schema_version = "1." + i;
    for (const file of [simple, replacing("bell", { type: "end", ending: "Done." })]) {
      expect(storySchema.safeParse({ ...file, schema_version }).error?.message).toMatch(/1\.10/);
    }
  }
});

test("closing requires a valid recap and all real destinations in a different chapter", () => {
  const close = raw.scenes[6].next;
  for (const recap of [undefined, { ...close.recap, text: "x".repeat(401) }, { chapter: 0 }])
    expect(storySchema.safeParse(replacing("bell", { ...close, recap })).success).toBe(false);
  for (const scene of ["trail", [{ if_absent: "dace", goto: "trail" }, { goto: "alone" }]]) {
    expect(storySchema.safeParse(replacing("bell", { ...close, scene })).error?.message).toMatch(/different chapter/);
  }
});

test("open ends in both new lists are temporary and allowed by the playtest check", async () => {
  const file = { ...raw, scenes: raw.scenes.filter(s => !["free", "apart"].includes(s.id)) };
  expect(withOpenEnds(file).openEnds).toEqual(["free", "apart"]);
  const response = await POST(new Request("http://localhost/api/playtest", {
    method: "POST", body: JSON.stringify({ story: file }),
  }));
  expect(await response.json()).toMatchObject({ ok: true, openEnds: ["free", "apart"] });
  expect(storySchema.safeParse(file).success).toBe(false);
});

test("first match wins, including typed choices, death and absence before joining", () => {
  const branch = [{ if_dead: "hesta", goto: "dead" }, { if_absent: "hesta", goto: "away" },
    { if_chose: "own_gate_1", goto: "mine" }, { goto: "default" }];
  expect(sceneDestination(branch, first)).toBe("default");
  expect(sceneDestination(branch, { ...first, choices: [{ scene_id: "gate", choice_id: "own_gate_1" }] })).toBe("mine");
  expect(sceneDestination(branch, { ...first, party: first.party.slice(0, 1) })).toBe("away");
  expect(sceneDestination(branch, cross("free_dace", true))).toBe("dead");
  expect(sceneDestination(branch, questDeath(cross()))).toBe("dead");
  expect(sceneDestination([{ if_absent: "dace", goto: "away" }, { goto: "here" }], first)).toBe("away");
});

test("Jump keeps histories at a merge and passes through the card and both kinds of jump", () => {
  expect(jump("free").choices[0].choice_id).toBe("free_dace");
  expect(jump("common").choices[0].choice_id).toBe("wait");
  expect(jump("grief").battles[0].dead).toEqual(["hesta"]);
  expect(jump("alone").recaps[0].finished).toBe(true);
  expect(jump("bell").line_index).toBe(0);
  for (const target of ["free", "grief", "alone", "council"]) expect(checkStorySave(story, jump(target))).toEqual(jump(target));
  expect(fitsStory(story, { ...jump("free"), scene_id: "common" })).toBe(false);
  expect(fitsStory(story, { ...jump("alone"), scene_id: "council" })).toBe(false);
});

test("the level search follows all chapter and goto exits", () => {
  const draft = structuredClone(story);
  draft.scenes[7].next = { type: "goto", scene: [{ if_dead: "dace", goto: "pass" }, { goto: "apart" }] };
  expect(startLevel(draft, "bell")).toBe(5);
});

test("replay ignores later decisions and deaths but includes quests at the card", () => {
  const draft = structuredClone(story);
  draft.start = "before";
  draft.scenes.push({ ...draft.scenes[0], id: "before", next: { type: "goto", scene: [
    { if_chose: "free_dace", goto: "alone" }, { if_dead: "hesta", goto: "alone" }, { goto: "gate" },
  ] } });
  expect(fitsStory(draft, cross("free_dace", true, draft))).toBe(true);
  const later = questDeath(card);
  expect(checkStorySave(story, later)).toEqual(later);
  const after = nextChapter(story, later, now);
  expect(after.scene_id).toBe("alone");
  expect(checkStorySave(story, after)).toEqual(after);
});

test("a closed chapter reloads, has no dialogue or pin and enters the next scene normally", () => {
  expect(card.finished).toBe(false);
  expect(chapterCard(story, card)).toMatchObject({ ...raw.scenes[6].next.recap, finished: true });
  expect(storyChapters(card)[0].title).toBe("Chapter 1 - Ash and Roots");
  expect(currentLine(story, card)).toBeNull();
  expect(earlierLines(story, card)).toHaveLength(2);
  expect(displayedPosition(story, card)).toBeUndefined();
  expect(checkStorySave(story, JSON.parse(JSON.stringify(card)))).toEqual(card);
  expect(read(card)).toBe(card);
  const next = nextChapter(story, card, now);
  expect(next.quests.chapter).toBe("Chapter 2 - Roots");
  expect(next.pins[0].scene_id).toBe("council");
  const turn = JSON.parse(turnText(story, next, []).split("\n").slice(1).join("\n"));
  expect(turn.player_notes).toContainEqual(raw.scenes[6].next.recap);
});

test("closing takes the chapter title and keeps the player's words, including later edits", () => {
  const edited = read(read(editRecap(jump("bell"), 1, "My road.")));
  expect(edited.recaps).toEqual([{ chapter: 1, title: "Ash and Roots", text: "My road.", finished: true, locked: true }]);
  expect(chapterCard(story, editRecap(edited, 1, "Retold."))?.text).toBe("Retold.");
});

test("the chapter answer uses the selected voice without a help card", () => {
  for (const teller of storytellers)
    expect(storytellerHelp(story, { ...card, storyteller: teller.id }, [])).toEqual({ text: teller.chapter, rows: [] });
});

test("dead lines vanish from the present and past without changing file positions or pins", () => {
  const legacy = storySchema.parse({ ...raw, schema_version: "1.9", scenes: [
    ...raw.scenes.slice(0, 2), { ...raw.scenes[2], next: { type: "end", ending: "Home." } },
  ] });
  const oldSave = cross("wait", true, legacy);
  expect(checkStorySave(legacy, oldSave)?.line_index).toBe(1);
  expect(currentLine(legacy, oldSave)?.text).toBe("The tower stands.");
  const saved = cross("free_dace", true);
  expect(saved.line_index).toBe(1);
  expect(currentLine(story, saved)?.text).toBe("The tower stands.");
  expect(saved.attempted_pins).toEqual([]);
  const last = read(saved);
  expect(last.line_index).toBe(3);
  expect(earlierLines(story, last).map(l => l.text)).toEqual(["The tower stands."]);
  expect(read(last).scene_id).toBe("grief");
  const mid = questDeath(read(read(cross())));
  expect(currentLine(story, mid)?.text).toBe("The smoke clears.");
  const resumed = checkStorySave(story, mid)!;
  expect(resumed.line_index).toBe(3);
  expect(resumed.pins[0]).toMatchObject({ speaker: "hesta", line_index: 0, text: "Look up." });
  expect(earlierLines(story, resumed).map(l => l.text)).toEqual(["The tower stands."]);
  expect(fitsStory(story, read(resumed))).toBe(true);
});

test("a companion who left still speaks, even when absent selects the next chapter", () => {
  const draft = structuredClone(story);
  draft.scenes[6].remember!.push({ type: "leave", character: "hesta" });
  const absent = storySchema.parse(draft);
  const returned = jumpToScene(absent, "apart", now)!;
  expect(currentLine(absent, returned)?.text).toBe("I came back.");
});

test("silenced scenes go straight to every kind of exit and cycles stop", () => {
  const draft = structuredClone(story);
  const scene = draft.scenes[2];
  scene.lines = [scene.lines[0]];
  const silent = questDeath(cross());
  const arrive = () => resumeReading(draft, silent);
  expect(arrive().scene_id).toBe("grief");
  scene.next = draft.scenes[0].next;
  expect(visibleChoices(draft, arrive())).toHaveLength(2);
  expect(currentLine(draft, arrive())).toBeNull();
  scene.next = draft.scenes[1].next;
  expect(pendingBattle(draft, arrive())).toBeTruthy();
  scene.next = draft.scenes[6].next;
  expect(chapterCard(draft, arrive())).toBeTruthy();
  scene.next = draft.scenes[7].next;
  expect(arrive().finished).toBe(true);
  scene.next = { type: "goto", scene: "trail" };
  expect(arrive().scene_id).toBe("trail");
});
