import type { Point } from "./projection";
import type { BattleState, BattleUnit, Tile } from "../core/battleState";
import { fortifyGroup } from "../core/skills";
import { frontTiles } from "../core/facing";
import { itemsById } from "../../translate/itemRegistry";
import { presentations } from "../../translate/skillRegistry";
import { fallback, type Presentation } from "../../translate/presentation";
import type { EffectView } from "./playback";
import { feedbackSince } from "./feedback";

type Event = BattleState["log"][number];
type Clip = {
  user: BattleUnit;
  presentation: Presentation;
  event?: Event;
  target?: BattleUnit;
  centre?: Tile;
  tiles?: Tile[];
};

function lookup(id?: string) {
  return (id && presentations.get(id)) || fallback;
}

// These transitions may have no event. Ignore the descriptive log entries so we play once.
export function starts(before: BattleState, after: BattleState) {
  const clips: Clip[] = [];
  // Undoing a Wait can restore an already cast channel and the units it hit.
  if (after.log.length < before.log.length) return clips;
  for (const user of after.units) {
    const old = before.units.find(u => u.id === user.id);
    if (!old) continue;
    for (const skill of user.skills) {
      if (["fortify", "aegis", "elemental_shield", "ice_illusion"].includes(skill.effect.type) && Object.hasOwn(user.cooldowns, skill.id) && !Object.hasOwn(old.cooldowns, skill.id)) {
        clips.push({ user, presentation: lookup(skill.id) });
      }
    }
    // A guarded strike already plays through its logged attack.
    const guardedHit = user.skills.some(s => s.guard && Object.hasOwn(user.cooldowns, s.id) && !Object.hasOwn(old.cooldowns, s.id));
    const effect = user.confronting && !old.confronting ? "confront"
      : user.shield && !old.shield && !guardedHit ? "shield"
      : user.recovery && !old.recovery ? "recovery"
      : user.stealth?.hidden && !old.stealth?.hidden ? "stealth" : null;
    if (effect) {
      const skill = user.skills.find(s => s.effect.type === effect &&
        (s.effect.type !== "shield" || !!s.effect.hold === !!user.shield?.holding));
      clips.push({ user, presentation: lookup(skill?.id), tiles: frontTiles(user) });
    }
    if (user.channel && !old.channel) clips.push({ user, presentation: lookup(user.channel.skillId) });
  }
  return clips;
}

export function eventClip(before: BattleState, after: BattleState, event: Event): Clip | null {
  if (event.type === "form") {
    const user = before.units.find(u => u.id === event.unitId)!;
    return { user, event, presentation: lookup(user.skills.find(s => s.effect.type === "summon")?.id),
      centre: user, tiles: [user] };
  }
  if (event.type === "dispel" || event.type === "summon") {
    const user = after.units.find(u => u.id === event.unitId)!;
    const skill = user.skills.find(s => s.effect.type === event.type);
    return { user, event, presentation: lookup(skill?.id), centre: event.square, tiles: [event.square] };
  }
  if (event.type !== "aid" && event.type !== "cast" && event.type !== "attack" && event.type !== "heal" &&
      event.type !== "revive" && event.type !== "item" && event.type !== "recovered") return null;
  if (event.type === "attack" && !event.skill) return null;
  const id = event.type === "cast" ? event.casterId : event.type === "attack" ? event.attackerId : event.unitId;
  const user = after.units.find(u => u.id === id)!;
  if (event.type === "recovered") {
    return { user, event, presentation: lookup(user.skills.find(s => s.effect.type === "recovery")?.id) };
  }
  const target = "targetId" in event ? before.units.find(u => u.id === event.targetId) : undefined;
  if (event.type === "item") {
    const revive = itemsById.get(event.itemId)?.effect.type === "revive";
    return { user, event, target, presentation: {
      pose: "cast", effects: [{ type: "pulse", on: "target", color: revive ? "gold" : "heal" }],
    } };
  }
  // Both bashes share a display name. Resolve it within the caster's own loadout.
  const original = before.units.find(u => u.id === id);
  const presentation = lookup((user.skills.find(s => s.name === event.skill) ?? original?.skills.find(s => s.name === event.skill))?.id);
  return event.type === "cast"
    ? { user, event, presentation, centre: event.centre, tiles: event.tiles }
    : { user, event, presentation, target };
}

export async function playClip(view: EffectView, clip: Clip, before: BattleState,
  after: BattleState, stopped: () => boolean) {
  const { user, target, event, presentation, tiles = [] } = clip;
  const { kit } = view;
  const release = event?.type === "cast" && event.released && presentation.release;
  const tick = event?.type === "recovered";
  const effects = release || presentation.effects;
  const aim = clip.centre ?? target ?? user;
  const current = (id: string) => after.units.find(u => u.id === id)!;
  const hits = event?.type === "attack" ? [event] : event?.type === "cast" ? event.hits : [];
  const sword = event?.type === "cast" && event.hits.find(h => h.sword);
  const fire = event?.type === "cast" && sword ? { ...event, hits: event.hits.filter(h => !h.sword) } : event;
  const pops = fire ? feedbackSince(before, after, [fire]) : [];
  let reaction: Promise<void> | undefined;

  async function react(square?: Tile) {
    const targets = square ? hits.filter(hit => {
      const unit = before.units.find(u => u.id === hit.targetId);
      return unit?.row === square.row && unit.column === square.column;
    }) : hits;
    if (square && !targets.length) return;
    const numbers = square && fire?.type === "cast"
      ? feedbackSince(before, after, [{ ...fire, hits: targets }]) : pops;
    if (numbers.length) view.numbers(numbers);
    await Promise.all(targets.map(async hit => {
      const victim = current(hit.targetId);
      if (hit.immune || hit.statusOnly || hit.cleansed || hit === sword) return;
      await view.hurt(victim, hit.targetHpAfter);
      if (!stopped() && !hit.targetHpAfter) await view.fall(victim);
    }));
    if (targets.some(hit => hit.burn) && !stopped()) {
      const attacker = current(user.id);
      await view.hurt(attacker, attacker.hp);
      if (!stopped() && !attacker.hp) await view.fall(attacker);
    }
  }

  function impact() {
    if (!stopped()) reaction ??= react();
  }

  async function sequence(start?: Point) {
    const concurrent: Promise<void>[] = [];
    for (const effect of effects) {
      if (stopped()) return;
      switch (effect.type) {
        case "projectile":
          if (start) await kit.projectile(user, aim, effect.style, effect.color, undefined, start);
          else await kit.projectile(user, aim, effect.style, effect.color);
          if (!clip.centre) impact();
          break;
        case "burst":
          concurrent.push(kit.burst(target ? [target] : tiles, effect.color));
          impact();
          break;
        case "arc":
          await kit.arc(tiles, effect.color, impact, user.id);
          break;
        case "pulse":
          if (effect.on === "group") {
            await Promise.all(fortifyGroup(after, user).map(u => kit.pulse(u, effect.color, false)));
            break;
          }
          if (effect.on === "target" || !target || target.id === user.id) impact();
          await kit.pulse(effect.on === "target" && target ? target : user, effect.color, tick);
          break;
        case "shake":
          impact();
          concurrent.push(kit.shake(effect.style));
          break;
        case "shove":
          impact();
          await reaction;
          if (!stopped() && target && event?.type === "attack" && event.pushed) {
            await kit.shove(target, current(target.id));
          }
          break;
      }
    }
    impact();
    await Promise.all([...concurrent, reaction]);
  }

  if (event?.type === "cast" && user.faction === "enemy") await view.flash(tiles);
  if (stopped()) return;
  if (!release && !tick) {
    const color = effects.find(e => "color" in e)?.color ?? "gold";
    if (presentation.pose === "strike") {
      if (event?.type === "cast" && effects[0]?.type === "arc" && view.sweep) {
        if (await view.sweep(user, tiles, react) || stopped()) return;
      }
      return view.strike(user, aim, effects.some(e => e.type === "projectile"), sequence, true);
    }
    if (presentation.pose === "guard") await view.guard(user);
    else {
      const kind = event?.type === "heal" ? "mend"
        : event?.type === "cast" && !event.landing && !event.released ? "harm"
        : (event?.type === "item" || event?.type === "revive" || event?.type === "aid") &&
          target && target.id !== user.id ? "help" : undefined;
      if (kind && view.spell && (await view.spell(user, kind, color, sequence) || stopped())) return;
      await view.cast(user, color);
    }
  }
  if (!stopped()) await sequence();
  if (stopped() || event?.type !== "cast" || !event.landing) return;
  if (event.origin.column !== user.column || event.origin.row !== user.row) {
    await view.walk(user, [event.origin, event.landing], true);
  }
  if (stopped() || !sword) return;
  const victim = current(sword.targetId);
  await view.strike(user, victim, false, async () => {
    if (stopped()) return;
    view.numbers([{ unit: victim, amount: -sword.damage, delay: 0 }]);
    await view.hurt(victim, sword.targetHpAfter);
    if (!stopped() && !sword.targetHpAfter) await view.fall(victim);
  }, true);
}
