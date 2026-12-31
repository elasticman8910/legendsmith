import { revealHidden, syncBeasts } from "./beasts";
import { chargeDirections } from "./charge";
import { rideStops } from "./rideThrough";
import { healHp } from "./bleed";
import { broodTiles } from "./summon";
import { howlTargets, canAccelerate, previewAid } from "./support";
import { wallStrike } from "./wall";
import { rubbleAt, breakRubble } from "./rubble";
import { rubbleTargets } from "./rubbleAttack";
import { blocksStatus } from "./statusEffects";
import type { Element } from "./creatures";
import { conduct, reach } from "./elements";
import { ownDefense, credit, revive, checkVigils } from "./paladin";
import { spellPayment } from "./creatures";
import { summonOptions } from "./summon";
import { strikeBonus } from "./hybridStrikes";
import { canUseAction, leaveIllusion, atIllusion, breakIllusions } from "./ice";
import { cleanse, purification } from "./purify";
import { onBoard } from "./resolution";
import { areaCentres, tilesWithin, previewArea } from "./area";
import { pathTargets } from "./spellstrike";
import { inventory } from "./carriedItems";
import { itemsById, type Item } from "../../translate/itemRegistry";
import { isInBattle, type BattleState, type BattleUnit, type Tile } from "./battleState";
import { canTarget } from "./status";
import { hitResult, attackOptions, dealDamage, distance, skillImpact, spendAction } from "./combat";
import { isPassive, type Skill } from "../../translate/skillRegistry";

export function fortifyGroup(state: BattleState, user: BattleUnit) {
  return state.units.filter(u => u.faction === user.faction && isInBattle(u) && distance(user, u) <= 1);
}

export function fortifyBonus(user: BattleUnit, fraction: number, stat?: "resistance") {
  const own = stat === "resistance" ? user.stats.resistance : ownDefense(user);
  return Math.round(own * fraction);
}

function ready(state: BattleState, user: BattleUnit, skill: Skill) {
  return (!user.recklessAgain || !!skill.reckless) && canUseAction(user) && !state.outcome && state.phase === user.faction && isInBattle(user)
    && !user.channel && !user.silencePhases && !user.hasActed && !user.hasAttacked
    && !Object.hasOwn(user.cooldowns, skill.id);
}

// The occupant and the floor are independent. Targeting a square bypasses Stealth and interception.
export function dispelTargets(state: BattleState, user: BattleUnit, skill: Skill) {
  if (skill.effect.type !== "dispel" || !user.skills.some(s => s.id === skill.id) || !ready(state, user, skill)) return [];
  return tilesWithin(user, reach(user, skill.range)).flatMap(square => {
    const target = state.units.find(u => onBoard(u) && distance(u, square) === 0);
    const { healed, cleared: removed } = target ? purification(user, target, "dispel") : { healed: 0, cleared: [] };
    if (rubbleAt(state, square)) removed.push("Rubble");
    if (state.units.some(u => atIllusion(u, square))) removed.push("Ice Illusion");
    return removed.length || healed ? [{ square, target, healed, removed }] : [];
  });
}

export function previewDispel(state: BattleState, skillId: string, tile: Tile) {
  const user = state.units.find(u => u.id === state.selectedUnitId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !skill) return null;
  const option = dispelTargets(state, user, skill).find(o => distance(o.square, tile) === 0);
  if (!option) return null;
  const { square, target, healed, removed } = option;
  const units = state.units.map(u => u === target
    ? { ...cleanse(u, u.faction === user.faction ? "harmful" : "helpful"), hp: u.hp + healed } : u);
  const event = { type: "dispel" as const, turn: state.turn, unitId: user.id, targetId: target?.id, square, removed,
    ...(healed && { healed }) };
  const cleared = breakIllusions({ ...state, units, log: [...state.log, event] }, [square]);
  return { skill, user, target, square, removed, healed, result: spendAction(breakRubble(cleared, [square], 3), user.id, square, skill) };
}

export function skillOptions(state: BattleState, userId: string, skillId: string) {
  const user = state.units.find(unit => unit.id === userId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !skill || !ready(state, user, skill) || isPassive(skill.effect.type) || skill.end_turn || skill.area) return [];
  if (skill.effect.type === "summon") return [];
  if (skill.effect.type === "brood") return broodTiles(state, user, skill.effect.count).length ? [{ aimed: user, hit: user }] : [];
  if (skill.effect.type === "howl") return howlTargets(state, user, skill.effect.radius).length ? [{ aimed: user, hit: user }] : [];
  if (skill.effect.type === "dispel") {
    return dispelTargets(state, user, skill).flatMap(({ target }) => target ? [{ aimed: target, hit: target }] : []);
  }

  if (skill.effect.type === "lifeshare") {
    if (user.hp <= Math.ceil(user.maxHp * skill.effect.cost)) return [];
    const hit = state.units.find(u => u.companion?.ownerId === user.id);
    if (!hit || hit.defeated || hit.hp >= hit.maxHp || distance(user, hit) > reach(user, skill.range)) return [];
    const aimed = state.units.find(u => u.id === hit.companion?.coveredBy) ?? hit;
    return [{ aimed, hit }];
  }
  if (skill.effect.type === "hex" || skill.effect.type === "web") return attackOptions(state, userId, skill.range, true)
    .filter(o => o.aimed.faction !== user.faction && o.hit === o.aimed);
  if (skill.dive) return user.blinded ? [] : state.units.filter(u => (!user.challenged || u.id === user.challenged) && u.faction !== user.faction &&
    canTarget(user, u) && distance(user, u) <= reach(user, skill.range)).map(hit => ({ aimed: hit, hit }));
  if (skill.effect.type === "sacrifice") return user.hp > Math.ceil(user.maxHp * skill.effect.cost)
    ? [{ aimed: user, hit: user }] : [];
  if (skill.judgment && !user.judgment) return [];
  if (skill.effect.type === "recovery" && user.recovery) return [];
  if (skill.effect.type === "aegis") return fortifyGroup(state, user).map(hit => ({ aimed: hit, hit }));
  if (skill.effect.type === "ice_illusion" || skill.effect.type === "elemental_shield" || skill.effect.type === "fortify" || skill.effect.type === "recovery" || skill.effect.type === "stealth") return [{ aimed: user, hit: user }];
  if (skill.effect.type === "damage") {
    const enemyOnly = skill.ordinary_hit || skill.reckless || skill.drain || skill.condemn || skill.pin || skill.break_guard || skill.guard || skill.silence || skill.sunder || "current_hp" in skill.effect;
    return attackOptions(state, userId, skill.range)
      .filter(o => !enemyOnly || o.aimed.faction !== user.faction);
  }
  return supportOptions(state, user, skill);
}

function supportOptions(state: BattleState, user: BattleUnit, skill: Skill | Item) {
  return state.units.filter(unit => {
    if (unit.faction !== user.faction || distance(user, unit) > reach(user, skill.range)) return false;
    if (skill.effect.type === "revive") return unit.downed;
    if (skill.effect.type === "time_slip") return unit !== user && isInBattle(unit) && canAccelerate(unit);
    if (skill.effect.type === "lifelink" || skill.effect.type === "haste") return unit !== user && isInBattle(unit);
    if (skill.effect.type === "dispel") {
      const { healed, cleared } = purification(user, unit, "dispel");
      return isInBattle(unit) && (healed > 0 || cleared.length > 0);
    }
    if ("scale" in skill.effect && unit === user) return false;
    return isInBattle(unit) && unit.hp < unit.maxHp;
  }).map(unit => ({ aimed: unit, hit: unit }));
}

// Use actual impacts for Challenge. A line may stop short of the Guardian.
export function damagingAims(state: BattleState, user: BattleUnit, skill: Skill) {
  const aims = skill.area?.shape === "path" ? pathTargets(state, user, skill) : areaCentres(user, skill, state);
  if (!user.challenged || skill.effect.type !== "damage") return aims;
  return aims.filter(tile => previewArea(state, user.id, skill.id, tile) ||
    (skill.area?.shape === "rush" && previewArea(state, user.id, skill.id, tile, "right")));
}

export function skillStatus(state: BattleState, user: BattleUnit, skill: Skill) {
  if (user.recklessAgain && !skill.reckless) return "Reckless Strike only";
  if (user.blinded && skill.effect.type === "damage" &&
      (!skill.area || wallStrike(skill.area, user.weapon) || (skill.area.shape === "path" && user.weapon?.id === skill.area.charge_weapon))) return "Blinded";
  if (skill.judgment && !user.judgment) return "Nothing stored";
  if (skill.effect.type === "recovery" && user.recovery) return "In Recovery";
  if (skill.effect.type === "brood") {
    if (user.broodUsed) return "Already used";
    if (!broodTiles(state, user, skill.effect.count).length) return "No free square";
  }
  if (user.silencePhases) return "Silenced";
  if (user.channel) return "Channeling";
  if (Object.hasOwn(user.cooldowns, skill.id)) {
    const turns = user.cooldowns[skill.id];
    return turns === 0 ? "Ready next turn" : `Ready in ${turns + 1} turns`;
  }
  if (!canUseAction(user, skill) || user.hasActed || user.hasAttacked) return "Already acted";
  if ((skill.effect.type === "sacrifice" || skill.effect.type === "lifeshare") && user.hp <= Math.ceil(user.maxHp * skill.effect.cost)) return "Not enough HP";
  if (user.challenged && skill.effect.type === "damage" &&
      !(skill.area ? damagingAims(state, user, skill) : skillOptions(state, user.id, skill.id)).length) return "Challenged";
  if (skill.effect.type === "time_slip" && !supportOptions(state, user, skill).length) return "Nothing to speed up";
  const payment = spellPayment(state, user, skill);
  if (payment && payment.hpAfter <= 0) return "Summoner needs more than " + payment.cost + " HP";
  if (skill.effect.type === "summon") return summonOptions(state, user, skill)!.status;
  if (skill.effect.type === "dispel") return dispelTargets(state, user, skill).length ? "Ready" : "No target in range";
  if (skill.area?.shape === "rush" || skill.area?.shape === "whirlwind") return areaCentres(user, skill, state).length ? "Ready" : "No target in range";
  if (skill.area?.shape === "pounce" || skill.area?.shape === "blink") return user.blinded ? "Blinded" :
    areaCentres(user, skill, state).length ? "Ready" : "No target in range";
  if (skill.area?.shape === "charge") return chargeDirections(state, user, skill).length ? "Ready" : "No target in range";
  if (skill.area?.shape === "ride_through") return rideStops(state, user, skill).length ? "Ready" : "No target in range";
  if ((wallStrike(skill.area, user.weapon) || skill.area?.shape === "charged") && !areaCentres(user, skill, state).length) return "No target in range";
  if (skill.area?.shape === "path" && !pathTargets(state, user, skill).length) return "No target in range";
  if (skill.area || rubbleTargets(state, user, skill).length || skillOptions(state, user.id, skill.id).length) return "Ready";
  if (skill.effect.type === "heal" && !("scale" in skill.effect) && isInBattle(user) && user.hp === user.maxHp) {
    return "Already at full HP";
  }
  return "No target in range";
}

export function previewSkill(state: BattleState, skillId: string, aimedId: string) {
  return state.selectedUnitId ? previewSkillById(state, state.selectedUnitId, skillId, aimedId) : null;
}

export function previewSkillById(state: BattleState, userId: string, skillId: string, aimedId: string, element: Element = "fire") {
  const user = state.units.find(unit => unit.id === userId);
  const skill = user?.skills.find(s => s.id === skillId);
  if (!user || !skill) return null;
  const option = skillOptions(state, user.id, skillId).find(o => o.aimed.id === aimedId ||
    (skill.effect.type === "lifeshare" && o.hit.id === aimedId));
  if (!option) return null;
  const { aimed, hit } = option;
  const aid = previewAid(state, user, hit, skill);
  if (aid) return aid;
  const effect = skill.effect;
  if (effect.type === "summon" || effect.type === "shield" || effect.type === "confront") return null;
  if (effect.type === "dispel") {
    const preview = userId === state.selectedUnitId && previewDispel(state, skillId, aimed);
    return preview ? { ...preview, aimed, hit, damage: 0, defeats: false, friendly: false, targetHpAfter: hit.hp + preview.healed } : null;
  }
  if (effect.type === "ice_illusion") {
    const result = leaveIllusion(state, user, skill.id, skill.cooldown!);
    return { skill, user, aimed, hit, targetHpAfter: user.hp, damage: 0, defeats: false, friendly: false, result };
  }
  if (effect.type === "aegis" || effect.type === "elemental_shield") {
    if (element === "earth" || (effect.type === "elemental_shield" && element !== "fire" && !user.rune)) return null;
    const bonus = effect.type === "aegis"
      ? Math.round((ownDefense(user) + user.stats.resistance) * effect.fraction) : 0;
    const units = state.units.map(u => {
      if (u !== user && u !== hit) return u;
      const protection = effect.type === "aegis"
        ? { aegis: Math.max(u.aegis ?? 0, bonus), aegisSources: { ...u.aegisSources, [user.id]: bonus } } : { elementalShield: element, ...(u.rune && { rune: element }) };
      return { ...u, ...protection, ...(u === user && { castFortify: true }) };
    });
    const result = spendAction({ ...state, units }, userId, aimed, skill);
    return { skill, user, aimed, hit, targetHpAfter: hit.hp, damage: 0, defeats: false, friendly: false, result };
  }
  if (effect.type === "fortify") {
    const bonus = fortifyBonus(user, effect.fraction, effect.stat);
    const key = effect.stat ? "sanctuary" : "fortifyBonus";
    const affected = fortifyGroup(state, user);
    const units = state.units.map(u => affected.includes(u)
      ? { ...u, [key]: Math.max(u[key] ?? 0, bonus), ...(!effect.stat && u === user && { castFortify: true }) } : u);
    const result = spendAction({ ...state, units }, userId, user, skill);
    return { skill, user, aimed, hit, targetHpAfter: user.hp, damage: 0, defeats: false, friendly: false, result };
  }
  if (effect.type === "damage") {
    const source = skill.judgment ? { ...user, stats: { ...user.stats, magic: user.judgment ?? 0 } } : user;
    const stoop = skill.dive && user.skills.find(s => s.effect.type === "stoop")?.effect;
    const bonus = stoop && stoop.type === "stoop" && distance(user, hit) >= stoop.minimum ? stoop.bonus : 0;
    const impact = skill.pierce ? hitResult(user, hit, state.rules.second_hit, aimed, 0, skill.pierce, state)
      : skill.dive || skill.ordinary_hit ? hitResult(user, hit, false, hit, bonus, undefined, state) : skillImpact(source, hit, effect, aimed, skill.contact, skill.element, skill.break_guard, 0, strikeBonus(skill, hit));
    if (bonus) impact.stoopBonus = bonus;
    if (skill.pin && blocksStatus(hit, "pinned")) impact.blockedStatus = hit.rune === "ice" ? "Pinned" : "Thick Skull";
    if (skill.silence && blocksStatus(hit, "silencePhases")) impact.blockedStatus = "Silence";
    // Include resolution so a last defender dying or a target fleeing is visible before Confirm.
    conduct(state, [impact], user, skill.element === "lightning");
    const result = dealDamage(state, user.id, aimedId, impact, skill);
    return { skill, user, aimed, ...impact, result };
  }
  if (effect.type === "recovery" || effect.type === "stealth") {
    const status = effect.type === "recovery" ? { recovery: effect.fraction }
      : { stealth: { hidden: true, bonus: effect.bonus } };
    const spent = spendAction(state, user.id, user, skill);
    const units = spent.units.map(u => u.id === user.id ? { ...u, ...status } : u);
    const event = { type: effect.type, unitId: user.id, turn: state.turn };
    const result = revealHidden({ ...spent, units, log: [...spent.log, event] });
    return { skill, user, aimed, hit, targetHpAfter: user.hp, damage: 0, defeats: false, friendly: false, result };
  }
  if (effect.type === "heal" || effect.type === "revive") return previewSupport(state, user, hit, skill, effect);
  return null;
}

type Support = Item["effect"] | Extract<Skill["effect"], { type: "heal" | "revive" }>;

function restoredHp(user: BattleUnit, hit: BattleUnit, effect: Exclude<Support, { type: "dispel" }>) {
  if (effect.type === "revive") return Math.max(1, Math.round(hit.maxHp * effect.fraction));
  const amount = "scale" in effect ? user.stats.magic
    : "fraction" in effect ? Math.round(hit.maxHp * effect.fraction) : effect.amount;
  return Math.min(hit.maxHp, hit.hp + amount);
}

function previewSupport(state: BattleState, user: BattleUnit, hit: BattleUnit, skill: Skill | Item, effect: Support) {
  const type = effect.type;
  const { healed, cleared } = type === "revive" ? { healed: 0, cleared: [] } : purification(user, hit, type);
  const targetHpAfter = type === "dispel" ? hit.hp + healed : restoredHp(user, hit, effect);
  const units = state.units.map(unit => {
    let updated = unit;
    if (unit === hit) {
      const clean = cleared.length ? cleanse(hit, "harmful") : hit;
      updated = type === "revive" ? revive(hit, targetHpAfter) : healHp(clean, targetHpAfter);
    }
    return unit === user && skill.id === "mend" ? credit(updated, targetHpAfter - hit.hp) : updated;
  });
  if (!("cooldown" in skill) && user.slots && !state.bag.length) {
    const slots: typeof user.slots = [...user.slots];
    slots[slots.indexOf(skill.id)] = null;
    const index = units.findIndex(u => u.id === user.id);
    units[index] = { ...units[index], slots };
  }
  const source = { turn: state.turn, unitId: user.id, targetId: hit.id, hpAfter: targetHpAfter,
    ...(cleared.length && { cleared, healed: targetHpAfter - hit.hp }) };
  const isSkill = "cooldown" in skill;
  const healing = "scale" in effect ? { healed: targetHpAfter - hit.hp } : {};
  const event = isSkill && type !== "dispel" ? { ...source, type, skill: skill.name, ...healing }
    : { ...source, type: "item" as const, itemId: skill.id };
  const bag = isSkill ? state.bag : state.bag
    .map(stack => stack.id === skill.id ? { ...stack, count: stack.count - 1 } : stack)
    .filter(stack => stack.count > 0);
  const result = spendAction(syncBeasts(checkVigils({ ...state, bag, units, log: [...state.log, event] })), user.id, hit, skill);
  return { skill, user, aimed: hit, hit, targetHpAfter, cleared, damage: 0, defeats: false, friendly: false, result };
}

export function useSkill(state: BattleState, skillId: string, aimedId: string, element?: Element): BattleState {
  return state.selectedUnitId ? previewSkillById(state, state.selectedUnitId, skillId, aimedId, element)?.result ?? state : state;
}

export function itemOptions(state: BattleState, userId: string, itemId: string) {
  const user = state.units.find(unit => unit.id === userId);
  const item = itemsById.get(itemId);
  if (!user || user.recklessAgain || !canUseAction(user) || user.channel || !item || !inventory(state, user).some(stack => stack.id === itemId && stack.count > 0) ||
    state.phase !== "ally" || user.faction !== "ally" || state.outcome ||
    !isInBattle(user) || user.hasActed || user.hasAttacked) return [];
  return supportOptions(state, user, item);
}

export function itemStatus(state: BattleState, user: BattleUnit, item: Item) {
  if (user.recklessAgain || !canUseAction(user) || user.channel || user.hasActed || user.hasAttacked) return "Already acted";
  if (itemOptions(state, user.id, item.id).length) return "Ready";
  const allies = state.units.filter(unit => unit.faction === user.faction);
  if (item.effect.type === "revive" && !allies.some(unit => unit.downed)) return "No one is down";
  if (item.effect.type === "heal" && allies.filter(isInBattle).every(unit => unit.hp === unit.maxHp)) {
    return "Already at full HP";
  }
  return "No target in range";
}

export function previewItem(state: BattleState, itemId: string, targetId: string) {
  const user = state.units.find(unit => unit.id === state.selectedUnitId);
  const item = itemsById.get(itemId);
  if (!user || !item) return null;
  const target = itemOptions(state, user.id, itemId).find(o => o.hit.id === targetId);
  return target ? previewSupport(state, user, target.hit, item, item.effect) : null;
}

export function useItem(state: BattleState, itemId: string, targetId: string) {
  return previewItem(state, itemId, targetId)?.result ?? state;
}
