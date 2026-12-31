import { available, afterBattle, type Told } from "./telling";
import { newDay } from "./quests";
import { atEntry, rewards, recordOptions, type BattleOptions } from "./progress";
import { changeParty, defaultLineup, mandatory, survivors, unitId, validLineup } from "./party";
import { enterScene, startingMemory, writeRecap } from "./notes";
import type { BattleSummary } from "../translate/battleSummary";
import battles from "../../data/battles/index.json";
import type { BattleInstruction, SavedStory, Story, StoryLine } from "./schema";

import { pinDisplayed, pinsFit } from "./pins";

export function enterStoryScene(story: Story, save: SavedStory, previousChapter?: string) {
  const entered = enterScene(story, save);
  const gone = [...save.quest_log.flatMap(q => q.dead), ...save.battles.flatMap(b => b.told ? b.dead.filter(id => b.lineup.includes(id)) : [])];
  const present = gone.length ? { ...entered, party: survivors(entered.party, gone) } : entered;
  const resting = save.resting.filter(r => present.party.some(m => m.character === r.character));
  const next = atEntry(story, save, pinDisplayed(story, { ...present, resting }, true), previousChapter);
  const setups = next.setups.map(row => (row.worn || row.locked) && !next.party.some(m => m.character === row.character)
    ? { ...row, worn: undefined, locked: undefined } : row);
  const chapter = currentScene(story, next).chapter;
  const quests = next.quests.chapter === chapter ? next.quests :
    { ...next.quests, chapter, board: next.quests.board.filter(o => o.quest === next.quests.pinned) };
  const { tried, ...arrived } = next;
  return { ...arrived, setups, quests };
}

export function startStory(story: Story, now: string, mode: SavedStory["mode"] = "standard", story_mode = false,
  storyteller: SavedStory["storyteller"] = "dawn"): SavedStory {
  return enterStoryScene(story, {
    ...startingMemory(story), ...newDay(story.id,now), gear: [],
    schema_version: "1.15", storyteller, requests: [], mode_changed: false, story_mode, resting: [], rest_days: [], progress: [], mode, setups: [], party: story.party ?? [], bag: story.bag ?? [],
    pins: [], attempted_pins: [], battles: [], story_id: story.id, scene_id: story.start,
    line_index: 0, choices: [], finished: false, updated_at: now,
  });
}

export function currentScene(story: Story, save: SavedStory) {
  return story.scenes.find(scene => scene.id === save.scene_id)!;
}

// One past the last line denotes a prompt, battle or end card.
export function currentLine(story: Story, save: SavedStory): StoryLine | null {
  if (save.finished || pendingBattle(story, save)) return null;
  const { lines } = currentScene(story, save);
  return lines[save.line_index] ?? lines.at(-1)!;
}

export function earlierLines(story: Story, save: SavedStory): StoryLine[] {
  const { lines } = currentScene(story, save);
  const count = save.finished || pendingBattle(story, save) ? lines.length : Math.min(save.line_index, lines.length - 1);
  const history = lines.slice(0, count);
  const last = save.choices.at(-1);
  if (last) {
    const next = story.scenes.find(scene => scene.id === last.scene_id)?.next;
    if (next?.type === "choices") {
      const choice = next.choices.find(option => option.id === last.choice_id);
      if (choice?.goto === save.scene_id) {
        history.unshift({ speaker: "char_player", expression: "neutral", text: choice.text });
      }
    }
  }
  return history;
}

export function visibleChoices(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return next.type === "choices" && save.line_index === lines.length ? next.choices : [];
}

export function ending(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  return save.finished && next.type === "end" ? next.ending : null;
}

export function advance(story: Story, save: SavedStory, now: string): SavedStory {
  const { lines, next } = currentScene(story, save);
  if (save.line_index >= lines.length) return save;
  const index = save.line_index + 1;
  if (index === lines.length && next.type === "goto") {
    return enterStoryScene(story, { ...save, scene_id: next.scene, line_index: 0, updated_at: now }, currentScene(story, save).chapter);
  }
  const advanced = {
    ...save, line_index: index, updated_at: now,
    finished: index === lines.length && next.type === "end",
  };
  if (advanced.finished && next.type === "end" && next.recap) return writeRecap(advanced, next.recap, true);
  return pinDisplayed(story, advanced, true);
}

export function choose(story: Story, save: SavedStory, id: string, now: string): SavedStory {
  const choice = visibleChoices(story, save).find(option => option.id === id);
  if (!choice) return save;
  return enterStoryScene(story, {
    ...save, scene_id: choice.goto, line_index: 0, updated_at: now,
    choices: [...save.choices, { scene_id: save.scene_id, choice_id: id }],
  }, currentScene(story, save).chapter);
}

export function endingRecap(story: Story, save: SavedStory) {
  const { next } = currentScene(story, save);
  if (!save.finished || next.type !== "end") return undefined;
  return save.recaps.find(r => r.chapter === next.recap?.chapter);
}

export function pendingBattle(story: Story, save: SavedStory) {
  const { lines, next } = currentScene(story, save);
  return next.type === "battle" && save.line_index === lines.length && !save.finished ? next : null;
}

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
  story: Story, save: SavedStory, summary: Pick<BattleSummary, "outcome" | "unit_fates"> & BattleOptions & { turns: number | null; telling?: Told; items_used?: SavedStory["bag"]; items_left?: SavedStory["bag"] }, now: string,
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
  const paid = rewards(save, battle, record);
  const progress = save.progress.filter(p => !removed.includes(p.character))
    .map(row => paid.find(r => r.before === row)?.after ?? row);
  const next = enterStoryScene(story, {
    ...save, progress, party, notes, bag, setups, resting: afterBattle(save.resting, lineup, dead, down, telling),
    scene_id: destination(battle[outcome], { down, dead }), line_index: 0, updated_at: now,
    battles: [...save.battles, record],
  }, currentScene(story, save).chapter);
  return { save: next, paid };
}

export function continueStory(...args: Parameters<typeof continueBattle>) {
  return continueBattle(...args).save;
}

// The scene determines which history to consume. Only jumps can loop without consuming a record.
export function fitsStory(story: Story, save: SavedStory, verified?: Map<string, string[]>) {
  if ((!story.party && save.progress.length) || save.progress.some(row => !story.characters.some(c => c.id === row.character))) return false;
  if (save.setups.some(row => !story.characters.some(c => c.id === row.character))) return false;
  if (save.story_id !== story.id || !pinsFit(story, save)) return false;
  if (save.remembered.some(id => !story.scenes.some(s => s.id === id))) return false;
  for (const note of save.notes) {
    if (save.deleted.includes(note.id)) return false;
    if (note.kind === "person" && note.character_id &&
        !story.characters.some(c => c.id === note.character_id)) return false;
  }
  const route = replayParty(story, save, false, verified);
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
  return save.finished ? next.type === "end" : next.type === "choices" || next.type === "battle";
}

export function replayParty(story: Story, save: SavedStory, legacy = false, verified?: Map<string, string[]>) {
  const scenes = new Map(story.scenes.map(scene => [scene.id, scene]));
  let id = story.start;
  let choices = 0;
  let battles = 0;
  let quest = 0;
  const lost: string[] = [];
  const jumps = new Set<string>();
  let party = story.party ?? [];
  const applied = new Set<string>();
  const records: SavedStory["battles"] = [];
  while (true) {
    const scene = scenes.get(id);
    if (!scene) return null;
    if (!applied.has(id) && scene.remember?.some(e => e.type === "recruit" || e.type === "leave")) {
      party = survivors(changeParty(party, scene.remember), lost);
      applied.add(id);
    }
    // Process successive days at the same scene after its one-time party changes.
    while (quest < save.quest_log.length) {
      const q = save.quest_log[quest];
      if (q.scene_id !== id || q.choices !== choices || q.battles !== battles) break;
      const hero = party.find(m => m.protagonist)?.character;
      // The playtest mode can change between quests. Validate the party at the time,
      // without interpreting a past outcome using today’s mode.
      if (!battles || !hero || !q.lineup.length || q.lineup.some(who => !party.some(m => m.character === who)) ||
          q.dead.includes(hero) || [...q.dead,...q.down].some(who => !q.lineup.includes(who))) return null;
      party = survivors(party,q.dead);
      lost.push(...q.dead);
      quest++;
    }
    if (id === save.scene_id && choices === save.choices.length && battles === save.battles.length) break;
    const next = scene.next;
    if (!next || next.type === "end") return null;
    if (next.type === "goto") {
      if (jumps.has(id)) return null;
      jumps.add(id);
      id = next.scene;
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
  return { party, battles: records, applied };
}
