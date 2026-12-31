import { available } from "./telling";
import { fitCast } from "../translate/encounter";
import type { BattleSummary } from "../translate/battleSummary";
import type { BattleInstruction, SavedStory, Story } from "./schema";
import { defaultLineup, unitId } from "./party";
import { casualties, continueBattle, pendingBattle } from "./reader";

type Outcome = BattleSummary["outcome"];
type Field = {
  units: readonly { id: string; name: string; faction: string }[];
};

export function limitTurns(turns: number) {
  return Math.max(1, Math.min(99, Math.trunc(turns)));
}

export function skipLineup(story: Story, save: SavedStory, battle: BattleInstruction) {
  if (!story.party) {
    return Object.entries(battle.cast ?? {}).map(([id, character]) => ({
      id, character, name: character === "char_player" ? "You" : story.characters.find(c => c.id === character)!.name,
    }));
  }
  return defaultLineup(available(save.party, battle, save.resting, true), battle).map(character => {
    const member = save.party.find(m => m.character === character)!;
    const name = member.protagonist ? "You" : story.characters.find(c => c.id === character)!.name;
    return { id: unitId(member), character, name };
  });
}

export function otherFighters(battle: BattleInstruction) {
  const fight = battle.encounter;
  const guests = fight?.guests.map(g => g.character) ?? battle.guests ?? [];
  const cast = fight?.cast ? fitCast(fight, battle.lineup?.max ?? 4) : [];
  return [
    ...guests.map(character => ({ character, enemy: false })),
    ...cast.flatMap(({ entry }) => entry.character ? [{ character: entry.character, enemy: true }] : []),
  ];
}

export function canSkip(save: SavedStory, outcome: Outcome, dead: string[], battle?: BattleInstruction, down: string[] = []) {
  const fight = battle?.encounter;
  if (fight && !fight.cast) return false;
  const fallen = [...down, ...dead];
  if (outcome === "victory") {
    if (fight?.guests.some(g => g.must_stand && fallen.includes(g.character))) return false;
    const leader = fight?.goal.type === "defeat_leader" && fight.cast.find(e => e.leader)?.character;
    if (leader && !fallen.includes(leader)) return false;
  }
  if (save.mode === "easy") return dead.every(id => fight?.cast.some(e => e.character === id));
  return outcome === "victory" && !save.party.some(m => m.protagonist && dead.includes(m.character));
}

export function skipBattle(...args: Parameters<typeof skipWithRewards>) {
  return skipWithRewards(...args).save;
}

export function skipWithRewards(story: Story, save: SavedStory, outcome: Outcome, turns: number,
  down: string[], now: string, dead: string[] = []) {
  const battle = pendingBattle(story, save);
  if (!battle || !canSkip(save, outcome, dead, battle, down)) return { save, paid: [] };
  const fighters = [...skipLineup(story, save, battle),
    ...otherFighters(battle).map(({ character }) => ({ id: character, character }))];
  const unit_fates = Object.fromEntries(fighters.map(({ id, character }) =>
    [id, dead.includes(character) ? "dead" : down.includes(character) ? "down" : "standing"] as const));
  return continueBattle(story, save, { outcome, turns: limitTurns(turns), unit_fates }, now);
}

export function skippedResult(save: SavedStory, battle: BattleInstruction, title: string) {
  const { scene_id, outcome, turns, lineup, down, dead } = save.battles.at(-1)!;
  return {
    skipped: true, scene: scene_id, battle: battle.battle, title, difficulty: battle.encounter?.difficulty, mode: save.mode,
    outcome, turns, lineup: lineup.length ? lineup : Object.values(battle.cast ?? {}), down, dead,
  };
}

export function battleResult(save: SavedStory, battle: BattleInstruction, title: string, field: Field,
  chosen: string[] | null, summary: BattleSummary) {
  const { outcome, turns, unit_fates } = summary;
  const lineup = chosen ?? Object.values(battle.cast ?? {});
  const { down, dead } = casualties(save, battle, lineup, unit_fates);
  const visible = new Map(field.units.map(unit => [unit.id, unit]));
  const units = summary.schema_version === "1.4" ? summary.units : Object.entries(unit_fates).map(([id, fate]) => {
    const unit = visible.get(id);
    return unit ? { id, name: unit.name, side: unit.faction, fate } : { id, fate };
  });
  const key_events = summary.key_events.map(({ tag, unit_id, detail }) => {
    const unit = visible.get(unit_id);
    return unit ? { tag, unit_id, name: unit.name, detail } : { tag, unit_id, detail };
  });
  return {
    scene: save.scene_id, battle: battle.battle, title, difficulty: battle.encounter?.difficulty, mode: save.mode,
    outcome, turns, lineup, down, dead, units, key_events,
    ...(summary.schema_version === "1.4" && summary.enemy_shift && { enemy_shift: summary.enemy_shift }),
    items_used: summary.items_used,
    items_left: summary.items_left,
  };
}

export type RememberedBattle = {
  story_id: string;
  count: number;
  result: ReturnType<typeof battleResult> | ReturnType<typeof skippedResult>;
};

export function battleText(result: ReturnType<typeof battleResult>) {
  return "LEGENDSMITH BATTLE v1\n" + JSON.stringify(result, null, 2);
}
