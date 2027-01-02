import { expect, test } from "vitest";
import { notices } from "../app/story/questCatalog";
import { stories } from "../src/story/catalog";
import { saveSlots } from "../src/story/loadouts";
import { turnText } from "../src/story/playtest";
import { skipBattle } from "../src/story/playtestBattle";
import { settleQuest } from "../src/story/quests";
import { choose, continueBattle, startStory } from "../src/story/reader";
import type { SavedStory } from "../src/story/schema";
import { checkStorySave } from "../src/story/storage";
import { report } from "../src/story/telling";
import { balance, fightGold, goldLost, legacyGold, market, questGold, stock, trade } from "../src/story/trade";
import { travel } from "../src/story/trips";
import old from "./fixtures/camp-5411b90.json";
import { passAtDusk18 } from "./fixtures/passAtDusk";

const story = stories[0];
const now = "2027-01-02T00:00:00Z";
const card = { ...choose(story, { ...startStory(story, now), line_index: 8 }, "hold", now), line_index: 6 };
const ids = card.party.map(m => m.character);
const [hero, guard, scout, mage] = ids;
const win = { outcome: "victory" as const, turns: 3, items_used: [], unit_fates: {} };
const defeat = { ...win, outcome: "defeat" as const };
const won = continueBattle(story, card, win, now).save;
const watch = "until-the-mill-stops-burning";
const fire = "fire-without-badges";
const gate = travel(story, won, "garrison_gate", now);

function reload(s: SavedStory) {
  expect(s.gold).toBeGreaterThanOrEqual(0);
  expect(s.gold).toBeLessThanOrEqual(9999999);
  expect(s.bag.every(row => row.count > 0 && row.count <= 99)).toBe(true);
  const copy = JSON.parse(JSON.stringify(s));
  const next = checkStorySave(story, copy)!;
  expect(next).toEqual(copy);
  return next;
}

function post(s: SavedStory, quest = watch, level = 6): SavedStory {
  return { ...s, quests: { ...s.quests, board: [{ quest, size: 3, level, days: 6, at: s.place }] } };
}

function road(s: SavedStory, level = 6) {
  const next = travel(story, { ...s, random_encounters: true as const }, "garrison_gate", now);
  next.trips!.at(-1)!.encounter = { id: fire, size: 4, level };
  return next;
}

test("difficulty scales the full purse before the quest share, with halves rounded up", () => {
  const rates = { easy: 60, even: 100, hard: 130, "mini-boss": 130, horde: 150, boss: 200 };
  for (const level of [1, 6, 12, 20, 40]) {
    for (const difficulty of Object.keys(rates) as (keyof typeof rates)[]) {
      const gold = Math.floor(((150 + 15 * level) * rates[difficulty] + 50) / 100);
      expect(fightGold(level, difficulty)).toBe(gold);
      expect(questGold({ difficulty, kind: "Bounty" }, level)).toBe(gold);
      expect(questGold({ difficulty, kind: "Watch" }, level)).toBe(Math.ceil(gold / 2));
    }
  }
  expect(balance(9999998, 100)).toBe(9999999);
  expect(balance(0, -1)).toBe(0);
});

test("story wins, test tools and sent results pay once, independently of XP and enemy levels", () => {
  expect(reload(won).gold).toBe(225);
  expect(skipBattle(story, card, "victory", 4, [], now).gold).toBe(225);
  expect(continueBattle(story, reload(won), win, now).save).toEqual(won);
  const lost = continueBattle(story, { ...card, gold: 50, mode: "easy" }, defeat, now).save;
  expect(reload(lost).gold).toBe(50);
  for (const xp of ["none", "normal", "double"] as const) {
    const sent = { ...card, story_mode: true };
    const result = { ...report(sent, ids, { outcome: "victory", fates: {} }), xp, enemy_shift: -2 };
    const next = reload(continueBattle(story, reload(sent), result, now, ids).save);
    expect(next.gold).toBe(225);
    expect(continueBattle(story, next, result, now).save).toEqual(next);
    const after = reload(settleQuest(story, reload(post(next)), notices, watch, ids.slice(1), result, now).next);
    expect(after.gold).toBe(297);
    expect(() => settleQuest(story, after, notices, watch, ids.slice(1), result, now)).toThrow();
  }
});

test("a bounty, a watch and a road fight pay once and are credited once to old saves", () => {
  const bounty = "the-ferrymans-killer";
  const first = reload(settleQuest(story, reload(post(won, bounty)), notices, bounty, ids.slice(1), win, now).next);
  expect(first.gold).toBe(225 + 312);
  const second = reload(settleQuest(story, reload(post(first)), notices, watch, ids.slice(1), win, now).next);
  expect(second.gold).toBe(first.gold + 72);
  expect(() => settleQuest(story, second, notices, watch, ids.slice(1), win, now)).toThrow();
  const last = reload(settleQuest(story, reload(road(second)), notices, fire, ids, win, now).next);
  expect(last.gold).toBe(second.gold + 156);
  expect(() => settleQuest(story, last, notices, fire, ids, win, now)).toThrow();
  const { gold, ...history } = last;
  const older = { ...history, schema_version: "1.18" };
  expect(checkStorySave(story, older, undefined, notices, false)).toEqual(last);
  expect(checkStorySave(story, old)?.gold).toBe(225);
  expect(reload({ ...last, gold: 7 }).gold).toBe(7);
  const missing = { ...older, quest_log: older.quest_log.map(q => ({ ...q, level: undefined })) };
  expect(checkStorySave(story, missing, undefined, notices, false)?.gold).toBe(225);
  expect(legacyGold(story, { battles: [{ scene_id: "unknown", outcome: "victory" }] })).toBe(0);
  for (const gold of [undefined, -1, "9", 3.5, null]) {
    expect(checkStorySave(story, { ...last, gold })?.gold).toBe(0);
  }
  expect(checkStorySave(story, { ...last, gold: 10000000 })?.gold).toBe(9999999);
  expect(JSON.parse(turnText(story, last, []).split("\n").slice(1).join("\n")).gold).toBe(gold);
});

test("only a standing Standard loss risks gold, by offer size, counting down and dead once", () => {
  for (const mode of ["standard", "easy"] as const) {
    const s = { ...won, mode, story_mode: true };
    for (let n = 0; n <= 3; n++) {
      const cost = mode === "easy" ? 0 : Math.floor(225 * n / 6);
      const unit_fates = Object.fromEntries([guard, scout, mage].slice(0, n).map((id,i) => [id, i ? "down" : "dead"] as const));
      const loss = { ...defeat, unit_fates };
      const played = settleQuest(story, post(s), notices, watch, ids.slice(1), loss, now);
      expect(reload(played.next).gold).toBe(225 - cost);
      expect(played.results.gold).toBe(-cost || 0);
      const sent = report(s, ids, { outcome: "defeat", fates: Object.fromEntries(
        [hero, guard, scout].slice(0, n).map(id => [id, id === guard ? "killed" : "downed"])) });
      expect(reload(settleQuest(story, post(s), notices, watch, ids.slice(0,3), sent, now).next).gold).toBe(225 - cost);
    }
    const loss = { ...defeat, unit_fates: { hero: "down" as const, [guard]: "dead" as const } };
    expect(settleQuest(story, post(s), notices, watch, [hero, guard], loss, now).next.gold).toBe(225);
    expect(reload(settleQuest(story, road(s), notices, fire, [guard], loss, now).next).gold)
      .toBe(mode === "easy" ? 225 : 197);
  }
  expect(goldLost({ ...won, gold: 0 }, 3, 3)).toBe(0);
});

test("visiting a market opens trade permanently, or a first battle without places", () => {
  expect(market(story, won).open).toBe(false);
  expect(trade(story, won, "buy", "bandage", 1, now)).toBe(won);
  expect(market(story, gate)).toEqual({ open: true, name: "The Garrison Gate" });
  expect(market(story, reload(travel(story, gate, "northern_pass", now))).open).toBe(true);
  const home = { ...story, scenes: story.scenes.map(scene => scene.id === story.start
    ? { ...scene, at: "garrison_gate" } : scene) };
  expect(market(home, startStory(home, now)).open).toBe(true);
  const plain = passAtDusk18();
  expect(market(plain, startStory(plain, now)).open).toBe(false);
  expect(market(plain, won).open).toBe(true);
});

test("the shop checks price, quantity, stack limit and both carried and free items", () => {
  const s = { ...gate, bag: [{ id: "healing_draught", count: 97 }], gold: 111 };
  const buy = (n: number) => trade(story, s, "buy", "healing_draught", n, now);
  expect(stock(s,"buy").map(row => row.price)).toEqual([40,55,80,120]);
  for (const n of [0, -1, 1.5, 3, Infinity]) expect(buy(n)).toBe(s);
  const full = reload(buy(2));
  expect(full.gold).toBe(1);
  expect(full.bag[0].count).toBe(99);
  expect(trade(story, full, "buy", "bandage", 1, now)).toBe(full);
  expect(stock({ ...full, gold: 1000 }, "buy")[1].limit).toBe(0);
  const free = stock(full, "sell")[0];
  expect(free.price).toBe(27);
  expect(free.count).toBeLessThan(99);
  expect(trade(story, full, "sell", free.item.id, free.count + 1, now)).toBe(full);
  const sold = reload(trade(story, full, "sell", free.item.id, free.count, now));
  expect(sold.gold).toBe(1 + 27 * free.count);
  expect(sold.bag[0].count).toBe(99 - free.count);
  expect(stock(sold, "sell")).toEqual([]);
  const assigned = { ...sold, setups: saveSlots([], { [guard]: ["healing_draught", "healing_draught"] }) };
  expect(stock(assigned, "sell")[0].count).toBe(sold.bag[0].count - 2);
  expect(trade(story, sold, "sell", free.item.id, 1, now)).toBe(sold);
});

test("400 seeded campaigns reopen after every award, purchase and sale", () => {
  for (let seed = 1; seed <= 400; seed++) {
    let state = seed;
    const draw = (n: number) => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) % n;
    const s = reload(continueBattle(story, { ...card, quests: { ...card.quests, seed } }, win, now).save);
    const quest = post(s, watch, 1 + draw(40));
    const next = reload(settleQuest(story, quest, notices, watch, ids.slice(1), draw(3) ? win : defeat, now).next);
    const fight = reload(road(next, 4 + draw(37)));
    let held = reload(settleQuest(story, fight, notices, fire, ids.slice(1), draw(3) ? win :
      { ...defeat, unit_fates: { [guard]: "down" as const } }, now).next);
    // Put a copy in a member's hand and exercise both sides in every life.
    held = reload({ ...held, setups: saveSlots([], { [hero]: ["bandage", null] }) });
    const purse = held.gold;
    held = reload(trade(story, held, "buy", "bandage", 2, now));
    held = reload(trade(story, held, "sell", "bandage", 1, now));
    expect(held.gold).toBe(purse - 60);
    for (let i = 0; i < 6; i++) {
      const side = draw(3) ? "buy" : "sell";
      const rows = stock(held, side);
      const row = rows[draw(rows.length || 1)];
      if (row) held = reload(trade(story, held, side, row.item.id, 1 + draw(row.limit || 1), now));
    }
  }
}, 90000);
