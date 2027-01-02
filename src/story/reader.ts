import { balance, storyGold } from "./trade";
import { available, recovery, type BattleReport } from "./telling";
import { rewards, recordOptions, type BattleOptions } from "./progress";
import { changeParty, defaultLineup, mandatory, survivors, unitId, validLineup } from "./party";
import type { BattleSummary } from "../translate/battleSummary";
import battles from "../../data/battles/index.json";
import type { BattleInstruction, SavedStory, Story } from "./schema";

import { pinsFit } from "./pins";
import { sceneDestination } from "./reactions";
import { isCarried } from "./places";
import { currentScene, enterStoryScene, openStory, pendingBattle } from "./reading";
export * from "./reading";

type Casualties = { down: string[]; dead: string[] };

export function destination(route: BattleInstruction["victory"], { down, dead }: Casualties) {
  if (typeof route === "string") return route;
  return route.find(entry => {
    if (entry.if_down) return down.includes(entry.if_down);
    if (entry.if_dead) return dead.includes(entry.if_dead);
    return !entry.if_fallen || down.includes(entry.if_fallen) || dead.includes(entry.if_fallen);
  })!.goto;
}

function others(fight: BattleInstruction) {
  return fight.encounter ? [
    ...fight.encounter.guests.map(g => g.character),
    ...(fight.encounter.cast ?? []).flatMap(e => e.character ? [e.character] : []),
  ] : fight.guests ?? [];
}

// Only played fights reach this prompt. Guests and other allies do not belong to the party.
export function offerRetry(party: SavedStory["party"], lineup: string[], result: Pick<BattleReport, "outcome" | "unit_fates" | "telling">) {
  if (result.telling) return false;
  return result.outcome === "defeat" || party.some(member =>
    lineup.includes(member.character) && result.unit_fates[unitId(member)] === "dead");
}

export function casualties(save: SavedStory, battle: BattleInstruction, lineup: string[], fates: BattleSummary["unit_fates"]) {
  const fighters = save.party.length
    ? save.party.filter(m => lineup.includes(m.character)).map(m => [unitId(m), m.character])
    : Object.entries(battle.cast ?? {});
  for (const id of others(battle)) fighters.push([id, id]);
  const result: Casualties = { down: [], dead: [] };
  for (const [id, character] of fighters) {
    const fate = fates[id];
    if ((fate === "down" || fate === "dead") && !result[fate].includes(character)) result[fate].push(character);
  }
  return result;
}

export function continueBattle(
  story: Story, save: SavedStory, summary: BattleReport & BattleOptions & { turns: number | null; items_used?: SavedStory["bag"]; items_left?: SavedStory["bag"] }, now: string,
  chosen?: string[],
) {
  const battle = pendingBattle(story, save);
  if (!battle) return { save, paid: [] };
  const { outcome, turns, unit_fates, telling } = summary;
  const lineup = chosen ?? defaultLineup(available(save.party, battle, save.resting, true), battle);
  if (story.party && !validLineup(available(save.party, battle, save.resting), battle, lineup)) return { save, paid: [] };
  if (!telling && save.mode !== "easy" && outcome === "defeat" && save.party.some(m => m.protagonist && lineup.includes(m.character))) return { save, paid: [] };
  const { down, dead } = casualties(save, battle, lineup, unit_fates);
  const party = survivors(save.party, dead);
  if (story.party && !party.some(m => m.protagonist)) return { save, paid: [] };
  const title = battle.encounter?.title ?? battles.find(entry => entry.id === battle.battle)!.title;
  const chapter = battle.chapter;
  const notes = save.notes.map(note => {
    if (!chapter || note.kind !== "person" || !note.character_id) return note;
    const died = dead.includes(note.character_id);
    if (!died && !down.includes(note.character_id)) return note;
    const line = { chapter, text: `${died ? "Died" : "Was struck down"} in the battle at ${title}.` };
    return { ...note, history: [line, ...note.history] };
  });
  const bag = save.bag.map(stack => {
    const spent = telling ? 0 : summary.items_used?.find(item => item.id === stack.id)?.count ?? 0;
    return { ...stack, count: Math.max(0, stack.count - spent) };
  }).filter(stack => stack.count > 0);
  const removed = save.party.filter(m => !party.includes(m)).map(m => m.character);
  const setups = save.setups.filter(row => !removed.includes(row.character));
  const record = { scene_id: save.scene_id, outcome, turns: telling ? null : turns, down, dead, lineup, ...telling, ...recordOptions(save, summary) };
  const { resting, paid } = recovery(save, lineup, dead, down, summary, rewards(save, battle, record));
  const progress = save.progress.filter(p => !removed.includes(p.character))
    .map(row => paid.find(r => r.before === row)?.after ?? row);
  const next = enterStoryScene(story, {
    ...save, progress, party, notes, bag, setups, resting,
    gold: outcome === "victory" ? balance(save.gold, storyGold(battle)) : save.gold,
    scene_id: destination(battle[outcome], { down, dead }), line_index: 0, updated_at: now,
    battles: [...save.battles, record],
  }, currentScene(story, save).chapter, save.scene_id);
  return { save: next, paid };
}

export function continueStory(...args: Parameters<typeof continueBattle>) {
  return continueBattle(...args).save;
}

// The scene determines which history to consume. Only jumps can loop without consuming a record.
export function fitsStory(story: Story, save: SavedStory, verified?: Map<string, string[]>, entered?: Set<string>) {
  if ((!story.party && save.progress.length) || save.progress.some(row => !story.characters.some(c => c.id === row.character))) return false;
  if (save.setups.some(row => !story.characters.some(c => c.id === row.character))) return false;
  if (save.story_id !== story.id || !pinsFit(story, save)) return false;
  if (save.remembered.some(id => !story.scenes.some(s => s.id === id))) return false;
  for (const note of save.notes) {
    if (save.deleted.includes(note.id)) return false;
    if (note.kind === "person" && note.character_id &&
        !story.characters.some(c => c.id === note.character_id)) return false;
  }
  const route = replayParty(story, save, false, verified, entered);
  if (!route || (story.party && !route.party.some(m => m.protagonist))) return false;
  for (const scene of story.scenes) {
    if (!scene.remember?.some(e => e.type === "recruit" || e.type === "leave")) continue;
    if (route.applied.has(scene.id) !== save.remembered.includes(scene.id)) return false;
  }
  if (route.party.length !== save.party.length || route.party.some((m, i) => {
    const saved = save.party[i];
    return saved.character !== m.character || saved.unit !== m.unit || saved.weapon !== m.weapon || saved.protagonist !== m.protagonist;
  })) return false;
  const { lines, next } = currentScene(story, save);
  if (save.line_index < lines.length) return !save.finished;
  if (save.line_index !== lines.length) return false;
  return save.finished ? next.type === "end" : next.type === "choices" || next.type === "battle" || next.type === "chapter_end";
}

export function replayParty(story: Story, save: SavedStory, legacy = false, verified?: Map<string, string[]>, entered?: Set<string>) {
  const scenes = new Map(story.scenes.map(scene => [scene.id, scene]));
  let id = story.start;
  let previous: string | undefined;
  let choices = 0;
  let battles = 0;
  let quest = 0;
  const lost: string[] = [];
  const jumps = new Set<string>();
  let party = story.party ?? [];
  const applied = new Set<string>();
  const records: SavedStory["battles"] = [];
  function settleQuests(before: boolean) {
    while (quest < save.quest_log.length) {
      const q = save.quest_log[quest];
      if (q.scene_id !== id || q.choices !== choices || q.battles !== battles || !!q.before !== before) break;
      const hero = party.find(m => m.protagonist)?.character;
      if (!battles || !hero || !q.lineup.length || q.lineup.some(who => !party.some(m => m.character === who)) ||
          q.dead.includes(hero) || [...q.dead,...q.down].some(who => !q.lineup.includes(who))) return false;
      party = survivors(party,q.dead);
      lost.push(...q.dead);
      quest++;
    }
    return true;
  }
  function reached() {
    return id === save.scene_id && choices === save.choices.length && battles === save.battles.length &&
      quest === save.quest_log.length;
  }
  while (true) {
    const scene = scenes.get(id);
    if (!scene) return null;
    if (!settleQuests(true)) return null;
    if (save.after !== undefined && reached()) break;
    entered?.add(id);
    if (!applied.has(id) && scene.remember?.some(e => e.type === "recruit" || e.type === "leave")) {
      party = survivors(changeParty(party, scene.remember), lost);
      applied.add(id);
    }
    if (!settleQuests(false)) return null;
    if (reached()) break;
    previous = id;
    const next = scene.next;
    if (!next || next.type === "end") return null;
    if (next.type === "goto" || next.type === "chapter_end") {
      const step = JSON.stringify([id, applied.size, quest]);
      if (jumps.has(step)) return null;
      jumps.add(step);
      // Later choices and casualties must not change an earlier reaction.
      id = sceneDestination(next.scene, {
        party, battles: records, choices: save.choices.slice(0, choices), quest_log: save.quest_log.slice(0, quest),
      });
      continue;
    }
    jumps.clear();
    if (next.type === "battle") {
      const record = save.battles[battles++];
      if (record?.scene_id !== id) return null;
      // A new optional recruit need not have fought in a battle saved before 1.6.
      const fallen = [...record.down, ...record.dead];
      const lineup = legacy ? defaultLineup(party, next).filter(id =>
        story.party?.some(m => m.character === id) || fallen.includes(id) ||
        party.some(m => m.character === id && mandatory(m, next))) : record.lineup;
      if (story.party && !validLineup(party, next, lineup)) return null;
      const cast = story.party ? lineup : Object.values(next.cast ?? {});
      if (fallen.some(character => !cast.includes(character) && !others(next).includes(character) && !verified?.get(id)?.includes(character))) return null;
      if (record.told) {
        if (party.some(m => m.protagonist && record.dead.includes(m.character))) return null;
        lost.push(...record.dead.filter(id => lineup.includes(id)));
      }
      party = survivors(party, record.dead);
      records.push({ ...record, lineup });
      id = destination(next[record.outcome], record);
    } else {
      const record = save.choices[choices++];
      if (record?.scene_id !== id) return null;
      const choice = next.choices.find(option => option.id === record.choice_id);
      if (!choice) return null;
      id = choice.goto;
    }
  }
  if (quest !== save.quest_log.length) return null;
  return { party, battles: records, applied, previous };
}

// Derive the previous scene from the route, never from an untrusted save ID.
export function repairStop(story: Story, save: SavedStory, verified?: Map<string, string[]>) {
  if (save.after === undefined) return save;
  const { after, ...entered } = save;
  const scene = currentScene(story, save);
  if (!scene || save.line_index || save.finished) return entered;
  const visited = new Set<string>();
  const previous = replayParty(story, save, false, verified, visited)?.previous;
  if (!previous || (!visited.has(scene.id) && save.remembered.includes(scene.id))) return entered;
  const from = story.scenes.find(s => s.id === previous);
  if (previous === after && scene.at && !isCarried(scene) && from?.at !== scene.at) return save;
  // Even a damaged stop must not bypass a recruit, gift or chapter change.
  return openStory(story, { ...save, after: previous });
}
