import { expect, test } from "vitest";
import { endPhase, type BattleState, type BattleUnit } from "../src/engine/core/battleState";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { role } from "../src/engine/core/enemyScore";
import { formationLine } from "../src/engine/core/engagement";
import { possibleMoves } from "../src/engine/core/movement";
import { releasePreview } from "../src/engine/core/channel";
import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, enemyFor, fieldLineup } from "../src/translate/standaloneParty";
import { promotionsFor } from "../src/translate/promotions";
import { isPassive } from "../src/translate/skillRegistry";
import { beasts } from "../src/translate/beastChoice";

const base = prepareBattle("the-proving-ground")!.initialState!;
const party = defaultTicks(base);
const cases = [...party, "unit_acolyte", "unit_monk"].flatMap(id => promotionsFor(id));

for (const rule of cases) {
  const { base: id, key } = rule;
  test.each([10, 20, 40])("mirror " + key + " at %i", level => {
    const stats = rule.needs.stats.map(n => n.stat);
    const steps = { [key]: { 13: stats.at(-1), 22: stats[0] } };
    for (const weapon of [undefined, ...rule.weapons ?? []]) {
      for (const kind of rule.hybrid === "beastmaster" ? beasts.map(b => b.id) : ["wolf"]) {
        const saved = { chosen: [id], promotions: [key], weapons: { [id]: weapon }, steps, beasts: { [id]: kind } };
        const foe = enemyFor(base, level, { enemy: saved });
        expect(foe.focus[id]).toEqual(stats);
        const s = fieldLineup(base, 4, [id], level, { [id]: stats }, [key], foe.weapons, foe, undefined, steps, foe.beasts);
        const [ally, rival] = s.units;
        expect(rival.promotedLetters).toBe(rule.letters);
        expect(rival.slots).toBeUndefined();
        for (const field of ["stats", "exactSpeed", "weapon", "equipment", "skills", "unavailableSkills", "creatureSkills", "borrowed"] as const) {
          expect(rival[field]).toEqual(ally[field]);
        }
        if (rule.hybrid === "beastmaster") expect(s.units.slice(2).map(u => u.companion?.kind)).toEqual([kind, kind]);
      }
    }
  });
}

function checkResults(before: BattleState, after: BattleState) {
  for (const e of after.log.slice(before.log.length)) {
    if (e.type === "channel_began") {
      const actor = after.units.find(u => u.id === e.casterId)!;
      expect(releasePreview(after, actor)?.hits.length, e.skill).toBeGreaterThan(0);
    }
    if (e.type === "heal") expect(e.healed).toBeGreaterThan(0);
    if (e.type !== "cast" || e.hits.length || e.released) continue;
    if (JSON.stringify(before.rubble) !== JSON.stringify(after.rubble)) continue;
    if (before.units.some((u,i) => u.illusion !== after.units[i].illusion)) continue;
    const unit = before.units.find(u => u.id === e.casterId)!;
    const { gap } = formationLine(before);
    const walks = [before, ...possibleMoves(before, unit)];
    const best = Math.min(...walks.map(s => gap(s.units.find(u => u.id === unit.id)!)));
    expect(gap(after.units.find(u => u.id === unit.id)!), e.skill).toBeLessThan(best);
  }
}

// Several self buffs intentionally have no log line. Count action starts by
// fresh cooldown keys (including zero), and check the log for unmetered casts.
function record(before: BattleUnit, after: BattleUnit, counts: Record<string,number>, events: BattleState["log"]) {
  for (const skill of before.skills) {
    if (isPassive(skill.effect.type)) continue;
    counts[skill.id] ??= 0;
    if (skill.reckless) {
      counts[skill.id] += events.filter(e => e.type === "attack" && e.attackerId === before.id && e.skill === skill.name).length;
    } else if (skill.cooldown !== undefined) {
      if (!(skill.id in before.cooldowns) && skill.id in after.cooldowns) counts[skill.id]++;
    } else if (events.some(e => (e.type === "summon" || e.type === "form") && e.unitId === before.id ||
        e.type === "cast" && e.casterId === before.id && e.skill === skill.name)) counts[skill.id]++;
  }
}

for (const { key, base: id, letters } of cases) {
  test.each([10,20,40])("idle " + key + " at %i", level => {
    // The matching reserve has identical base stats and receives the same pure training.
    const chosen = [id, id === "unit_guard" ? "unit_guard_hp" : "unit_guard",
      id === "unit_acolyte" ? "unit_acolyte_magic" : "unit_acolyte"];
    const enemy = enemyFor(base, level, { enemy: { chosen, promotions: [key] } });
    const initial = fieldLineup(base, 4, party, level, {}, party, {}, enemy);
    const actor = initial.units.find(u => u.faction === "enemy" && u.rosterRef === id)!;
    expect(actor.promotedLetters).toBe(letters);
    const usage: Record<string, number> = {};
    const bodies: Record<string, number> = {};
    for (const enemySeed of [1,22]) {
      let s: BattleState = { ...initial, enemySeed };
      let formed = 0, first = 0, quiet = 0, longest = 0;
      for (let phase = 1; phase <= 60 && !s.outcome; phase++) {
        if (s.phase === "ally") s = endPhase(s);
        const start = s;
        for (let i = 0; i <= s.units.length && !s.outcome; i++) {
          const next = nextEnemyAction(s);
          if (next === s) break;
          checkResults(s, next);
          const find = (b: BattleState) => b.units.find(u => u.id === actor.id)!;
          const events = next.log.slice(s.log.length);
          record(find(s), find(next), usage, events);
          for (const [index, u] of s.units.entries()) {
            if (u.companion?.ownerId === actor.id || u.creature?.ownerId === actor.id) {
              record(u, next.units[index], bodies, events);
            }
          }
          s = next;
        }
        const hit = start.units.some((u,i) => u.faction === "ally" && u.hp > s.units[i].hp);
        if (hit && !first) first = phase;
        s = endPhase(s);
        if (!formed && s.formedUp) formed = phase;
        quiet = hit || !formed ? 0 : quiet + 1;
        longest = Math.max(quiet, longest);
      }
      const report = JSON.stringify({ key, level, enemySeed, formed, first, longest, end: s.turn });
      expect.soft(formed > 0 && formed <= 3 && first > 0 && first <= 5 && longest < 3 &&
        s.outcome === "defeat" && s.turn <= 60, report).toBe(true);
    }
    if (process.env.REPORT_USAGE) console.log("USAGE", JSON.stringify({ key, level, role: role(actor, initial.units), usage, bodies }));
  }, 30000);
}
