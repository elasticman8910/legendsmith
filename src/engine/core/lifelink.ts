import { healHp } from "./bleed";
import type { BattleState, BattleUnit } from "./battleState";
import type { Impact } from "./impact";
import { isInBattle } from "./resolution";
import { holdsFast } from "./treeCombat";

// One row per victim, retaining each separate blow for protection, HP, and the preview.
function applyStrikes(hit: Impact, parts: number[], split: (amount: number) => number) {
  let hp = hit.hit.hp;
  delete hit.holdFast;
  delete hit.secondDamage;
  hit.strikes = [];
  for (const raw of parts) {
    const amount = split(raw);
    hp -= amount;
    hit.strikes.push(amount);
    if (!hit.holdFast && holdsFast(hit.hit, hp)) { hit.holdFast = true; hp = 1; }
    if (hp <= 0) break;
  }
  hit.damage = hit.strikes.reduce((sum, n) => sum + n, 0);
  hit.targetHpAfter = Math.max(0, hp);
  hit.defeats = hp <= 0;
}

// The share is taken from the finished hit, after all reductions. Never roll a
// second attack against the Warden. A first share may end a link mid-double.
export function splitHits(state: BattleState, user: BattleUnit, hits: Impact[]) {
  if (!user.lifelink && !hits.some(h => h.hit.lifelink || h.strikes)) return;
  const reserve = new Map<string, number>();
  function share(ally: BattleUnit, damage: number) {
    if (!ally.lifelink || damage < 2) return;
    const owner = state.units.find(w => w.id === ally.lifelink && isInBattle(w));
    if (!owner) return;
    const hp = reserve.get(owner.id) ?? owner.hp;
    if (hp <= 0) return;
    const portion = Math.floor(damage / 2);
    reserve.set(owner.id, hp - portion);
    return { id: owner.id, name: owner.name, damage: portion };
  }
  for (const h of hits) {
    const { hit } = h;
    if (h.strikes) {
      applyStrikes(h, h.strikes, amount => {
        const portion = share(hit, amount);
        if (!portion) return amount;
        if (h.shared) h.shared.damage += portion.damage;
        else h.shared = portion;
        return amount - portion.damage;
      });
    } else if (hit.lifelink && h.damage && !h.shared) {
      const first = share(hit, h.damage);
      const extra = share(hit, h.iceDamage ?? h.addedDamage ?? 0);
      const second = share(hit, h.secondDamage ?? 0);
      const extraSecond = share(hit, h.secondIceDamage ?? h.secondAddedDamage ?? 0);
      const owner = first ?? extra ?? second ?? extraSecond;
      if (owner) {
        const amount = (first?.damage ?? 0) + (extra?.damage ?? 0);
        const later = (second?.damage ?? 0) + (extraSecond?.damage ?? 0);
        h.shared = { ...owner, damage: amount, ...(later && { second: later }) };
        if (first) h.damage -= first.damage;
        if (extra && h.iceDamage) h.iceDamage -= extra.damage;
        if (extra && h.addedDamage) h.addedDamage -= extra.damage;
        if (extraSecond && h.secondIceDamage) h.secondIceDamage -= extraSecond.damage;
        if (extraSecond && h.secondAddedDamage) h.secondAddedDamage -= extraSecond.damage;
        if (second && h.secondDamage) h.secondDamage -= second.damage;
        if (h.earthDamage) h.earthDamage = Math.ceil(h.earthDamage / 2);
        let hp = hit.hp - h.damage - (h.iceDamage ?? h.addedDamage ?? 0);
        delete h.holdFast;
        if (holdsFast(hit, hp)) { h.holdFast = true; hp = 1; }
        hp -= (h.secondDamage ?? 0) + (h.secondIceDamage ?? h.secondAddedDamage ?? 0);
        if (!h.holdFast && holdsFast(hit, hp)) { h.holdFast = true; hp = 1; }
        h.targetHpAfter = Math.max(0, hp);
        h.defeats = !h.targetHpAfter;
      }
    }
    if (user.lifelink && h.burn && !h.sharedBack) {
      const back = share(user, h.burn);
      if (back) {
        h.sharedBack = back;
        h.burn -= back.damage;
        if (h.burn < user.hp) delete h.burnHeld;
      }
    }
  }
}

export function settleLinks(state: BattleState, hits: Impact[],
  damage: (state: BattleState, unit: BattleUnit, hp: number) => BattleUnit) {
  if (!state.units.some(u => u.lifelink)) return state;
  const units = state.units.map(u => {
    if (!isInBattle(u)) return u;
    for (const h of hits) {
      const lost = (h.shared?.id === u.id ? h.shared.damage + (h.shared.second ?? 0) : 0)
        + (h.sharedBack?.id === u.id ? h.sharedBack.damage : 0);
      if (lost) u = damage(state, u, Math.max(0, u.hp - lost));
      if (!u.hp) return u;
      if (u.lifelink === h.hit.id && h.damage) {
        const actual = h.hit.hp - h.targetHpAfter;
        const first = Math.min(actual, h.damage + (h.addedDamage ?? h.iceDamage ?? 0));
        const gain = Math.floor(first / 2) + Math.floor((actual - first) / 2);
        u = healHp(u, Math.min(u.maxHp, u.hp + gain));
      }
    }
    return u;
  });
  return { ...state, units };
}
