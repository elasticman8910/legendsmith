import { brood } from "./summon";
import { blocksStatus } from "./statusEffects";
import { hexTarget } from "./circleEffects";
import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit } from "./battleState";
import { endChannel, releasePreview } from "./channel";
import { spendAction } from "./combat";
import { distance, effectiveResistance } from "./impact";
import { cleanse } from "./purify";
import { isInBattle } from "./resolution";
import { syncBeasts } from "./beasts";
import { healHp } from "./bleed";
import { checkVigils, revive } from "./paladin";
import { activeEffects } from "./status";

export function canAccelerate(unit: BattleUnit) {
  return !!unit.channel?.opponentTurns || Object.keys(unit.cooldowns).length > 0;
}

export function quicken(state: BattleState): BattleState {
  const sources = state.units.filter(u => u.faction === state.phase && isInBattle(u)
    && u.skills.some(s => s.effect.type === "quickening"));
  if (!sources.length) return state;
  const units = state.units.map(u => {
    if (u.faction !== state.phase || !isInBattle(u)) return u;
    const source = sources.find(other => distance(other, u) === 1);
    const effect = source?.skills.find(s => s.effect.type === "quickening")?.effect;
    return effect?.type === "quickening" ? { ...u, quickening: effect.amount } : u;
  });
  return { ...state, units };
}

export function howlTargets(state: BattleState, user: BattleUnit, radius: number) {
  return state.units.filter(u => u.id !== user.id && isInBattle(u) && u.faction === user.faction &&
    (u.wild || u.borrowed || u.companion || (u.creature && !u.creature.element)) && distance(user, u) <= radius);
}

function hasten(hit: BattleUnit, amount: number) {
  const base = hit.haste?.base ?? hit.exactSpeed;
  const bonus = Math.max(hit.haste?.bonus ?? 0, amount);
  const exactSpeed = base + bonus;
  return { ...hit, haste: { base, bonus }, exactSpeed, stats: { ...hit.stats, speed: Math.round(exactSpeed) } };
}

export type SupportChange = {
  brood?: import("./battleState").Tile[];
  howl?: BattleUnit[];
  cost?: number;
  restored?: { unit: BattleUnit; after: number; cleared: string[] }[];
  web?: "rune" | "ward" | "pinned";
  hex?: { before: number; after: number; removed: string[]; blocked: boolean };
  speed?: number;
  cooldowns?: { name: string; before: number; after: number }[];
  release?: ReturnType<typeof releasePreview>;
};

export function previewAid(state: BattleState, user: BattleUnit, hit: BattleUnit, skill: Skill) {
  const effect = skill.effect;
  const support: SupportChange = {};
  let next = state;
  switch (effect.type) {
    case "web": {
      support.web = blocksStatus(hit, "pinned") ? "rune" : hit.ward ? "ward" : "pinned";
      const target = support.web === "rune" ? hit : hit.ward ? { ...hit, ward: false } : { ...hit, pinned: true as const };
      next = { ...state, units: state.units.map(u => u === hit ? target : u) };
      break;
    }
    case "hex": {
      const target = hexTarget(hit, state.phase);
      support.hex = { before: effectiveResistance(hit), after: effectiveResistance(target),
        removed: activeEffects(hit, "helpful").map(e => e.name), blocked: !!hit.ward };
      next = { ...state, units: state.units.map(u => u === hit ? target : u) };
      break;
    }
    case "lifeshare": {
      const cost = Math.ceil(user.maxHp * effect.cost);
      const after = Math.min(hit.maxHp, hit.hp + cost);
      support.cost = cost;
      support.restored = [{ unit: hit, after, cleared: hit.bleed ? ["Bleed"] : [] }];
      const units = state.units.map(u => {
        if (u === user) return { ...u, hp: u.hp - cost };
        if (u === hit) return hit.downed ? revive(hit, after) : healHp(hit, after);
        return u;
      });
      next = syncBeasts(checkVigils({ ...state, units }));
      break;
    }
    case "lifelink":
      next = { ...next, units: state.units.map(u => u === hit ? { ...u, lifelink: user.id }
        : u.lifelink === user.id ? { ...u, lifelink: undefined } : u) };
      break;
    case "sacrifice": {
      const cost = Math.ceil(user.maxHp * effect.cost);
      support.cost = cost;
      const restored: NonNullable<SupportChange["restored"]> = [];
      support.restored = restored;
      const units = state.units.map(u => {
        if (!isInBattle(u) || u.faction !== user.faction || distance(user, u) > 1) return u;
        const after = u === user ? u.hp - cost : Math.min(u.maxHp, u.hp + cost);
        restored.push({ unit: u, after, cleared: activeEffects(u, "harmful").map(e => e.name) });
        return { ...cleanse(u, "harmful"), hp: after };
      });
      next = { ...next, units };
      break;
    }
    case "brood": {
      const plan = brood(state, user, effect);
      support.brood = plan.tiles;
      next = plan.next;
      break;
    }
    case "howl": {
      const targets = howlTargets(state, user, effect.radius);
      const units = state.units.map(u => targets.includes(u) ? hasten(u, user.exactSpeed * effect.fraction) : u);
      support.howl = units.filter((u, i) => u !== state.units[i]);
      next = { ...state, units };
      break;
    }
    case "haste": {
      const buff = hasten(hit, user.exactSpeed * effect.fraction);
      support.speed = buff.stats.speed;
      next = { ...next, units: state.units.map(u => u === hit ? buff : u) };
      break;
    }
    case "time_slip": {
      const cooldowns: BattleUnit["cooldowns"] = {};
      support.cooldowns = Object.entries(hit.cooldowns).map(([id, before]) => {
        const after = Math.max(0, before - 1);
        if (after) cooldowns[id] = after;
        return { name: hit.skills.find(s => s.id === id)?.name ?? id, before, after };
      });
      const faster = { ...hit, cooldowns };
      next = { ...next, units: state.units.map(u => u === hit ? faster : u) };
      break;
    }
    default: return null;
  }
  const event = { type: "aid" as const, turn: state.turn, unitId: user.id, targetId: hit.id, skill: skill.name };
  next = { ...next, log: [...next.log, event] };
  if (effect.type === "time_slip" && hit.channel?.opponentTurns) {
    const faster = next.units.find(u => u.id === hit.id)!;
    support.release = releasePreview(next, faster);
    next = support.release?.result ?? endChannel(next, hit.id, "fizzled");
  }
  return { skill, user, hit, aimed: hit, support, damage: 0, friendly: !!support.release?.friendly, defeats: false,
    targetHpAfter: next.units.find(u => u.id === hit.id)!.hp,
    result: spendAction(next, user.id, hit, skill) };
}
