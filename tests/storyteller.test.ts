import { expect, test } from "vitest";
import { stories } from "../src/story/catalog";
import { turnText } from "../src/story/playtest";
import { jumpToScene } from "../src/story/playtestJump";
import { choose, continueStory, currentScene, startStory } from "../src/story/reader";
import { checkStorySave } from "../src/story/storage";
import { storytellerHelp } from "../src/story/storytellerHelp";
import { addRequest, requestsLeft, storytellers, voice } from "../src/story/storytellers";

const story = stories[0];
const now = "2026-01-01T00:00:00Z";
const start = startStory(story, now);
const { chapter, place } = currentScene(story, start);
const choices = { ...start, line_index: 8 };
const fight = { ...choose(story, choices, "hold", now), line_index: 6 };
const tried = { ...fight, tried: fight.scene_id };
const ahead = { title: "Hold the Pass", goal: "Survive until the end of turn 8" };
const screen = { ...story, ahead };
const dawn = voice("dawn");

test("1.14 starts with Dawn, no requests and no attempted battle", () => {
  const { storyteller, requests, ...old } = fight;
  expect(checkStorySave(story, { ...old, schema_version: "1.14" })).toEqual(fight);
  expect(storyteller).toBe("dawn");
  expect(requests).toEqual([]);
  expect(fight).not.toHaveProperty("tried");
});

test("chat damage does not discard progress or other requests", () => {
  const good = { chapter, scene_id: start.scene_id, text: "Hear me." };
  const requests = [null, good, { ...good, text: " " }, { ...good, scene_id: 1 },
    { ...good, text: "a".repeat(301) }, { ...good, extra: "no" }, { ...good, text: " Again. " }];
  expect(checkStorySave(story, { ...tried, storyteller: "missing", requests })).toEqual({
    ...tried, requests: [good, { ...good, text: "Again." }],
  });
  expect(checkStorySave(story, { ...fight, requests: {}, tried: 1 })).toEqual(fight);
});

test("only the current pending fight can stay tried, until a result or scene change", () => {
  expect(checkStorySave(story, tried)).toEqual(tried);
  expect(checkStorySave(story, { ...tried, tried: start.scene_id })).toEqual(fight);
  expect(checkStorySave(story, { ...start, tried: start.scene_id })).toEqual(start);
  expect(checkStorySave(story, { ...tried, line_index: 5 })?.tried).toBeUndefined();
  expect(choose(story, { ...choices, tried: choices.scene_id }, "hold", now)).not.toHaveProperty("tried");
  const won = continueStory(story, tried, { outcome: "victory", turns: 8, unit_fates: {} }, now);
  expect(won.battles).toHaveLength(1);
  expect(won).not.toHaveProperty("tried");
});

test("start, restart and Jump keep the selected voice and start a fresh chat", () => {
  expect(storytellers.map(t => t.id)).toEqual(["dawn", "echo", "ink", "hush", "fate"]);
  for (const { id } of storytellers) {
    const saved = addRequest({ ...tried, storyteller: id }, chapter, "Please.", now);
    for (const next of [startStory(story, now, "easy", false, saved.storyteller),
      jumpToScene(story, "hold", now, "easy", false, false, saved.storyteller)]) {
      expect(next).toMatchObject({ storyteller: id, mode: "easy", requests: [] });
      expect(next).not.toHaveProperty("tried");
    }
  }
});

test("requests normalize whitespace, accept up to 300 characters and count by full chapter", () => {
  let saved = addRequest(start, chapter, "  Wait. \r\n  A   moment.  ", now);
  expect(saved.requests).toEqual([{ chapter, scene_id: start.scene_id, text: "Wait. A moment." }]);
  for (const text of [" \n ", "a".repeat(301)]) expect(addRequest(saved, chapter, text, now)).toBe(saved);
  for (let i = 0; i < 4; i++) saved = addRequest(saved, chapter, "a".repeat(300), now);
  expect(requestsLeft(saved, chapter)).toBe(0);
  expect(addRequest(saved, chapter, "Sixth", now)).toBe(saved);
  const next = chapter + " continued";
  expect(requestsLeft(saved, next)).toBe(5);
  expect(addRequest(saved, next, "Another", now).requests).toHaveLength(6);
  const finished = { ...saved, finished: true };
  expect(addRequest(finished, next, "Another", now)).toBe(finished);
});

test("Copy my turn gives the voice and each request in order", () => {
  const first = addRequest({ ...start, storyteller: "ink" }, chapter, "First", now);
  const second = addRequest({ ...first, scene_id: fight.scene_id }, chapter, "Second", now);
  const turn = JSON.parse(turnText(story, second, []).split("\n").slice(1).join("\n"));
  expect(turn.storyteller).toBe("ink");
  expect(turn.requests).toEqual([{ chapter, scene: start.scene_id, text: "First" },
    { chapter, scene: fight.scene_id, text: "Second" }]);
});

test("finished comes before open ends", () => {
  expect(storytellerHelp(screen, { ...tried, finished: true }, [tried.scene_id])).toEqual({ text: dawn.finished, rows: [] });
});
test("an open end comes before a pending fight", () => {
  expect(storytellerHelp(screen, tried, [tried.scene_id])).toEqual({ text: dawn.open, rows: [] });
});
test("a tried fight offers only the help that applies", () => {
  const board = [{ quest: "a", days: 2, level: 5, size: 3 }];
  const full = storytellerHelp(screen, { ...tried, quests: { ...tried.quests, board } }, []);
  expect(full.text).toBe(dawn.stuck.replace("{title}", ahead.title));
  expect(full.rows.map(row => row.name)).toEqual(["Camp", "A quest", "Easier difficulty", "Story mode"]);
  expect(full.rows[1].detail).toBe("1 on the board, for XP");
  expect(full.rows.map(row => row.href)).toEqual(["camp", "camp?tab=quests", "camp?settings", "camp?settings"]
    .map(path => `/story/${story.id}/${path}`));
  for (const save of [{ ...tried, mode_changed: true }, { ...tried, mode: "easy" as const }]) {
    const result = storytellerHelp(screen, { ...save, story_mode: true }, []);
    expect(result.rows.map(row => row.name)).toEqual(["Camp", "Send them"]);
    expect(result.rows[1].href).toBe(`/story/${story.id}/send`);
  }
});
test("an untried fight quotes the public objective, including a hidden leader", () => {
  expect(storytellerHelp(screen, fight, [])).toEqual({
    text: "A fight stands in your way: Hold the Pass. To win: survive until the end of turn 8.", rows: [],
  });
  const hidden = { ...story, ahead: { title: "Ambush", goal: "Defeat the leader" } };
  expect(storytellerHelp(hidden, { ...fight, storyteller: "ink" }, []).text)
    .toBe("Next entry: Ambush. Condition for victory: defeat the leader.");
});
test("visible choices get the choice line", () => {
  expect(storytellerHelp(story, choices, [])).toEqual({ text: dawn.choice.replace("{place}", place), rows: [] });
});
test("unread lines get the reading line in each voice", () => {
  for (const teller of storytellers) {
    expect(storytellerHelp(story, { ...start, storyteller: teller.id }, []))
      .toEqual({ text: teller.reading.replace("{place}", place), rows: [] });
  }
});

test("each storyteller has her own protest, stay and farewell lines", () => {
  expect(voice("dawn")).toMatchObject({
    protest: "You would send me away? I have watched you since the first page.",
    stay: "Good. I had not finished watching.",
    go: "Go, then. I will still be watching. I always am.",
  });
  expect(voice("echo")).toMatchObject({
    protest: "Replace me? Mid-song? The audience will riot.",
    stay: "Ha! I knew you had taste.",
    go: "Fine! But I am keeping the good verses.",
  });
  expect(voice("ink")).toMatchObject({
    protest: "A change of chronicler is requested. For the record, I object.",
    stay: "Request withdrawn. The record will be kind to you.",
    go: "Objection noted. Handing over the pen. It is a very good pen.",
  });
  expect(voice("hush")).toMatchObject({
    protest: "Oh. Did I put you to sleep a little too well?",
    stay: "Mm. Good. Stay under the blanket.",
    go: "All right. I will tuck the story in for them. Sweet dreams.",
  });
  expect(voice("fate")).toMatchObject({
    protest: "Wow. Okay. You know I can see how this ends, right?",
    stay: "Knew it. Literally.",
    go: "Fine, fine. No hard feelings. Mostly.",
  });
});
