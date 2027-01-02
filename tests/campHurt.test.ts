import { passLocation } from "./fixtures/passAtDusk";
import { expect, test, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import StoryResults from "../components/StoryResults";
import { notices } from "../app/story/questCatalog";
import mainSave from "./fixtures/camp-5411b90.json";
import conditions from "../data/conditions.json";
import { selectUnit } from "../src/engine/core/battleState";
import { damagedUnit } from "../src/engine/core/combat";
import { finishBattle } from "../src/engine/core/resolution";
import { useItem } from "../src/engine/core/skills";
import { summarizeBattle } from "../src/translate/battleSummary";
import { stories } from "../src/story/catalog";
import { fieldParty } from "../src/story/lineupBattle";
import { skipWithRewards } from "../src/story/playtestBattle";
import { jumpToScene } from "../src/story/playtestJump";
import { settleQuest } from "../src/story/quests";
import { choose, continueBattle, pendingBattle, startStory } from "../src/story/reader";
import { prepareStoryBattle } from "../src/story/storyBattle";
import { checkStorySave } from "../src/story/storage";
import { available, recovery, report, treat, type Rest } from "../src/story/telling";

const story = stories[0];
const now = "2026-12-30T12:00:00Z";
const card = { ...choose(story, { ...startStory(story, now), line_index: 8 }, "hold", now), line_index: 6 };
const battle = pendingBattle(story, card)!;
const ids = card.party.map(m => m.character);
const [hero, guard, scout, mage] = ids;
const won = jumpToScene(story, "hold_victory", now)!;
const quest = "a-purse-in-the-mud";
const board = { ...won, quests: { ...won.quests, board: [{ quest, size: 3, level: 5, days: 3 }] } };
const lineup = ids.slice(0, 3);
const down: Rest = { character: guard, fate: "downed", left: 2 };
const wound: Rest = { character: hero, fate: "wounded", left: 1 };

function fought(id: string, delta = 0, revive = false) {
  const fight = { ...battle, battle: id };
  const base = prepareStoryBattle(story, fight).initialState;
  let state = fieldParty(story, fight, base, card.party, lineup);
  const user = state.units.find(u => u.id === "hero")!;
  const target = state.units.find(u => u.id === guard)!;
  user.maxHp = 1000;
  user.hp = user.maxHp * conditions.wounded + delta;
  Object.assign(target, damagedUnit(state, target, 0));
  if (revive) {
    state.phase = "ally";
    state.bag = [{ id: "smelling_salts", count: 1 }];
    Object.assign(target, { column: user.column + 1, row: user.row });
    state = useItem(selectUnit(state, user.id), "smelling_salts", guard);
    expect(state.log.at(-1)).toMatchObject({ type: "item", targetId: guard });
  }
  const result = summarizeBattle(finishBattle(state, "victory"));
  if (!result.ok) throw Error(result.error);
  return result.summary;
}

test.each(["hold-the-pass", "bandit-ambush"])("%s uses the final summary at and above the threshold", id => {
  const book = structuredClone(story);
  pendingBattle(book, card)!.battle = id;
  for (const story_mode of [false, true]) {
    const start = { ...card, story_mode };
    const { save } = continueBattle(book, start, fought(id), now, lineup);
    expect(save.resting).toEqual([wound, down]);
    expect(save.battles[0]).not.toHaveProperty("wounded");
    expect(save.battles[0]).not.toHaveProperty("told");
    expect(continueBattle(book, start, fought(id, 1), now, lineup).save.resting).toEqual([down]);
    expect(continueBattle(book, start, fought(id, 1, true), now, lineup).save.resting)
      .toEqual([{ ...wound, character: guard }]);
  }
});

test("quest victory, defeat without the hero and Easy use the same settlement gates", () => {
  const summary = fought("bandit-ambush");
  const { next } = settleQuest(story, board, notices, quest, lineup, summary, now);
  expect(next.resting).toEqual([wound, down]);
  expect(next.quest_log.at(-1)).not.toHaveProperty("wounded");
  expect(checkStorySave(story, next)).toEqual(next);
  const loss = { ...summary, outcome: "defeat" as const };
  expect(settleQuest(story, board, notices, quest, [guard, scout], loss, now).next.resting).toEqual([]);
  expect(settleQuest(story, { ...board, mode: "easy" }, notices, quest, lineup, summary, now).next.resting).toEqual([]);
  expect(settleQuest(story, board, notices, quest, lineup, loss, now).next.resting).toEqual([]);
});

test("Easy carry-on and victories give no rest, a refused Standard loss keeps the original save", () => {
  const result = fought("hold-the-pass");
  const loss = { ...result, outcome: "defeat" as const };
  for (const summary of [result, loss]) {
    const next = continueBattle(story, { ...card, mode: "easy" }, summary, now).save;
    expect(next.battles).toHaveLength(1);
    expect(next.resting).toEqual([]);
  }
  expect(continueBattle(story, card, loss, now).save).toBe(card);
  expect(card.resting).toEqual([]);
});

test("only the injured in this fight appear on results, longer rests stand and absences count", () => {
  const earlier = { ...down, character: hero };
  const resting = [earlier, { ...wound, character: guard }, { ...wound, character: scout }, { ...down, character: mage }];
  const { save, paid } = continueBattle(story, { ...card, resting }, fought("hold-the-pass"), now, lineup);
  expect(save.resting).toEqual([earlier, down, resting[2], { ...resting[3], left: 1 }]);
  expect(paid.filter(row => "hurt" in row).map(row => row.member.character)).toEqual([hero, guard]);
  expect(available(save.party, battle, save.resting, true).map(m => m.character)).toEqual(lineup);
  expect(available(save.party, battle, save.resting)).toEqual(save.party);
  const small = { ...battle, required: [], lineup: { max: 2 } };
  expect(available(save.party, small, [wound, down])).not.toContain(save.party[1]);
  expect(available(save.party, { optionalHero: true }, save.resting)).toEqual([]);
  expect(() => settleQuest(story, { ...board, resting: [down] }, notices, quest, lineup, fought("hold-the-pass"), now)).toThrow();
});

test("old results, test tools, and sent accounts", () => {
  const old = { outcome: "victory" as const, turns: 4, unit_fates: { [guard]: "down" as const } };
  expect(continueBattle(story, card, old, now).save.resting).toEqual([down]);
  expect(skipWithRewards(story, card, "victory", 4, [guard], now).save.resting).toEqual([down]);
  expect(settleQuest(story, board, notices, quest, lineup, { ...old, items_used: [] }, now).next.resting).toEqual([down]);
  const account = report(card, lineup, { outcome: "defeat", fates: { [hero]: "wounded", [guard]: "downed" } });
  expect(continueBattle(story, { ...card, mode: "easy" }, account, now, lineup).save.resting).toEqual([wound, down]);
  const sent = settleQuest(story, board, notices, quest, lineup, account, now);
  expect(sent.next.resting).toEqual([wound, down]);
  expect(sent.results.paid.filter(row => "hurt" in row).map(row => row.member.character)).toEqual([hero, guard]);

  const book = structuredClone(story);
  pendingBattle(book, card)!.guests = ["villager"];
  const guestDown = { ...old, unit_fates: { villager: "down" as const } };
  const result = continueBattle(book, card, guestDown, now);
  expect(result.save.battles[0].down).toEqual(["villager"]);
  expect(result.save.resting).toEqual([]);
});

test("deaths and departures remove rests, the longest party can recover", () => {
  const book = structuredClone(story);
  book.scenes.find(s => s.id === "hold_victory_aldric_dead")!.remember = [{ type: "leave", character: scout }];
  const result = { outcome: "victory" as const, unit_fates: { [guard]: "dead" as const, [scout]: "down" as const }, turns: 6 };
  const { save } = continueBattle(book, { ...card, resting: [down] }, result, now);
  expect(save.resting).toEqual([]);
  const party = Array.from({ length: 12 }, (_, i) => ({ character: "guard" + i, unit: "unit_guard" as const }));
  const resting = party.slice(8).map(m => ({ ...down, character: m.character }));
  const chosen = party.slice(0, 8).map(m => m.character);
  const summary = { outcome: "victory" as const, unit_fates: Object.fromEntries(chosen.map(id => [id, "down" as const])) };
  expect(recovery({ ...card, party, resting }, chosen, [], chosen, summary, []).resting.map(r => r.left))
    .toEqual([...Array(4).fill(1), ...Array(8).fill(2)]);
});

test.each([0, 1, 2])("treating two members with %i items survives reload and a second tap", count => {
  const saved = checkStorySave(story, mainSave)!;
  expect(saved).toEqual({ ...mainSave, ...passLocation(), gold: 225, schema_version: "1.19" });
  expect(saved.schema_version).toBe("1.19");
  const bag = count ? [{ id: "bandage", count }] : [];
  const start = { ...saved, resting: [wound, { ...wound, character: mage }], bag };
  const first = treat(start, hero, now);
  expect(treat(first, hero, now)).toBe(first);
  const second = treat(first, mage, now);
  expect(second.resting).toHaveLength(2 - count);
  expect(second.bag).toEqual([]);
  expect(checkStorySave(story, second)).toEqual(second);
});

let session: unknown;
vi.mock("../components/StorySession", () => ({ useStory: () => session }));
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));

test.each(["fought victory", "sent defeat"])("%s keeps both injuries on arrival and in results", kind => {
  const book = structuredClone(story);
  const sent = kind === "sent defeat";
  // The real defeat already goes to the gate. Send the victory there too.
  pendingBattle(book, card)!.victory = "hold_defeat";
  const result = sent
    ? report(card, lineup, { outcome: "defeat", fates: { [hero]: "wounded", [guard]: "downed" } })
    : fought("hold-the-pass");
  const { save, paid } = continueBattle(book, { ...card, story_mode: sent }, result, now, lineup);
  expect(save.trips).toEqual([{ day: 1, days: 1, to: "garrison_gate", story: true }]);
  expect(save.resting).toEqual([wound, down]);
  session = { story: book, progress: save, results: { paid, title: "Hold the Pass", outcome: result.outcome } };
  const html = renderToStaticMarkup(createElement(StoryResults));
  expect(html).toContain("Misses 1 battle");
  expect(html).toContain("Misses 2 battles");
  expect(html).not.toMatch(/Ready again|Treated/);
});
