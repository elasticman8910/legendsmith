import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import BattlePlay from "../components/BattlePlay";
import { expect, test, vi, afterEach } from "vitest";
import { stories } from "../src/story/catalog";
import { storySchema } from "../src/story/schema";
import { choose, continueStory, destination, fitsStory, pendingBattle, startStory } from "../src/story/reader";
import { checkStorySave, readPlaytestBattle } from "../src/story/storage";
import { jumpToScene } from "../src/story/playtestJump";
import { fieldParty } from "../src/story/lineupBattle";
import { prepareStoryScreen } from "../src/story/storyBattle";
import { finishBattle, resolveBattle, tickDowned } from "../src/engine/core/resolution";
import { openFormation, startBattle, retryBattle } from "../src/engine/core/formation";
import { revealBattle } from "../app/battle/reveal";

const story = stories[0];
const now = "2026-12-19T00:00:00Z";
const road = { ...startStory(story, now), line_index: 8 };
const card = { ...choose(story, road, "hold", now), line_index: 6 };
const hold = pendingBattle(story, card)!;
const lineup = card.party.map(m => m.character);

afterEach(() => { vi.unstubAllGlobals(); });

test("each victory exit can be played, and death takes priority over a down player", () => {
  if (typeof hold.victory === "string") throw Error("Expected branches");
  expect(hold.victory).toHaveLength(7);
  for (const exit of hold.victory) {
    const save = jumpToScene(story, exit.goto, now)!;
    expect(save.scene_id).toBe(exit.goto);
    expect(save.battles[0]).toMatchObject({
      down: exit.if_down ? [exit.if_down] : [], dead: exit.if_dead ? [exit.if_dead] : [],
    });
    expect(fitsStory(story, save)).toBe(true);
  }
  expect(destination(hold.victory, { down: ["char_player"], dead: ["char_mira","char_aldric"] }))
    .toBe("hold_victory_aldric_dead");
  expect(jumpToScene(story, "hold_defeat", now)).toBeNull();
  expect(jumpToScene(story, "hold_defeat", now, "easy")?.mode).toBe("easy");
  expect(jumpToScene(story, "hold_victory_mira_dead", now, "easy")).toBeNull();
});

test("version-specific exits require exactly one condition before the fallback", () => {
  const draft = structuredClone(story);
  draft.scenes = draft.scenes.filter(s => !s.id.startsWith("hold_victory_") || s.id === "hold_victory_mira");
  const fight = pendingBattle(draft, card)!;
  const base = { goto: "hold_victory_mira" };
  fight.victory = [{ ...base, if_fallen: "char_mira" }, { goto: "hold_victory" }];
  expect(storySchema.safeParse(draft).success).toBe(false);
  draft.schema_version = "1.7";
  const legacy = pendingBattle(storySchema.parse(draft), card)!;
  for (const fate of ["down","dead"]) {
    expect(destination(legacy.victory, { down: [], dead: [], [fate]: ["char_mira"] })).toBe(base.goto);
    fight.victory = [{ ...base, ["if_" + fate]: "char_mira" }, { goto: "hold_victory" }];
    expect(storySchema.safeParse(draft).success).toBe(false);
  }
  draft.schema_version = "1.8";
  fight.victory = [{ ...base, if_dead: "char_mira", if_down: "char_mira" }, { goto: "hold_victory" }];
  expect(storySchema.safeParse(draft).success).toBe(false);
  expect(storySchema.safeParse({ ...story, mode:"easy" }).success).toBe(false);
});

test("1.7 keeps a pinned line and a previous ending when the player also fell", () => {
  const { mode, ...old } = continueStory(story, card, {outcome:"victory", turns:8, unit_fates:{char_mira:"down"}}, now);
  const pins = [{ scene_id:"road", line_index:4, chapter:story.scenes[0].chapter,
    speaker:"char_mira", text:"Six of them. Two carry bows." }];
  const saved = checkStorySave(story, { ...old, schema_version:"1.7", pins,
    battles:[{scene_id:"hold",outcome:"victory",turns:8,lineup,fallen:["char_player","char_mira"]}] })!;
  expect(saved).toMatchObject({mode:"easy", scene_id:"hold_victory_mira", pins:[{text:story.scenes[0].lines[4].text}]});
  expect(saved.battles[0]).toMatchObject({down:["char_player","char_mira"],dead:[]});
  expect(checkStorySave(story,saved)).toEqual(saved);
});

test.each(["slay-the-brute","the-rearguard","the-burning-ford","the-ember-circle","the-night-riders","the-proving-ground"])(
  "Easy migration retains a death from %s", id => {
    const draft = structuredClone(story);
    pendingBattle(draft, card)!.battle = id;
    const { mode, ...old } = continueStory(draft, card, { outcome:"victory",turns:4,unit_fates:{char_mira:"dead"} }, now);
    const saved = checkStorySave(draft, { ...old, schema_version:"1.7",
      battles:[{scene_id:"hold",outcome:"victory",turns:4,lineup,fallen:["char_mira"]}] })!;
    expect(saved.mode).toBe("easy");
    expect(saved.battles[0]).toMatchObject({dead:["char_mira"],down:[]});
    expect(saved.party.some(m => m.character === "char_mira")).toBe(false);
    expect(checkStorySave(draft, saved)).toEqual(saved);
    expect(checkStorySave(draft, {...saved, battles:[{...saved.battles[0], down:["char_mira"]}]})).toBeNull();
  });

test("a Standard loss records nothing even when the whole party is out", () => {
  const defeat = { outcome:"defeat" as const, turns:1, unit_fates:{hero:"down",char_aldric:"down",char_mira:"down",char_tobin:"down"} as const };
  expect(continueStory(story,card,defeat,now)).toBe(card);
  expect(continueStory(story,{...card,mode:"easy"},defeat,now).party).toEqual(card.party);
  vi.stubGlobal("local" + "Storage",{getItem:()=>JSON.stringify({story_id:story.id,count:1,result:{fallen:[],defeat_rule:"fainted"}})});
  expect(readPlaytestBattle()).toBeNull();
});

test("ambush keeps the Standard hero objective after reveal and retry", async () => {
  const instruction = {...hold, battle:"bandit-ambush"};
  const screen = prepareStoryScreen(story, instruction);
  const base = screen.initialState!;
  expect(JSON.stringify(screen)).not.toMatch(/bandit_leader|bandit_cutthroat|Bandit Leader/);
  expect("goalText" in screen && screen.goalText?.lose).toContain("you die");
  const field = fieldParty(story,instruction,base,card.party,lineup);
  const hidden = openFormation(field,screen.deployment);
  const reveal = await revealBattle(instruction.battle,4,field.fixedLevel);
  const initial = {...field, ...reveal, units:[...field.units,...reveal.units],
    objectives:{...reveal.objectives,lose:[...reveal.objectives.lose,...field.objectives.lose]}};
  const start = startBattle(initial,hidden,screen.deployment)!;
  const retry = retryBattle(start,screen.deployment).playing!;
  const down = {...retry, phase:"ally" as const, units:retry.units.map(u =>
    u.id === "hero" ? {...u,hp:0,downed:true,downCount:1} : u)};
  expect(resolveBattle(down).outcome).toBeNull();
  expect(tickDowned(down)).toMatchObject({outcome:"defeat",keyDeathId:"hero"});
  expect(fieldParty(story,instruction,base,card.party,lineup,[],[],"easy").objectives.lose).toEqual([]);
});

test.each([0,1,2,3,4,5,6,7])("1.%i progress resumes in Easy at the same line", minor => {
  const { story_id, scene_id, line_index, choices, finished, updated_at, battles,
    notes, recaps, remembered, deleted, pins, attempted_pins, bag, party, setups } = road;
  const fields = [
    { story_id, scene_id, line_index, choices, finished, updated_at }, { battles },
    { notes, recaps, remembered, deleted }, { pins, attempted_pins }, {}, { bag }, { party }, { setups },
  ];
  const old = Object.assign({ schema_version: "1." + minor }, ...fields.slice(0, minor + 1));
  expect(checkStorySave(story, old)).toMatchObject({ schema_version: "1.8", mode: "easy", scene_id, line_index });
});

test("a Standard wipe offers Game over only in story play", () => {
  const base = prepareStoryScreen(story, hold).initialState!;
  const field = fieldParty(story, hold, base, card.party, lineup);
  const loss = resolveBattle({ ...field, units: field.units.map(unit => unit.faction === "ally"
    ? { ...unit, hp: 0, downed: true } : unit) });
  expect(loss.outcome).toBe("defeat");
  expect(loss.keyDeathId).toBe("hero");
  const render = (storyHref?: string, initialState = loss) => renderToStaticMarkup(createElement(BattlePlay, {
    initialState, storyHref, title: "Hold the Pass", messages: [], retry: () => {},
  }));
  const over = render("/story/the-pass-at-dusk");
  for (const text of ["Game over", "Try again", "Back to before the battle"]) {
    expect(over).toContain(text);
  }
  expect(render("/story/the-pass-at-dusk", finishBattle(field, "defeat"))).toContain("The fight is lost.");
  const practice = render();
  expect(practice).not.toContain("Game over");
  expect(practice).toContain("Try again");
});
