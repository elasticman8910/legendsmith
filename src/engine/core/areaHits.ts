import type { Skill } from "../../translate/skillRegistry";
import { areaTiles } from "./area";
import { isInBattle, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { chargeImpact } from "./charge";
import { challengedBy, circleEffects } from "./circleEffects";
import { attackSource, distance, skillImpact } from "./combat";
import { conduct } from "./elements";
import type { Facing } from "./facing";
import { wardStatuses } from "./hybridStrikes";
import { orderedImpacts } from "./impact";
import { splitHits } from "./lifelink";
import { previewPounce } from "./pounce";
import { previewBlink, previewRush } from "./pureStrikes";
import { purification } from "./purify";
import { rangerHits } from "./ranger";
import { rideImpact } from "./rideThrough";
import { canChill } from "./runes";
import { pathPlan, type PathPlan } from "./spellstrike";
import { blocksStatus } from "./statusEffects";
import { wallHit, wallStrike } from "./wall";

// Recount the landing area, including a followed unit's new surroundings.
function spellFocus(user: BattleUnit, skill: Skill, targets: BattleUnit[], follow?: string) {
  const effect = skill.effect;
  const focus = user.skills.find(s => s.effect.type === "focus")?.effect;
  const lock = follow ?? (user.channel?.target.kind === "unit" ? user.channel.target.unitId : undefined);
  const bonus = focus?.type !== "focus" || effect.type !== "damage" || !("magic" in effect) ? 0
    : lock ? (targets.length === 1 && targets[0].id === lock ? focus.solo - 1 : 0)
    : targets.filter(t => t.faction !== user.faction).length * focus.bonus;
  const label = lock ? "Focus ×" + (1 + bonus) : "Focus +" + Math.round(bonus * 100) + "%";
  return { bonus, label };
}

export function areaHits(state: BattleState, user: BattleUnit, skill: Skill, centre: Tile, plan?: PathPlan, direction?: Facing, follow?: string, released = false) {
  const { area, effect } = skill;
  if (area && (effect.type === "prayer" || effect.type === "challenge")) {
    const tiles = areaTiles(centre, area);
    return circleEffects(user, state.units.filter(u => isInBattle(u) && tiles.some(t => !distance(t, u))), effect.type === "prayer");
  }
  if (!area || (effect.type !== "damage" && effect.type !== "chill")) return [];
  if (area.shape === "blink") return previewBlink(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "rush") return previewRush(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "whirlwind") user = { ...user, column: centre.column, row: centre.row };
  if (area.shape === "pounce") return previewPounce(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "ride_through") return rideImpact(state, user, skill, centre)?.hits ?? [];
  if (area.shape === "charge") return chargeImpact(state, user, skill, centre)?.hits ?? [];
  const tiles = area.shape === "path"
    ? (plan ?? pathPlan(state, user, skill, centre))?.tiles ?? []
    : areaTiles(centre, area, user, direction ?? user.channel?.direction, state.units, state.rubble);
  const targets = state.units.filter(unit => (area.shape !== "whirlwind" || unit.id !== user.id) && isInBattle(unit) && tiles.some(t => distance(unit, t) === 0) &&
      !(skill.sacrifice && unit.id === user.id) &&
      (unit.faction !== user.faction || skill.cleanse || (state.rules.friendly_fire && effect.type === "damage")))
    .sort((a, b) => a.row - b.row || a.column - b.column);
  // Challenge restricts starting an attack, never a countdown already in flight.
  if (effect.type === "damage" && !released && challengedBy(user) && !user.channel && !targets.some(t => t.id === user.challenged)) return [];
  if (area.shape === "charged" || area.shape === "volley") return rangerHits(state, user, area, centre, targets);
  if (area.shape === "smite" || (area.shape === "line" && area.chain)) {
    const index = (u: BattleUnit) => tiles.findIndex(t => !distance(u, t));
    targets.sort((a, b) => index(a) - index(b));
  } else if (skill.element === "lightning") targets.sort((a, b) => distance(user, a) - distance(user, b));
  const { bonus, label } = spellFocus(user, skill, targets, follow);
  const hits = orderedImpacts(attackSource(state, user), targets, (source, unit) => {
    if (effect.type === "chill") {
      if (blocksStatus(unit, "chill")) return { hit: unit, damage: 0, targetHpAfter: unit.hp,
        defeats: false, friendly: false, statusOnly: true, blockedStatus: "Chill" };
      if (!canChill(unit)) return { hit: unit, damage: 0, targetHpAfter: unit.hp,
        defeats: false, friendly: false, immune: true };
      return { hit: unit, damage: 0, targetHpAfter: unit.hp, defeats: false, friendly: false,
        statusOnly: true, chillHits: effect.stacks, ...(unit.dazzled && { extendsDazzle: true as const }) };
    }
    if (skill.cleanse && unit.faction === source.faction) {
      const { cleared, healed } = purification(source, unit, "dispel");
      return { hit: unit, damage: 0, targetHpAfter: unit.hp + healed, defeats: false, friendly: true,
        cleansed: true, cleared, healed };
    }
    if (wallStrike(area, user.weapon) && !distance(unit,centre)) return wallHit(source, unit, effect);
    const edge = area.shape === "front" ? source.edge?.weapon : source.edge?.spell;
    const hit = skillImpact(source, unit, effect, unit, skill.contact, skill.element, false, edge, bonus);
    if (bonus) hit.focus = label;
    if (skill.cleanse && !hit.immune) hit.cleared = purification(source, unit, "dispel").cleared;
    if (skill.silence && !hit.defeats) {
      if (blocksStatus(unit, "silencePhases")) hit.blockedStatus = "Silence";
      else hit.silenced = true;
    }
    if (skill.chill && !hit.immune) {
      if (blocksStatus(unit, "chill")) hit.blockedStatus = "Chill";
      else hit.chillHits = skill.chill;
    }
    return hit;
  });
  splitHits(state, user, hits);
  for (const hit of hits) wardStatuses(hit);
  conduct(state, hits, user, skill.element === "lightning");
  return hits;
}
