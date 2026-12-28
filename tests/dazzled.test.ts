import { expect, test } from "vitest";
import { latestEvent } from "../components/latestEvent";
import { castingMoves } from "../src/engine/core/actionReach";
import { areaCentres, areaTiles, previewArea, resolveArea } from "../src/engine/core/area";
import { endPhase, waitUnit } from "../src/engine/core/battleState";
import { beginChannel, finishUnitTurn } from "../src/engine/core/channel";
import { attackUnit, previewAttack, struckUnit } from "../src/engine/core/combat";
import { nextEnemyAction } from "../src/engine/core/enemy";
import { enemyReach } from "../src/engine/core/enemyReach";
import { hitResult, skillImpact } from "../src/engine/core/impact";
import { reachableTiles, undoMove } from "../src/engine/core/movement";
import { previewDispel, previewItem, previewSkill, skillStatus } from "../src/engine/core/skills";
import { weaponsById } from "../src/translate/weapons";
import { at, get, setup, skill } from "./lightningSetup";

test.each(["lance", "staff"])("Dazzled limits %s attacks and the line to the first tile without reducing Move", id => {
  const { s, user, foe } = setup();
  user.weapon = weaponsById.get(id)!;
  const far = Object.assign(get(s, "enemy_guard"), at(6));
  const moves = reachableTiles(s, user.id);
  expect(previewAttack(s, user.id, far.id)).toBeTruthy();
  user.dazzled = 1;
  expect(previewAttack(s, user.id, foe.id)).toBeTruthy();
  expect(previewAttack(s, user.id, foe.id)?.hits).toBeUndefined();
  expect(previewAttack(s, user.id, far.id)).toBeNull();
  expect(reachableTiles(s, user.id)).toEqual(moves);
});

test("Dazzled limits aimed attacks and support, keeping legal self targets and movement", () => {
  const { s, user, ally, foe } = setup();
  user.skills = ["aimed_shot", "mend", "dispel", "aegis", "fortify", "stealth"].map(skill);
  user.slots = ["healing_tonic", null];
  user.hp--;
  ally.hp--;
  Object.assign(ally, at(4, 3), { pinned: true });
  Object.assign(foe, at(6));
  expect(previewSkill(s, "aimed_shot", foe.id)).toBeTruthy();
  expect(previewDispel(s, "dispel", ally)).toBeTruthy();
  user.dazzled = 1;
  expect(previewSkill(s, "aimed_shot", foe.id)).toBeNull();
  Object.assign(foe, at(5));
  expect(previewSkill(s, "aimed_shot", foe.id)).toBeTruthy();
  user.blinded = true;
  expect(previewItem(s, "healing_tonic", ally.id)).toBeNull();
  expect(previewSkill(s, "mend", ally.id)).toBeNull();
  expect(previewDispel(s, "dispel", ally)).toBeNull();
  expect(castingMoves(s, "dispel")).toEqual([]);
  Object.assign(ally, at(4, 4));
  expect(previewSkill(s, "mend", ally.id)).toBeTruthy();
  for (const target of [user, ally]) {
    expect(previewDispel(s, "dispel", target)).toBeTruthy();
    expect(previewSkill(s, "aegis", target.id)).toBeTruthy();
    expect(previewItem(s, "healing_tonic", target.id)).toBeTruthy();
  }
  for (const id of ["fortify", "stealth"]) expect(previewSkill(s, id, user.id)).toBeTruthy();
});

test.each(["flame_cross", "archmage_firestorm", "spellstrike", "lightning_bolt", "sweep", "frost_shards"])(
  "Blinded keeps adjacent square aiming for %s", id => {
    const { s, user } = setup();
    user.skills = [skill(id)];
    user.dazzled = 1;
    user.blinded = true;
    const options = areaCentres(user, skill(id));
    expect(options).toEqual([at(4, 4), at(3), at(5), at(4, 6)]);
    expect(previewArea(s, user.id, id, at(5, 6))).toBeNull();
    expect(previewArea(s, user.id, id, at(6))).toBeNull();
    const cast = previewArea(s, user.id, id, at(5));
    expect(cast).toBeTruthy();
    const tiles = areaTiles(at(5), skill(id).area!, user);
    if (id === "flame_cross") expect(tiles).toEqual([at(5, 4), at(5), at(6), at(5, 6)]);
    if (id === "archmage_firestorm") expect(tiles).toHaveLength(13);
    if (id === "spellstrike" || id === "lightning_bolt") expect(tiles).toEqual([at(5)]);
  });

test.each(["flare", "detonate", "frost_nova"])("%s stays centred with the same area", id => {
  const { user } = setup();
  const tiles = areaTiles(user, skill(id).area!, user);
  user.dazzled = 1;
  user.blinded = true;
  expect(areaCentres(user, skill(id))).toEqual([at(4)]);
  expect(areaTiles(user, skill(id).area!, user)).toEqual(tiles);
});

test("Blinded blocks ordinary attacks, sword charges and every damaging unit target", () => {
  const { s, user, foe, ally } = setup();
  Object.assign(user, { weapon: ally.weapon, dazzled: 1, blinded: true, judgment: 10 });
  user.skills = ["sunder", "guarded_strike", "shieldbreaker", "pin", "judgment_strike", "body_slam", "guard_bash", "shield_bash", "aimed_shot", "silencing_shot"].map(skill);
  expect(previewAttack(s, user.id, foe.id)).toBeNull();
  for (const action of user.skills) {
    expect(skillStatus(s, user, action)).toBe("Blinded");
    expect(previewSkill(s, action.id, foe.id)).toBeNull();
  }
  user.skills = [skill("spellstrike")];
  expect(skillStatus(s, user, user.skills[0])).toBe("Blinded");
  expect(previewArea(s, user.id, "spellstrike", foe)).toBeNull();
  user.blinded = undefined;
  expect(previewArea(s, user.id, "spellstrike", foe)).toBeTruthy();
});

test("a channel can only follow before Blinded and continues after both statuses land", () => {
  const { s, user, foe } = setup();
  const id = "archmage_firestorm";
  user.skills = [skill(id)];
  const follow = () => beginChannel(s, user.id, id, { kind: "unit", unitId: foe.id });
  user.blinded = true;
  user.dazzled = 1;
  expect(follow()).toBe(s);
  user.blinded = undefined;
  const running = follow();
  expect(get(running, user.id).channel).toBeTruthy();
  const outcome = resolveArea(running, foe, skill("lightning_bolt"), at(4), false).result;
  expect(get(outcome, user.id)).toMatchObject({ channel: { skillId: id }, dazzled: 1 });
});

test("duration ticks once per completion, including End turn, and Wait Undo restores both", () => {
  const { s, user, foe } = setup();
  user.dazzled = 2;
  user.blinded = true;
  const waiting = waitUnit(s);
  expect(get(waiting, user.id).dazzled).toBe(1);
  expect(get(waiting, user.id).blinded).toBeUndefined();
  expect(get(undoMove(waiting), user.id)).toMatchObject({ dazzled: 2, blinded: true });
  expect(get(endPhase(s), user.id).dazzled).toBe(1);
  for (const n of [1, 2] as const) {
    foe.dazzled = n;
    const result = previewArea(s, user.id, "lightning_bolt", foe)!.result;
    expect(get(result, foe.id).dazzled).toBe(n);
    if (n === 1) expect(get(finishUnitTurn(result, foe.id), foe.id).dazzled).toBeUndefined();
  }
});

test.each(["dispel", "mend", "cleansing_fire"])("%s clears Dazzled and Blinded", id => {
  const { s, user, ally } = setup();
  user.skills = [skill(id), skill("purify")];
  Object.assign(ally, at(4, 4), { dazzled: 2, blinded: true, hp: 50 });
  const result = id === "dispel" ? previewDispel(s, id, ally)!.result :
    id === "mend" ? previewSkill(s, id, ally.id)!.result : resolveArea(s, user, skill(id), ally, true).result;
  expect(get(result, ally.id).dazzled).toBeUndefined();
  expect(get(result, ally.id).blinded).toBeUndefined();
});

test.each(["flame_cross", "archmage_firestorm", "spellstrike", "cleansing_fire", "flare", "detonate"])(
  "%s Blinds and Melts on the same impact, including through Flame Shield", id => {
    const { s, user, foe } = setup();
    const spell = skill(id);
    if (spell.effect.type!== "damage") throw Error(id);
    const effect = spell.effect;
    const strike = () => skillImpact(user, foe, effect, foe, spell.contact, spell.element);
    expect(strike().blinds).toBeUndefined();
    foe.chill = 1;
    foe.dazzled = 1;
    const hit = strike();
    expect(hit).toMatchObject({ melt: 50, blinds: true });
    const after = struckUnit(s, hit, user.id);
    expect(after.chill).toBeUndefined();
    expect(after).toMatchObject({ dazzled: 1, blinded: true });
    foe.elementalShield = "fire";
    expect(strike()).toMatchObject({blinds:true,damage:Math.round(hit.damage/2)});
  });

test("Imbued weapon, creature attack and a melee burn can all Blind", () => {
  const { s, user, foe, ally } = setup();
  foe.dazzled = 1;
  expect(hitResult({ ...user, imbue: "fire" }, foe).blinds).toBe(true);
  expect(hitResult({ ...user, creature: { element: "fire", leash: 3, ownerId: ally.id } }, foe).blinds).toBe(true);
  user.weapon = ally.weapon;
  user.dazzled = 1;
  foe.elementalShield = "fire";
  const after = attackUnit(s, foe.id);
  expect(get(after, user.id).blinded).toBe(true);
  expect(latestEvent(after)).toContain("Blinds " + user.name);
});

test.each(["iced staff", "iced daggers", "ice_spike", "frost_shards", "frost_nova"])(
  "%s sets Dazzled to two turns without extending Blinded", id => {
    const { s, user, foe } = setup();
    foe.dazzled = 1;
    foe.blinded = true;
    const striker = id === "iced staff" ? user : get(s, "scout");
    const strike = () => id.startsWith("iced") ? struckUnit(s, hitResult({ ...striker, iced: true }, foe), user.id)
      : get(resolveArea(s, user, skill(id), id === "frost_nova" ? user : foe, true).result, foe.id);
    const hit = strike();
    expect(hit.dazzled).toBe(2);
    if (id === "iced daggers") expect(hit.chill).toBeUndefined();
    else expect(hit.chill).toBe(id === "frost_nova" ? 2 : 1);
    foe.dazzled = 2;
    expect(strike().dazzled).toBe(2);
    const after = get(finishUnitTurn({ ...s, units: [hit, user] }, foe.id), foe.id);
    expect(after.dazzled).toBe(1);
    expect(after.blinded).toBeUndefined();
  });

test("a Dazzled enemy Mage without movement cannot shoot two squares but can hit adjacent", () => {
  const { s, user } = setup("battlemage", 5);
  const mage = get(s, "enemy_mage");
  s.units = [mage, user];
  s.phase = "enemy";
  Object.assign(mage, at(6), { chill: 2, dazzled: 1, cooldowns: { flame_cross: 2 } });
  expect(enemyReach(s)).not.toContainEqual(at(4));
  expect(get(nextEnemyAction(s), user.id).hp).toBe(user.hp);
  Object.assign(mage, at(5));
  expect(get(nextEnemyAction(s), user.id).hp).toBeLessThan(user.hp);
});

test("a Blinded enemy Slayer cannot strike even when beside its target", () => {
  const { s, user, foe } = setup("battlemage", 10);
  s.phase = "enemy";
  s.units = [foe, user];
  expect(foe.name).toBe("Enemy Slayer");
  Object.assign(foe, { dazzled: 1, blinded: true });
  expect(enemyReach(s)).toEqual([]);
  const after = nextEnemyAction(s);
  expect(get(after, user.id).hp).toBe(user.hp);
  expect(get(after, foe.id).blinded).toBeUndefined();
});
