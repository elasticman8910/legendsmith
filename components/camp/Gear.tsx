import type { useOptimize } from "./Optimize";
import { useEffect, useState } from "react";
import { gearGains, type Gear } from "../../src/translate/gear";
import { classes } from "../../src/translate/storyField";
import { classMove, loadout } from "../../src/translate/promotions";
import { equippedMove, weaponsById } from "../../src/translate/weapons";
import Loadouts, { heldNow, type LoadoutEditor } from "./Loadouts";
import { matches } from "../../src/story/loadouts";
import { lockKey, toggleLock, equip, fits, inventory, pieceName, slots, wearer, wornAt, type Slot, type Wearer } from "../../src/story/gear";
import { statNames } from "../FocusPicker";
import { Confirm } from "./Recovery";
import "./camp.css";

type Piece = NonNullable<ReturnType<typeof wornAt>>;
export type GearEditor = {
  company: Parameters<typeof equip>[0]; user: Wearer; gear?: Gear; names: Record<string,string>;
  edit: (setups: GearEditor["company"]["setups"]) => void;
  put: (slot: Slot, key?: string, from?: string, plain?: string) => void;
};
function label(slot: Slot) {
  return slot === "weapon" ? "Weapon" : slot === "armor" ? "Armor" : "Accessory";
}

const weaponPaths: Record<string, string> = {
  sword: "M3 21l6-6m-4-4 8 8m-6-6L17 3l4-1-1 5L11 17",
  bow: "M5 2Q23 12 5 22L9 12ZM2 12H22M18 8l4 4-4 4",
  axe: "M4 21L17 3M9 5Q15 5 19 10L22 14Q17 18 12 16L13 11L8 9Z",
  lance: "M2 22L14 10M11 8L22 2L16 13ZM7 13L11 17",
  daggers: "M3 3L9 6L17 16L15 18L5 9ZM14 19L19 14M16 17L21 22M14 8L16 5L22 2L19 9L16 12M9 15L4 21M3 15L9 21",
  staff: "M8 22L12 10Q6 5 13 2Q20 1 19 7Q18 11 14 10L10 22ZM13 6L15 5L16 7L14 8Z",
  fists: "M6 14L3 10V5L7 4L8 2H12L13 3H17L18 5H21V12L18 16V22H6ZM7 4V8M12 3V8M17 4V9M3 9H12L14 12L9 15M6 16L18 19M6 20L18 16",
};

export function Picture({ slot, piece, weapon }: { slot: Slot; piece?: Piece; weapon?: string }) {
  return <span className={"slot-art" + (piece ? "" : " empty")} aria-hidden="true">
    <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none">
      {slot === "weapon" ? <path strokeLinecap="round" strokeLinejoin="round" d={weaponPaths[piece?.weapon ?? weapon!]}/> :
        slot === "armor" ? <path d="M3 4l5-2q4 7 8 0l5 2-3 7v9l-6 2-6-2v-9zM6 16h12"/> :
          <><circle cx="12" cy="14" r="7"/><path d="M8 5l4-3 4 3-4 5z"/></>}
    </svg><i>{"◆".repeat(piece?.rank ?? 0)}</i>
  </span>;
}
export function Pictures({ user }: {user: Wearer}) {
  return <span className="slot-strip">{slots.map(slot =>
    <Picture key={slot} slot={slot} weapon={user.weapon} piece={wornAt(user.worn,slot)} />)}</span>;
}
export function benefits(p: Piece, user: Wearer) {
  return Object.entries(gearGains(p.gear,user.level,p.weapon ?? user.weapon))
    .map(([key,n]) => statNames[key as keyof typeof statNames] + " +" + n.toFixed(1)).join(" · ");
}

function weaponNote(user: Wearer, key: string) {
  const w = weaponsById.get(key)!;
  const { ref, promotion } = user;
  const mounted = promotion?.mount || user.beasts[ref] === "horse";
  const move = equippedMove(classMove(ref,promotion),w,loadout(classes.get(ref)!.equipment,promotion,key));
  return "Move " + (move + Number(!!mounted)) + " · Range " + (mounted && key === "daggers" ? 2 : w.range) + " · " + w.note;
}

export function GearPanel({ company, names, user, put, edit, loadouts, upgrades }: GearEditor & { loadouts: LoadoutEditor; upgrades?: ReturnType<typeof useOptimize> }) {
  const [list, showList] = useState(false);
  const held = heldNow(loadouts.kit,user);
  const active = held.items && loadouts.places.find(p => matches(held,p.setup,p.gear));
  const [slot, select] = useState<Slot>();
  useEffect(() => {
    const close = () => { select(undefined); showList(false); };
    window.addEventListener("popstate",close);
    return () => window.removeEventListener("popstate",close);
  },[]);
  function close() {
    showList(false);
    select(undefined);
    if (history.state?.gearPicker) history.back();
  }
  function option(i: Slot, action: string, piece?: Piece, from?: string, plain?: string) {
    const weapon = piece?.weapon ?? plain ?? user.weapon;
    const name = piece?.name ?? (typeof i === "number" ? "Nothing" : pieceName(i,user.ref,weapon));
    const worn = action === "Worn";
    return <button key={[i,name,from].join("-")} className="piece-row" disabled={worn}
      onClick={() => {
        if (slot === undefined) {
          history.pushState({ gearPicker: true },"",location.href);
          select(i);
        } else {
          put(i,piece?.key,from,plain);
          close();
        }
      }}>
      <Picture slot={i} piece={piece} weapon={weapon}/>
      <span><b>{name}</b>{slot === undefined && <small>{label(i)}</small>}{piece && <small className="gear-gain">{benefits(piece,user)}</small>}
        {slot !== undefined && i === "weapon" && <small>{weaponNote(user,weapon)}</small>}
        {from && <small>{names[from]} {names[from] === "You" ? "are" : "is"} wearing it</small>}
        {!piece && slot !== undefined && typeof i === "string" && <small>Plain, always there</small>}
      </span>
      {slot !== undefined && <strong>{action}</strong>}
    </button>;
  }
  const current = slot === undefined ? undefined : wornAt(user.worn,slot);
  const choices = slot === undefined ? [] : inventory(company).filter(p => fits(user,p,slot));
  return <section className="equipment"><h2>Gear <small>{active?.name}</small></h2>
    {upgrades?.notice(user.id)}
    <div className="actions">
      <button disabled={!held.items} onClick={() => {
        history.pushState({ gearPicker: true },"",location.href);
        showList(true);
      }}>Loadouts</button>
      <button className="primary" onClick={() => upgrades?.open(user.id)}>Optimize</button>
    </div>
    {!held.items && <p>Choose this unit to use loadouts.</p>}
    {slots.map(i => {
      const locked = user.locked.includes(lockKey(i));
      const name = typeof i === "string" ? i : lockKey(i) + " accessory";
      return <div className="slot-line" key={i}>
        {option(i,label(i),wornAt(user.worn,i))}
        <button className="slot-lock" aria-label={(locked ? "Unlock " : "Lock ") + name}
          aria-pressed={locked} onClick={() => edit(toggleLock(company,user.id,i))}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <rect x="5" y="10" width="14" height="11" rx="2"/>
            <path d={locked ? "M8 10V7a4 4 0 0 1 8 0v3" : "M8 10V7a4 4 0 0 1 8 0"}/>
          </svg>
        </button>
      </div>;
    })}
    {list && <Confirm title={"Loadouts · " + names[user.id]} cancel="Close" back={close}>
      <Loadouts {...loadouts} user={user} company={company}/>
    </Confirm>}
    {slot !== undefined && <Confirm title={label(slot) + " · " + names[user.id]} cancel="Close" back={close}>
      {option(slot,"Worn",current)}
      {choices.filter(p => p.free && p.key !== current?.key).map(p => option(slot,"Put on",p))}
      {choices.flatMap(p => p.holders.filter(h => h.id !== user.id && p.key !== current?.key)
        .map(h => option(slot,"Take",p,h.id)))}
      {slot === "weapon" ? user.weapons.filter(k => current || k !== user.weapon).map(k => option(slot,"Put on",undefined,undefined,k))
        : current && option(slot,"Put on")}
    </Confirm>}
  </section>;
}

export function GearStash({ company, names }: GearEditor) {
  const list = inventory(company);
  const team = company.party.map(m => wearer(company,m.character));
  const total = list.reduce((sum,p) => sum+p.count,0);
  const free = list.reduce((sum,p) => sum+p.free,0);
  return <><section><h2>Stash</h2><p>{total ? total + (total === 1 ? " piece, " : " pieces, ") + free + " free"
    : "No gear yet. Hard quests pay some."}</p></section>
    {(["weapon","armor",0] as const).map(i => {
      const group = list.filter(p => i === 0 ? p.kind : p[i]);
      return group.length > 0 && <section key={i}>
        <h2>{i === 0 ? "Accessories" : i === "weapon" ? "Weapons" : "Armor"}</h2>
        {group.map(p => {
          const holders = p.holders.map(h => names[h.id]);
          const can = team.filter(w => fits({...w,worn:undefined},p,i)).map(w => names[w.id]);
          return <div className="piece-row" key={p.key}><Picture slot={i} piece={p}/>
            <span><b>{p.name}</b>{!!holders.length && <small>{holders.join(", ")} {holders.length === 1 && holders[0] !== "You" ? "wears" : "wear"} it</small>}
              {!!p.free && <small>Fits {can.join(", ") || "nobody here"}</small>}</span>
            <strong>{p.free ? "Free" : ""}{p.count > 1 && " ×" + p.count}</strong>
          </div>;
        })}
      </section>;
    })}</>;
}
