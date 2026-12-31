import { answerNotes, runeNotes } from "./runeText";
import { elementNames } from "../src/engine/core/creatures";
import { itemsById } from "../src/translate/itemRegistry";
import { mendText, pushText, channelText, silenceText, castText, skillText, label, objectName, shot } from "../src/translate/battleWords";
import type { BattleUnit, BattleState } from "../src/engine/core/battleState";

function eventText(state: Pick<BattleState, "log"> & { units: { id: string; name: string; skills?: BattleUnit["skills"] }[] }) {
  // The outcome has its own heading. Show the action that caused it.
  const event = state.log.at(state.log.at(-1)?.type === "outcome" ? -2 : -1);
  if (!event || event.type === "outcome") return null;
  const name = (id: string) => label(state.units.find(unit => unit.id === id)!.name);
  const survival = (id: string) => state.units.find(u => u.id === id)?.skills?.find(s => s.effect.type === "hold_fast")?.name ?? "Hold Fast";
  function judgmentText(hit: Extract<BattleState["log"][number], { type: "attack" }>) {
    const note = hit.holdFast ? " · " + survival(hit.targetId) : "";
    return skillText(name(hit.attackerId), hit.skill!, name(hit.targetId), false) + ": " + hit.damage + " damage" + note;
  }
  if (event.type === "keen_eyes") return name(event.unitId) + " revealed " + name(event.targetId) + " with Keen Eyes";
  if (event.type === "aid") return name(event.unitId) + " used " + event.skill +
    (event.targetId === event.unitId ? "" : " on " + objectName(name(event.targetId)));
  if (event.type === "bleed") return "Bleed · " + name(event.unitId) + " −" + event.lost + (event.held ? " · " + survival(event.unitId) : "");
  if (event.type === "assassin_vanish") return name(event.unitId) + " entered Stealth with Vanish";
  if (event.type === "composure") return "Composure: " + name(event.unitId) + " +" + event.healed;
  if (event.type === "wellspring") return "Wellspring: " + name(event.unitId) + " +" + event.healed;
  if (event.type === "tether") return "Tether: " + name(event.unitId) + " +" + event.healed;
  if (event.type === "chill_step") {
    return "Chill Step: " + event.gains.map(g => name(g.targetId) + (g.amount ? " +" + g.amount : " · Ward")).join(", ");
  }
  if (event.type === "devotion") {
    const messages = [];
    const previous = state.log.at(-2);
    if (previous?.type === "attack" && previous.skill === "Judgment Strike" &&
        previous.turn === event.turn && previous.attackerId === event.unitId) {
      messages.push(judgmentText(previous));
    }
    if (event.targetId) messages.push("Devotion: " + name(event.targetId) + " +" + event.healed);
    if (event.vigil) messages.push("Keeping vigil over " + name(event.vigil));
    return messages.join(" · ");
  }
  if (event.type === "revive" && event.skill === "Devotion") {
    return "Devotion: " + name(event.targetId) + " revived with " + event.hpAfter + " HP";
  }
  if (event.type === "form") return name(event.unitId) + " entered " + elementNames[event.element] + " form";
  if (event.type === "leave_form") return name(event.unitId) + " left creature form and went down";
  if (event.type === "summon") {
    const creature = state.units.find(u => u.id === event.creatureId)!.name;
    return name(event.unitId) + " summoned " + (creature.startsWith("Ice") || creature.startsWith("Earth") ? "an " : "a ") + creature + " (" + event.hp + " HP)";
  }
  if (event.type === "vanish") return name(event.unitId) + " vanished (" + event.reason + ")";
  if (event.type === "dispel") {
    const target = event.targetId ? objectName(name(event.targetId))
      : `square (${event.square.column + 1}, ${event.square.row + 1})`;
    const action = event.removed.length ? " dispelled " + event.removed.join(", ") + " from " : " used Dispel on ";
    return name(event.unitId) + action + target + (event.healed ? " · +" + event.healed + " HP" : "");
  }
  // An impact can be followed by a fall or the end of the battle.
  for (let i = state.log.length - 1; i >= 0; i--) {
    const entry = state.log[i];
    if (entry.type === "died" || entry.type === "fled" || entry.type === "outcome") continue;
    if (entry.type !== "attack" && entry.type !== "cast") break;
    const hits = entry.type === "attack" ? [entry] : entry.hits;
    const who = name(entry.type === "attack" ? entry.attackerId : entry.casterId);
    if (entry.type === "attack" && entry.skill === "Judgment Strike") return judgmentText(entry);
    const down = hits.filter(h => h.downed).map(h => name(h.targetId));
    if (down.length) {
      const action = entry.skill ? who + " used " + entry.skill : who + (entry.type === "attack" && entry.secondDamage ? " hit twice" : " hit");
      return action + " · " + down.join(", ") + (down.length > 1 || down[0] === "You" ? " go down" : " goes down");
    }
    const held = hits.filter(h => h.holdFast).map(h => name(h.targetId));
    if (hits.some(h => h.burnHeld)) held.push(who);
    if (held.length) {
      const followUp = entry.type === "attack" && entry.holdFast && !entry.targetHpAfter && entry.secondDamage;
      const saved = hits.find(h => h.holdFast);
      const source = entry.type === "attack" ? entry.attackerId : entry.casterId;
      return held.join(", ") + " triggered " + survival(saved?.targetId ?? source) + " at 1 HP" + (followUp ? " · Downed by the next hit" : "");
    }
    if (entry.type === "cast" && entry.path) {
      const sword = entry.hits.find(h => h.sword);
      const amounts = entry.hits.filter(h => !h.sword).map(h => objectName(name(h.targetId)) +
        " for " + h.damage + " Fire" + (sword?.targetId === h.targetId ? " + " + sword.damage : ""));
      const result = amounts.length ? "hit " + amounts.join(" and ") : "hit no one";
      return (who === "You" ? "Your" : who + "'s") + " " + entry.skill + " " + result
        + (entry.stoppedBy ? " · Stopped by " + name(entry.stoppedBy) : "");
    }
    const burn = hits.reduce((total, h) => total + (h.burn ?? 0), 0);
    if (burn && (entry.type === "cast" || entry.skill)) return who + " used " + entry.skill;
    break;
  }
  // A thrust records ordinary impacts nearest first, then any second hits.
  const damage = new Map<string, number>();
  let attackerId: string | undefined;
  let turn: number | undefined;
  for (let i = state.log.length - 1; i >= 0; i--) {
    const hit = state.log[i];
    if (hit.type === "died" || hit.type === "fled" || hit.type === "outcome") continue;
    if (hit.type !== "attack" || hit.skill) break;
    attackerId ??= hit.attackerId;
    turn ??= hit.turn;
    if (hit.attackerId !== attackerId || hit.turn !== turn) break;
    damage.set(hit.targetId, (damage.get(hit.targetId) ?? 0) + hit.damage + (hit.secondDamage ?? 0));
  }
  if (attackerId && damage.size > 1) {
    const hits = [...damage].reverse().map(([id, amount]) => objectName(name(id)) + " for " + amount);
    return name(attackerId) + " hit " + hits.join(" and ");
  }
  // Keep the cast visible through the exits and deaths it resolved.
  for (let i = state.log.length - 1; i >= 0; i--) {
    const entry = state.log[i];
    if (entry.type === "cast" && (entry === event || i + entry.followUps === state.log.length - 1)) {
      if (entry.released) return entry.skill + " goes off: " + (entry.hits.length ? entry.hits.length + " hit" : "Hits no one");
      if (entry.hits.some(h => h.prayer)) return name(entry.casterId) + " · Prayer healed and cleansed " + entry.hits.length + " units";
      if (entry.skill === "Challenge" || entry.skill === "Roar") return name(entry.casterId) + " used " + entry.skill + " · " + entry.hits.filter(h => h.challenged).length + " challenged";
      return castText(name(entry.casterId), entry.skill, entry.hits.length, !!entry.facing);
    }
    if (!["died", "fled", "outcome"].includes(entry.type)) break;
  }
  if (event.type === "recovery" || event.type === "recovered" || event.type === "stealth") {
    const user = name(event.unitId);
    const suffix = user === "You" ? "" : "s";
    if (event.type === "stealth") return `${user} slip${suffix} into stealth`;
    if (event.type === "recovered") {
      const previous = state.log.at(-2);
      const tether = previous?.type === "tether" && previous.turn === event.turn && previous.unitId === event.unitId
        ? `Tether: ${user} +${previous.healed} · ` : "";
      return tether + `${user} recover${suffix} ${event.healed} HP`;
    }
    return `${user} enter${suffix} Recovery`;
  }
  if (event.type === "channel_began") {
    const id = event.target.kind === "unit" ? event.target.unitId : undefined;
    return channelText(name(event.casterId), event.skill, id && name(id), id === event.casterId);
  }
  if (event.type === "channel_lost") return event.skill + " is lost";
  if (event.type === "fizzled") return event.skill + " fizzles";
  if (event.type === "interrupted") return event.skill + " is interrupted";
  if (event.type === "silenced") return silenceText(name(event.sourceId), name(event.unitId), event.broken);
  if (event.type === "silence_ended") return "Silence ended for " + objectName(name(event.unitId));
  if (event.type === "fled") return `${name(event.unitId)} fled the battle`;

  if (event.type === "item") {
    const item = itemsById.get(event.itemId)!;
    const action = skillText(name(event.unitId), item.name, name(event.targetId), event.unitId === event.targetId);
    if (event.cleared) return action + " · +" + event.healed + " HP · Clears: " + event.cleared.join(", ");
    return action + " · " + event.hpAfter + " HP";
  }
  if (event.type === "died") return `${name(event.unitId)} died`;
  if (event.type === "revive") return `${name(event.unitId)} revived ${objectName(name(event.targetId))} with ${event.hpAfter} HP`;
  if (event.type === "heal" && event.healed !== undefined) {
    return mendText(name(event.unitId), event.skill, name(event.targetId)) + ` · Heals ${event.healed} HP`
      + (event.cleared ? " · Clears: " + event.cleared.join(", ") : "");
  }
  if (event.type === "heal") return `${name(event.targetId)} healed to ${event.hpAfter} HP with ${event.skill}`;
  if (event.type !== "attack") return null;
  const attacker = name(event.attackerId);
  const subject = event.aimedId ? shot(attacker, name(event.aimedId)) : attacker;
  const target = objectName(name(event.targetId));
  if (event.iceDamage || event.addedDamage) {
    const element = elementNames[event.imbue ?? "ice"];
    const extra = event.secondIceDamage ?? event.secondAddedDamage;
    const bonus = extra ? ` + ${extra} ${element}` : "";
    const again = event.secondDamage ? ` and ${event.secondDamage}${bonus}` : "";
    return `${subject} hit ${target} for ${event.damage} + ${event.iceDamage ?? event.addedDamage} ${element}${again}`;
  }
  if (event.pushed !== undefined && event.skill) {
    const fall = event.downCount ? " · down count " + event.downCount : event.defeated ? " · defeated" : "";
    return skillText(attacker, event.skill, target, false) + ": " + pushText(event.damage, event.pushed) + fall;
  }
  if (event.secondDamage) {
    const verb = subject === "You" ? "hit" : "hits";
    const hits = `${subject} ${verb} ${target} twice for ${event.damage} and ${event.secondDamage}`;
    if (event.downCount) return `${hits} (down count ${event.downCount} of 3)`;
    return event.defeated ? `${hits} (defeated)` : `${hits} (${event.targetHpAfter} HP left)`;
  }
  if (event.downCount) {
    const fall = target === "you" ? "struck you down" : `struck down ${target}`;
    return `${subject} ${fall} (down count ${event.downCount} of 3)`;
  }
  if (event.defeated) return `${subject} defeated ${target}`;
  return `${subject} hit ${target} for ${event.damage} (${event.targetHpAfter} HP left)`;
}

export function latestEvent(state: Parameters<typeof eventText>[0], start?: number) {
  const { log } = state;
  // Without a screen transition, read the trailing exits of the last action.
  let from = start ?? log.length;
  if (start === undefined) {
    while (from && ["fled", "outcome", "died"].includes(log[from - 1].type)) from--;
  }
  const exits = log.slice(from).filter(e => e.type === "fled");
  if (!exits.length) return actionMessage(state);

  const names = exits.map(e => label(state.units.find(u => u.id === e.unitId)!.name));
  const flight = names.join(" and ") + " fled the battle";
  const end = log.indexOf(exits[0]);
  const impact = log.slice(start ?? 0, end).findLast(e => e.turn === exits[0].turn &&
    (e.type === "attack" || e.type === "cast" || e.type === "bleed" || e.type === "item"));
  if (!impact) return flight;
  // Only replay the message through the impact. Follow-ups can otherwise
  // replace the hit with an interruption or another, unrelated effect.
  const text = actionMessage({ ...state, log: log.slice(0, log.lastIndexOf(impact) + 1) });
  return text ? text + ". " + flight + "." : flight;
}

function actionMessage(state: Parameters<typeof eventText>[0]) {
  const text = eventText(state);
  // A skill can append a status or a disappearance after its damage.
  const event = state.log.findLast(e => e.type !== "outcome" && e.type !== "died" && e.type !== "fled"
    && e.type !== "silenced" && e.type !== "interrupted" && !(e.type === "vanish" && e.reason === "defeated"));
  if (!text || !event || (event.type !== "attack" && event.type !== "cast")) return text;
  const hits = event.type === "cast" ? [...event.hits] : [event];
  if (event.type === "attack" && !event.skill) {
    for (let i = state.log.indexOf(event) - 1; i >= 0; i--) {
      const prior = state.log[i];
      if (prior.type !== "attack" || prior.skill || prior.attackerId !== event.attackerId || prior.turn !== event.turn) break;
      hits.unshift(prior);
    }
  }
  const notes = new Set<string>();
  const back = hits.reduce((sum, h) => sum + (h.burn ?? 0), 0);
  if (back) notes.add(back + " back");
  const conducted = new Map<string, { name: string; amount: number }>();
  for (const hit of hits) {
    const name = state.units.find(u => u.id === hit.targetId)?.name;
    for (const note of [...runeNotes(hit), ...answerNotes(hit)]) notes.add(note);
    if ((hit.immune && !hit.imbue) || hit.immuneIce) notes.add(name + " · Immune");
    if (hit.weakened) notes.add(name + " · Weakened");
    if (hit.shared) notes.add(hit.shared.name + " took " + (hit.shared.damage + (hit.shared.second ?? 0)) + " via Lifelink");
    if (hit.warded) notes.add(name + " · Spell Ward");
    if (hit.imbue && hit.chillHits) notes.add("+" + hit.chillHits + " Chill");
    if (hit.dazzles) notes.add("Dazzles " + name);
    if (hit.blinds) notes.add("Blinds " + name);
    if (hit.burnBlinds) notes.add("Blinds " + state.units.find(u =>
      u.id === (event.type === "cast" ? event.casterId : event.attackerId))?.name);
    if (hit.extendsDazzle) notes.add(name + " Dazzled · 2 turns");
    for (const gain of hit.conduct ?? []) {
      const total = conducted.get(gain.targetId)?.amount ?? 0;
      conducted.set(gain.targetId, { name: gain.name, amount: total + gain.amount });
    }
  }
  for (const gain of conducted.values()) notes.add("Conduct: " + gain.name + " +" + gain.amount);
  return [text, ...notes].join(" · ");
}
