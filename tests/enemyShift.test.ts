import { openFormation, startBattle, retryBattle } from "../src/engine/core/formation";
import { applyMode } from "../src/translate/mode";
import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import index from "../data/battles/index.json";
import fixture from "./fixtures/ridge.json";
import { quests } from "../app/story/questCatalog";
import { questBattle, revealQuest } from "../app/story/questActions";
import { storySchema, type BattleInstruction } from "../src/story/schema";
import { prepareStoryBattle } from "../src/story/storyBattle";
import { prepareBattle } from "../src/translate/prepareBattle";
import { summarizeBattle } from "../src/translate/battleSummary";
import { buildEncounter } from "../src/translate/encounter";
import { scaledBattle } from "../src/translate/fixedBattle";
import type { BattleState, BattleUnit } from "../src/engine/core/battleState";

const story = storySchema.parse(fixture);
const fight = story.scenes[0].next as BattleInstruction;
const encounter = fight.encounter!;
const request = { storyId: story.id, characters: story.characters };

function identity(a: BattleState, b: BattleState) {
  const hash = (s: BattleState) => createHash("sha256").update(JSON.stringify(s)).digest("hex");
  expect(hash(a)).toBe(hash(b));
  expect(a).toEqual(b);
  expect(b).not.toHaveProperty("enemyShift");
  const plain = summarizeBattle({ ...a, outcome:"victory" });
  expect(plain.ok).toBe(true);
  expect(summarizeBattle({ ...b, outcome:"victory" })).toEqual(plain);
  expect(plain).not.toHaveProperty("summary.enemy_shift");
}

test("Same leaves indexed battles, every encounter difficulty and every quest unchanged", async () => {
  for (const entry of index.filter(e => e.level)) {
    const ready = (shift?: number) => prepareBattle(entry.id,"story",4,entry.level,undefined,undefined,shift)!.initialState!;
    identity(ready(),ready(0));
  }
  for (const difficulty of ["easy","even","hard","horde","mini-boss","boss"] as const) {
    const source = buildEncounter({ ...encounter,difficulty },12,4,"same");
    identity(scaledBattle(source,12,4)!,scaledBattle(source,12,4,0)!);
  }
  for (const q of quests) {
    const req = { ...request, id:q.id, size:q.max, level:q.from };
    const screen = await questBattle(req);
    identity(screen.initialState!, (await questBattle({...req,shift:0})).initialState!);
    if (screen.ambushId) expect(await revealQuest(req)).toEqual(await revealQuest({...req,shift:0}));
  }
});

function fixed({ level, hp, maxHp, stats, exactSpeed, ...other }: BattleUnit) {
  return { ...other, move:stats.move, range:stats.range };
}

test.each([1,9,10,12,13,21,22,40])("rank changes only growing stats at level %i", level => {
  const source = buildEncounter({ ...encounter, cast:[encounter.cast[0], {beast:"wolf"},
    {class:"unit_scout",promotion:"unit_scout:beastmaster"}] },level,3,"shift");
  const scout = source.config.units.find(u => u.faction==="enemy" && u.roster_ref==="unit_scout")!;
  Object.assign(scout,{beast:"wolf"});
  const base = scaledBattle(source,level,3)!;
  expect(base.units.some(u=>u.wild)).toBe(true);
  if (level>=13) expect(base.units.some(u=>u.companion)).toBe(true);
  for (const shift of [-2,-1,0,1,2]) {
    const field = scaledBattle(source,level,3,shift)!;
    expect(field.fixedLevel).toBe(level);
    expect(field.objectives).toEqual(base.objectives);
    expect(field.exit_triggers).toEqual(base.exit_triggers);
    expect(field.units.map(fixed)).toEqual(base.units.map(fixed));
    field.units.forEach((unit,i)=>{
      const old = base.units[i];
      if (unit.faction==="ally") return expect(unit).toEqual(old);
      expect(unit.level).toBe(Math.max(1,Math.min(40,level+shift)));
      expect(unit.hp).toBe(unit.stats.hp);
      if (unit.level === old.level) expect(unit).toEqual(old);
      else expect(Math.sign(unit.hp-old.hp)).toBe(Math.sign(shift));
    });
    const result = summarizeBattle({...field,outcome:"victory"});
    if (!result.ok) throw Error(result.error);
    if (result.summary.schema_version !== "1.4") throw Error("Expected scaled summary");
    expect(result.summary.enemy_shift).toBe(shift || undefined);
    expect(result.summary.schema_version).toBe("1.4");
  }
});

test("server validates shifts before returning boards or revealing a cast", async () => {
  const hidden = structuredClone(story);
  const next = hidden.scenes[0].next as BattleInstruction;
  next.encounter!.ambush = true;
  vi.doMock("../src/story/catalog",()=>({stories:[hidden]}));
  const { shiftStoryBattle, shiftIndexedBattle } = await import("../app/story/shiftBattle");
  const { revealStoryBattle, revealBattle } = await import("../app/battle/reveal");
  const q = quests.find(q=>q.fight.ambush)!;
  const req = { ...request,id:q.id,size:q.max,level:q.from };
  for (const shift of [3,-3,1.5,"2",null,true,{},[]] as number[]) {
    for (const response of [shiftStoryBattle(hidden.id,"road",shift),shiftIndexedBattle("bandit-ambush",4,5,shift),
      revealStoryBattle(hidden.id,"road",shift),revealBattle("bandit-ambush",4,5,shift),
      questBattle({...req,shift}),revealQuest({...req,shift})]) {
      await expect(response).rejects.toThrow();
    }
  }
  for (const shift of [-2,2]) {
    const card = await shiftStoryBattle(hidden.id,"road",shift);
    expect(card.initialState?.units.every(u=>u.faction==="ally")).toBe(true);
    expect(JSON.stringify(card)).not.toMatch(/Varkas|Bandit Captain|Raider|carried that sword|enemy_2/);
    const reveal = await revealStoryBattle(hidden.id,"road",shift);
    expect(reveal.units).toEqual(prepareStoryBattle(hidden,next,true,shift).initialState.units.filter(u=>u.faction==="enemy"));
    expect(reveal.units[0].level).toBe(5+shift);
    const quest = await questBattle({...req,shift});
    expect(quest.initialState?.units.every(u=>u.faction==="ally")).toBe(true);
    expect(quest).not.toHaveProperty("scaled");
    expect((await revealQuest({...req,shift})).units.length).toBeGreaterThan(0);
  }
});

test("ambush Prepare, reveal and Try again keep the same order and rules", async()=>{
  const { revealBattle } = await import("../app/battle/reveal");
  const { shiftIndexedBattle } = await import("../app/story/shiftBattle");
  for (const shift of [-2,2]) {
    const screen = await shiftIndexedBattle("bandit-ambush",4,10,shift);
    const revealed = await revealBattle("bandit-ambush",4,10,shift);
    const full = prepareBattle("bandit-ambush","story",4,10,undefined,undefined,shift)!.initialState!;
    expect(revealed.units).toEqual(full.units.filter(u=>u.faction==="enemy"));
    expect(screen.initialState!.units.every(u=>u.faction==="ally")).toBe(true);
    for (const mode of ["easy","standard"] as const) {
      const base = applyMode(screen.initialState!,mode);
      const hidden = openFormation(base,screen.deployment);
      const initial = {...base,...revealed,units:[...base.units,...revealed.units]};
      const playing = startBattle(initial,hidden,screen.deployment)!;
      const retry = retryBattle(playing,screen.deployment).playing!;
      expect(retry.enemyShift).toBe(shift);
      expect(retry.rules.defeat_rule).toBe(mode==="easy"?"easy":"downed");
      expect(retry.units.map(fixed)).toEqual(playing.units.map(fixed));
    }
  }
});
