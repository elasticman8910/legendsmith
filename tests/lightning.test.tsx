import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { HitRow } from "../components/AreaHits";
import { latestEvent } from "../components/latestEvent";
import { areaHits, areaTiles, previewArea } from "../src/engine/core/area";
import { selectUnit } from "../src/engine/core/battleState";
import { attackUnit, damagedUnit, previewAttack } from "../src/engine/core/combat";
import { immune } from "../src/engine/core/elements";
import { chillOnEntry, crossingGains } from "../src/engine/core/ice";
import { hitResult, skillImpact } from "../src/engine/core/impact";
import { previewForm, previewSummon, summonOptions } from "../src/engine/core/summon";
import { at, get, setup, skill } from "./lightningSetup";

const bolt = "lightning_bolt";

test.each([[0, 1], [0, -1], [-1, 0], [1, 0]])("Bolt and Arc travel three steps along %i,%i", (dx, dy) => {
  const { user } = setup();
  const step = (i: number) => at(user.column + dx * i, user.row + dy * i);
  for (const id of [bolt, "arc"]) {
    const line = () => areaTiles(step(1), skill(id).area!, user);
    expect(line()).toEqual([step(1), step(2), step(3)]);
    Object.assign(user, at(dx > 0 ? 8 : 1, dy > 0 ? 8 : 1));
    expect(line()).toEqual([step(1)]);
    Object.assign(user, at(4));
  }
});

test.each(["staff", "sword"])("level 19 Bolt with %s hits friends and foes and primes Arcane Edge", weapon => {
  expect(setup("battlemage", 18).user.skills.map(x => x.id)).not.toContain(bolt);
  const { s, user, foe, ally } = setup("battlemage", 19);
  if (weapon === "sword") user.weapon = ally.weapon;
  Object.assign(ally, at(6));
  const far = Object.assign(get(s, "enemy_guard"), at(7));
  const cast = () => previewArea(s, user.id, bolt, at(5))!;
  const plain = cast();
  expect(plain.friendly).toBe(true);
  expect(plain.hits.map(h => h.hit.id)).toEqual([foe.id, ally.id, far.id]);
  for (const { hit, damage } of plain.hits) {
    expect(damage).toBe(Math.round((user.stats.magic - hit.stats.resistance) * 0.75));
    expect(get(plain.result, hit.id)).toMatchObject({ hp: hit.hp - damage, dazzled: 1 });
  }
  expect(get(plain.result, user.id)).toMatchObject({ edge: { weapon: 0.25 }, cooldowns: { lightning_bolt: 1 }, hasAttacked: true });
  expect(plain.result.undoableUnitId).toBeNull();
  user.edge = { spell: 0.25 };
  const boosted = cast();
  expect(boosted.hits[0].damage).toBe(Math.round(plain.hits[0].damage * 1.25));
  expect(get(boosted.result, user.id).edge?.spell).toBeUndefined();
  expect(latestEvent(boosted.result)).toContain("Dazzles " + ally.name);
});

test("Conduct works on four neighbours of either side, keeps the source and respects stack counts", () => {
  const { s, user, foe, ally } = setup();
  foe.chill = 2;
  const targets = [user, Object.assign(ally, at(5, 4)), Object.assign(get(s, "enemy_guard"), at(5, 6)),
    Object.assign(get(s, "scout"), at(6))];
  const cast = () => previewArea(s, user.id, bolt, at(5))!;
  const first = cast();
  expect(first.hits[0].conduct).toHaveLength(4);
  for (const unit of targets) expect(get(first.result, unit.id).chill).toBe(1);
  expect(get(first.result, foe.id).chill).toBe(2);
  expect(latestEvent(first.result)).toContain("Conduct: " + ally.name + " +1");
  targets.forEach((u, i) => u.chill = i);
  expect(cast().hits[0].conduct?.map(g => g.targetId).sort()).toEqual([ally.id, user.id].sort());
});

test("three chilled targets Conduct nearest first, including a gain on the way", () => {
  const { s, user, foe } = setup();
  const mid = Object.assign(get(s, "enemy_scout"), at(6), { chill: 1 });
  const end = Object.assign(get(s, "enemy_guard"), at(7), { chill: 1 });
  foe.chill = 3;
  s.units.reverse();
  const { result, hits } = previewArea(s, user.id, bolt, at(5))!;
  expect(hits.map(h => h.hit.id)).toEqual([foe.id, mid.id, end.id]);
  expect([foe, mid, end].map(u => get(result, u.id).chill)).toEqual([3, 2, 2]);
});

test.each(["shield", "immunity"])("Lightning through %s checks Dazzled, damage and Conduct", kind => {
  const { s, user, foe } = setup();
  foe.chill = 2;
  if (kind === "shield") foe.elementalShield = "fire";
  else foe.creature = { ownerId: "enemy_mage", element: "lightning", leash: 3 };
  const { hits, result } = previewArea(s, user.id, bolt, foe)!;
  const shield = kind === "shield";
  expect(hits[0].damage).toBe(shield ? Math.round((user.stats.magic - foe.stats.resistance)*.75) : 0);
  expect(get(result, user.id).chill).toBe(shield ? 1 : undefined);
  expect(get(result, foe.id).dazzled).toBe(shield ? 1 : undefined);
  expect(get(result, foe.id).elementalShield).toBeUndefined();
  if (kind === "immunity") {
    expect(renderToStaticMarkup(<HitRow preview={hits[0]} rule="downed"/>)).toContain("Immune");
    expect(latestEvent(result)).toContain("Immune");
  }
});

test("Lightning is a third choice with Arc and Chain Lightning, paying 10% of owner max HP", () => {
  const { s, user, foe } = setup("summoner");
  Object.assign(foe, at(6));
  expect(summonOptions(s, user, skill("summon"))!.elements).toEqual(["fire", "ice", "lightning", "earth"]);
  const { creature, result } = previewSummon(s, "lightning", at(5))!;
  expect(creature.skills.map(x => x.id)).toEqual(["arc","chain_lightning"]);
  expect(creature.stats.range).toBe(2);
  expect(summonOptions(result, user, skill("summon"))!.elements).toEqual(["fire", "ice", "earth"]);
  const selected = selectUnit(result, creature.id);
  const owner = get(selected, user.id);
  const cost = Math.round(owner.maxHp * 0.1);
  const arc = () => previewArea(selected, creature.id, "arc", at(6));
  const cast = arc()!;
  expect(get(cast.result, foe.id).dazzled).toBe(1);
  expect(cast.hits[0].damage).toBe(Math.round((owner.stats.magic - foe.stats.resistance) * 0.75));
  expect(get(cast.result, user.id).hp).toBe(owner.hp - cost);
  expect(get(cast.result, creature.id).cooldowns).not.toHaveProperty("arc");
  owner.hp = cost;
  expect(arc()).toBeNull();
});

test("ordinary Lightning strikes Conduct once per hit but never Dazzle", () => {
  const { s, user, foe, ally } = setup("summoner");
  Object.assign(foe, at(7), { chill: 2 });
  Object.assign(ally, at(7, 4));
  const { creature, result } = previewSummon(s, "lightning", at(5))!;
  const selected = selectUnit(result, creature.id);
  const body = get(selected, creature.id);
  Object.assign(body, { exactSpeed: foe.exactSpeed * 2 });
  const preview = () => previewAttack(selected, body.id, foe.id);
  expect(preview()!.secondDamage).toBeGreaterThan(0);
  expect(preview()!.conduct?.[0].amount).toBe(2);
  const after = attackUnit(selected, foe.id);
  expect(get(after, ally.id).chill).toBe(2);
  expect(get(after, foe.id).dazzled).toBeUndefined();
  get(selected, ally.id).chill = 1;
  expect(preview()!.conduct?.[0].amount).toBe(1);
  body.dazzled = 1;
  expect(preview()).toBeNull();
  expect(get(after, user.id).hp).toBe(user.hp - Math.round(user.maxHp/2));
});

test.each(["fire", "ice", "lightning"] as const)("%s form gains and loses its immunity", element => {
  const { s, user } = setup("summoner");
  user.hp = 25;
  user.dazzled = 1;
  const form = get(previewForm(s, element)!.result, user.id);
  expect(immune(form, element)).toBe(true);
  if (element === "lightning") {
    expect(form.skills.map(x => x.id)).toEqual(["arc","chain_lightning"]);
    expect(form.dazzled).toBeUndefined();
  }
  expect(immune(damagedUnit(s, form, 0), element)).toBe(false);
});

test.each(["fire", "ice", "lightning"] as const)("%s immunity works for friendly and enemy hits only of its element", element => {
  const { user, foe, ally } = setup();
  for (const target of [foe, ally]) {
    target.creature = { ownerId: "mage", element, leash: 3 };
    for (const id of ["flame_cross", "ice_spike", bolt]) {
      const spell = skill(id);
      if (spell.effect.type!== "damage") throw Error(id);
      const impact = skillImpact(user, target, spell.effect, target, spell.contact, spell.element);
      if (spell.element === element) expect(impact).toMatchObject({ immune: true, damage: 0, targetHpAfter: target.hp });
      else expect(impact.damage).toBe(Math.round((user.stats.magic - target.stats.resistance) * (id === "flame_cross" ? 1 : 0.75)));
    }
    user.creature = { ownerId: "guard", element, leash: 3 };
    expect(hitResult(user, target, true)).toMatchObject({ immune: true, damage: 0 });
  }
});

test("Ice immunity rejects chill from every source and only the magic part of iced daggers", () => {
  const { s, user, foe, ally } = setup();
  foe.creature = { ownerId: "enemy_mage", element: "ice", leash: 3 };
  user.iced = true;
  user.illusion = at(5);
  user.skills = [...user.skills, skill("chill_step")];
  user.stealth = { hidden: false, bonus: 0.5 };
  expect(crossingGains(s, user, [user, foe, at(6)]).size).toBe(0);
  expect(chillOnEntry(s, foe, foe, 0)).toBe(0);
  expect(hitResult(user, foe)).toMatchObject({ immune: true, damage: 0 });
  const dagger = hitResult({ ...get(s, "scout"), iced: true }, foe);
  expect(dagger.damage).toBeGreaterThan(0);
  expect(dagger.immuneIce).toBe(true);
  expect(dagger.iceDamage).toBeUndefined();
  for (const id of ["frost_nova", "frost_shards"]) {
    expect(areaHits(s, user, skill(id), id === "frost_nova" ? user : foe)[0].immune).toBe(true);
  }
  Object.assign(ally, at(6), { chill: 3 });
  const cast = previewArea(s, user.id, bolt, foe)!;
  expect(get(cast.result, foe.id).chill).toBeUndefined();
});

test("immunity leaves shields and chill alone while the same cast still breaks illusions", () => {
  const { s, user, foe, ally } = setup();
  Object.assign(foe, { chill: 2, elementalShield: "fire", dazzled: 1, creature: { ownerId: "enemy_mage", element: "fire", leash: 3 } });
  ally.illusion = at(5);
  const { hits, result } = previewArea(s, user.id, "flame_cross", foe)!;
  const hit = hits.find(h => h.hit.id === foe.id)!;
  expect(hit.immune).toBe(true);
  expect(hit.melt).toBeUndefined();
  expect(get(result, foe.id)).toMatchObject({ hp: foe.hp, elementalShield: "fire", chill: 2 });
  expect(get(result, foe.id).blinded).toBeUndefined();
  expect(get(result, ally.id).illusion).toBeUndefined();
});

test("Arc triggers a nearby Flame Shield and stops at the first square while Dazzled", () => {
  const { s, foe, ally } = setup("summoner");
  Object.assign(foe, at(6), { elementalShield: "fire", chill: 2 });
  Object.assign(ally, at(7));
  const { creature, result } = previewSummon(s, "lightning", at(5))!;
  const selected = selectUnit(result, creature.id);
  const arc = () => previewArea(selected, creature.id, "arc", at(6))!;
  expect(arc().hits[0].damage).toBeGreaterThan(0);
  expect(arc().hits[0].conduct).toBeDefined();
  expect(arc().hits[0].answered).toBe("fire");
  expect(get(arc().result, foe.id).dazzled).toBe(1);
  expect(get(arc().result, ally.id).dazzled).toBe(1);
  get(selected, creature.id).dazzled = 1;
  expect(arc().hits).toHaveLength(1);
});

test("a later hit cannot Conduct back into a unit already felled by the bolt", () => {
  const { s, user, foe } = setup();
  foe.hp = 1;
  Object.assign(get(s, "enemy_guard"), at(6), { chill: 2 });
  const cast = previewArea(s, user.id, bolt, foe)!;
  expect(cast.hits[0].defeats).toBe(true);
  expect(cast.hits[1].conduct).toBeUndefined();
  expect(get(cast.result, foe.id).chill).toBeUndefined();
});

test("the Ice rune blocks chill from movement, weapons, spells, Conduct and shield answers", () => {
  const { s, user, foe, ally } = setup();
  foe.rune = "ice";
  user.illusion = at(5);
  user.skills = [...user.skills, skill("chill_step")];
  user.stealth = { hidden: false, bonus: 0.5 };
  expect(crossingGains(s,user,[user,foe,at(6)]).size).toBe(0);
  expect(chillOnEntry(s,foe,foe,0)).toBe(0);

  for (const id of ["frost_nova","ice_spike","frost_shards"]) {
    const [hit] = areaHits(s,user,skill(id),id==="frost_nova"?user:foe);
    expect(hit.blockedStatus).toBe("Chill");
    expect(hit.chillHits).toBeUndefined();
    expect(hit.immune).toBeUndefined();
  }
  const staff = hitResult({...user,iced:true},foe);
  expect(staff.damage).toBeGreaterThan(0);
  expect(staff.blockedStatus).toBe("Chill");
  const sword = hitResult({...ally,imbue:"ice"},foe);
  expect(sword.addedDamage).toBeGreaterThan(0);
  expect(sword.chillHits).toBeUndefined();
  const reply = hitResult(foe,{...user,elementalShield:"ice"});
  expect(reply.blockedBack).toBe("Chill");
  expect(reply.chilledBack).toBeUndefined();
  expect(reply.burn).toBeGreaterThan(0);

  Object.assign(ally,at(6),{chill:2});
  const preview=previewArea(s,user.id,bolt,foe)!;
  expect(get(preview.result,foe.id).chill).toBeUndefined();
  expect(get(preview.result,foe.id).dazzled).toBe(1);
});
