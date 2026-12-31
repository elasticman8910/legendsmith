import { z } from "zod";
import data from "../../data/gear_pieces.json";
import { gearGains, gearSchema, type Gear } from "../translate/gear";
import { memberChoices, starters } from "../translate/storyField";
import { classWeapons } from "../translate/promotions";
import { weaponsById } from "../translate/weapons";
import { editSetup } from "./loadouts";
import type { SavedStory } from "./schema";

const kind = gearSchema.shape.accessories.unwrap().element.shape.kind;
const grade = gearSchema.shape.weapon.unwrap();
const fit = z.enum(["front","light","caster"]);
const name = z.string().trim().min(1);
const rules = z.strictObject({
  schema_version: z.literal("1.0"), armor: z.record(z.enum(starters), name), fists: name,
  names: z.record(kind,name), fits: z.record(fit,z.array(z.enum(starters)).length(2)),
  fallback: z.array(kind).length(4), superiorFrom: z.int().min(1).max(40),
  quests: z.array(z.enum(["hard","horde","mini-boss","boss"])),
}).refine(r => new Set(Object.values(r.fits).flat()).size === starters.length &&
  new Set(r.fallback).size === kind.options.length).parse(data);

export const wornSchema = z.strictObject({
  weapon: z.string().optional(), armor: z.string().optional(),
  accessories: z.array(z.string().nullable()).max(2).optional(),
});
type Worn = z.infer<typeof wornSchema>;
type Company = Pick<SavedStory,"party"|"setups"|"progress"|"gear">;
export type Slot = "weapon" | "armor" | 0 | 1;
export const slots: Slot[] = ["weapon","armor",0,1];
type Grade = z.infer<typeof grade>;
type Kind = z.infer<typeof kind>;
const title = (s: string) => s[0].toUpperCase() + s.slice(1);
const group = (ref: string) => fit.options.find(k => rules.fits[k].some(r => r === ref))!;

export function pieceName(type: string, ref: string, weapon: string, quality?: string, element?: string) {
  const base = type === "weapon" ? (weapon === "fists" && quality ? rules.fists : weaponsById.get(weapon)!.name.toLowerCase())
    : type === "armor" ? (rules.armor[ref as typeof starters[number]] ?? "armor") + (element ? " (" + title(element) + ")" : "")
    : rules.names[type as Kind];
  return quality ? title(quality) + " " + base : title(base);
}

type Piece = { key: string; name: string; grade: Grade; rank: number; gear: Gear;
  weapon?: string; armor?: string; fit?: string; kind?: Kind };
export const pieces = new Map<string, Piece>();
for (const quality of grade.options) {
  const rank = grade.options.indexOf(quality) + 1;
  function add(id: string, p: Omit<Piece,"key"|"name"|"grade"|"rank">) {
    const key = id + ":" + quality;
    const name = pieceName(p.kind ?? (p.weapon ? "weapon" : "armor"), p.armor!, p.weapon!, quality, p.gear.armor?.element);
    pieces.set(key, { key, name, grade: quality, rank, ...p });
  }
  for (const weapon of weaponsById.keys()) add(weapon,{ weapon, gear: { weapon: quality } });
  for (const armor of starters) {
    add(armor,{ armor, gear: { armor: { grade: quality } } });
    for (const element of gearSchema.shape.armor.unwrap().shape.element.unwrap().options)
      add(armor + ":" + element,{ armor, gear: { armor: { grade: quality, element } } });
  }
  for (const k of kind.options) for (const f of fit.options)
    add(f + ":" + k,{ fit: f, kind: k, gear: { accessories: [{ grade: quality, kind: k }] } });
}

export function wornAt(worn: Worn | undefined, slot: Slot) {
  return pieces.get((typeof slot === "number" ? worn?.accessories?.[slot] : worn?.[slot]) ?? "");
}
export function battleGear(worn: Worn, weapon: string) {
  const gear: Gear = {};
  for (const slot of slots) {
    const p = wornAt(worn,slot);
    if (!p || (p.weapon && p.weapon !== weapon)) continue;
    if (p.kind) (gear.accessories ??= []).push(...p.gear.accessories!);
    else Object.assign(gear,p.gear);
  }
  return Object.keys(gear).length ? gear : undefined;
}

export function wearer(save: Company, id: string) {
  const m = save.party.find(m => m.character === id)!;
  const row = save.setups.find(s => s.character === id);
  const point = save.progress.find(p => p.character === id);
  const c = memberChoices({ id, unit: m.unit, weapon: m.weapon, setup: row?.setup,
    progress: point && { level: point.level, growth: point.growth } },1);
  return { ...c, id, worn: row?.worn, weapons: classWeapons(c.ref,c.promotion), fit: group(c.ref) };
}
export type Wearer = ReturnType<typeof wearer>;
export function fits(w: Wearer, p: Piece, slot: Slot) {
  if (slot === "weapon") return !!p.weapon && w.weapons.includes(p.weapon);
  if (slot === "armor") return p.armor === w.ref;
  return p.fit === w.fit && p.kind !== wornAt(w.worn,slot ? 0 : 1)?.kind;
}
export function inventory(save: Company) {
  return save.gear.map(({piece,count}) => {
    const holders = save.setups.flatMap(s => slots.filter(i => wornAt(s.worn,i)?.key === piece)
      .map(slot => ({ id: s.character, slot })));
    return { ...pieces.get(piece)!, holders, count, free: count - holders.length };
  }).sort((a,b) => b.rank - a.rank);
}

function setSlot(worn: Worn = {}, slot: Slot, key?: string): Worn {
  if (typeof slot !== "number") return { ...worn, [slot]: key };
  const accessories = [...worn.accessories ?? [null,null]];
  accessories[slot] = key ?? null;
  return { ...worn, accessories };
}

export function equip(save: Company, id: string, slot: Slot, key?: string, from?: string, plain?: string) {
  const w = wearer(save,id);
  const p = inventory(save).find(p => p.key === key);
  const other = from && p?.holders.find(h => h.id === from);
  if (key && (!p || !fits(w,p,slot) || (!other && !p.free))) return save.setups;
  const weapon = p?.weapon ?? plain;
  if (weapon && !w.weapons.includes(weapon)) return save.setups;
  return editSetup(save.setups,id,weapon ? { weapon } : {}).map(row => {
    if (row.character === id) return { ...row, worn: setSlot(row.worn,slot,key) };
    if (other && row.character === other.id) return { ...row, worn: setSlot(row.worn,other.slot) };
    return row;
  });
}

export function changeWeapon(save: Company, id: string, previous: string) {
  const w = wearer(save,id);
  if (w.weapon === previous) return save.setups;
  const best = inventory(save).find(p => p.weapon === w.weapon && p.free > 0);
  return equip(save,id,"weapon",best?.key);
}

export function repairGear(save: SavedStory): SavedStory {
  const gear = save.gear.filter(g => pieces.has(g.piece));
  const left = new Map(gear.map(g => [g.piece,g.count]));
  const kept = new Map<string,Worn>();
  for (const {character} of save.party) {
    if (!save.setups.some(s => s.character === character && s.worn)) continue;
    const w = wearer(save,character);
    let worn: Worn = {};
    for (const slot of slots) {
      const p = wornAt(w.worn,slot);
      if (!p || !left.get(p.key) || !fits({...w,worn},p,slot) || (p.weapon && p.weapon !== w.weapon)) continue;
      worn = setSlot(worn,slot,p.key);
      left.set(p.key,left.get(p.key)! - 1);
    }
    kept.set(character,worn);
  }
  return { ...save, gear, setups: save.setups.map(s => s.worn ? {...s,worn:kept.get(s.character)} : s) };
}

export function rewardGrade(difficulty: string, level: number) {
  if (!rules.quests.some(q => q === difficulty)) return;
  return difficulty === "boss" || level >= rules.superiorFrom ? "superior" : "fine";
}

export function prize(save: Company, quality: Grade, shown: Set<string>, draw: (size: number) => number) {
  const rank = grade.options.indexOf(quality) + 1;
  const free = inventory(save).filter(p => p.free > 0 && p.rank >= rank);
  const wanted: string[] = [], fallback: string[] = [];
  const options = [...pieces.values()].filter(p => p.grade === quality && !p.gear.armor?.element);
  for (const { character } of save.party) {
    const w = wearer(save,character);
    const focus = w.focus[0];
    const preferred: Kind = focus === "hp" ? "vigor" : focus === "speed" ? "swift"
      : focus === "defense" || focus === "resistance" ? "guard" : "power";
    const taken = new Set(w.worn?.accessories?.map(k => pieces.get(k ?? "")?.kind));
    for (const slot of slots) {
      const usable = (p: Piece) => fits(w,p,slot) && (!p.weapon || p.weapon === w.weapon);
      const possible = options.filter(usable);
      fallback.push(...possible.map(p => p.key));
      if ((wornAt(w.worn,slot)?.rank ?? 0) >= rank || free.some(usable)) continue;
      const target = ([preferred,...rules.fallback] as Kind[]).find(k => !taken.has(k));
      const pick = possible.find(p => !p.kind || p.kind === target);
      if (pick) {
        wanted.push(pick.key);
        if (pick.kind) taken.add(pick.kind);
      }
    }
  }
  const fresh = wanted.filter(key => !shown.has(key));
  const list = fresh.length ? fresh : wanted.length ? wanted : fallback;
  return list[draw(list.length)];
}

export function recommendation(save: Company, p: Piece) {
  const suitable: string[] = [];
  let best: { user: Wearer; slot: Slot; gain: number } | undefined;
  for (const { character } of save.party) {
    const user = wearer(save,character);
    const amount = (piece: Piece) => Object.values(gearGains(piece.gear,user.level,piece.weapon ?? user.weapon))
      .reduce((sum,n) => sum+n,0);
    for (const slot of slots) {
      if (!fits(user,p,slot)) continue;
      if (!suitable.includes(character)) suitable.push(character);
      if (p.weapon && user.weapon !== p.weapon) continue;
      const current = wornAt(user.worn,slot);
      if (current && current.rank >= p.rank) continue;
      const gain = amount(p) - (current ? amount(current) : 0);
      if (gain > (best?.gain ?? 0)) best = { user, slot, gain };
    }
  }
  return { suitable, best };
}
