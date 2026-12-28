import type { BattleSummary } from "../translate/battleSummary";
import type { BattleInstruction, SavedStory, Story } from "./schema";
import { defaultLineup, survivors, unitId } from "./party";
import { continueStory, pendingBattle } from "./reader";

type Outcome = BattleSummary["outcome"];
type Field = {
  rules: { defeat_rule: "fainted" | "downed" | "death" };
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
  return defaultLineup(save.party, battle).map(character => {
    const member = save.party.find(m => m.character === character)!;
    const name = member.protagonist ? "You" : story.characters.find(c => c.id === character)!.name;
    return { id: unitId(member), character, name };
  });
}

export function canSkip(save: SavedStory, battle: BattleInstruction, fallen: string[]) {
  return !save.party.length || survivors(save.party, battle, fallen).some(m => m.protagonist);
}

export function skipBattle(story: Story, save: SavedStory, outcome: Outcome, turns: number,
  fallen: string[], now: string) {
  const battle = pendingBattle(story, save);
  if (!battle || !canSkip(save, battle, fallen)) return save;
  const fighters = skipLineup(story, save, battle);
  const unit_fates = Object.fromEntries(fighters.map(({ id, character }) =>
    [id, fallen.includes(character) ? "dead" : "standing"] as const));
  return continueStory(story, save, { outcome, turns: limitTurns(turns), unit_fates }, now);
}

export function skippedResult(save: SavedStory, battle: BattleInstruction, title: string, field: Field) {
  const { scene_id, outcome, turns, lineup, fallen } = save.battles.at(-1)!;
  return {
    skipped: true, scene: scene_id, battle: battle.battle, title, defeat_rule: field.rules.defeat_rule,
    outcome, turns, lineup: lineup.length ? lineup : Object.values(battle.cast ?? {}), fallen,
  };
}

export function battleResult(save: SavedStory, battle: BattleInstruction, title: string, field: Field,
  chosen: string[] | null, summary: BattleSummary) {
  const { outcome, turns, unit_fates } = summary;
  const lineup = chosen ?? Object.values(battle.cast ?? {});
  // Fallen characters follow saved party order even when required members fought first.
  const fallen = chosen
    ? save.party.filter(m => chosen.includes(m.character) && unit_fates[unitId(m)] === "dead").map(m => m.character)
    : Object.entries(battle.cast ?? {}).filter(([id]) => unit_fates[id] === "dead").map(([, c]) => c);
  const visible = new Map(field.units.map(unit => [unit.id, unit]));
  const units = Object.entries(unit_fates).map(([id, fate]) => {
    const unit = visible.get(id);
    return unit ? { id, name: unit.name, side: unit.faction, fate } : { id, fate };
  });
  const key_events = summary.key_events.map(({ tag, unit_id, detail }) => {
    const unit = visible.get(unit_id);
    return unit ? { tag, unit_id, name: unit.name, detail } : { tag, unit_id, detail };
  });
  return {
    scene: save.scene_id, battle: battle.battle, title, defeat_rule: field.rules.defeat_rule,
    outcome, turns, lineup, fallen, units, key_events,
    items_used: summary.schema_version === "1.2" ? summary.items_used : [],
    items_left: summary.schema_version === "1.2" ? summary.items_left : [],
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
