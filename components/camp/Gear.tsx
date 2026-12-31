import { useEffect, useState } from "react";
import { gearGains, type Gear } from "../../src/translate/gear";
import { classes } from "../../src/translate/storyField";
import { classMove, loadout } from "../../src/translate/promotions";
import { equippedMove, weaponsById } from "../../src/translate/weapons";
import { equip, fits, inventory, pieceName, slots, wearer, wornAt, type Slot, type Wearer } from "../../src/story/gear";
import { statNames } from "../FocusPicker";
import { Confirm } from "./Recovery";
import "./camp.css";

type Piece = NonNullable<ReturnType<typeof wornAt>>;
export type GearEditor = {
  company: Parameters<typeof equip>[0]; user: Wearer; gear?: Gear; names: Record<string,string>;
  put: (slot: Slot, key?: string, from?: string, plain?: string) => void;
};
function label(slot: Slot) {
  return slot === "weapon" ? "Weapon" : slot === "armor" ? "Armor" : "Accessory";
}
export function Picture({ slot, piece }: { slot: Slot; piece?: Piece }) {
  return <span className={"slot-art" + (piece ? "" : " empty")} aria-hidden="true">
    <svg width="23" height="23" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.6" fill="none">
      {slot === "weapon" ? <path d="m3 21 6-6m-4-4 8 8m-6-6L17 3l4-1-1 5L11 17"/> :
        slot === "armor" ? <path d="M3 4l5-2q4 7 8 0l5 2-3 7v9l-6 2-6-2v-9zM6 16h12"/> :
          <><circle cx="12" cy="14" r="7"/><path d="M8 5l4-3 4 3-4 5z"/></>}
    </svg><i>{"◆".repeat(piece?.rank ?? 0)}</i>
  </span>;
}
export function Pictures({ user }: {user: Wearer}) {
  return <span className="slot-strip">{slots.map(slot =>
    <Picture key={slot} slot={slot} piece={wornAt(user.worn,slot)} />)}</span>;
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

export function GearPanel({ company, names, user, put }: GearEditor) {
  const [slot, select] = useState<Slot>();
  useEffect(() => {
    const close = () => select(undefined);
    window.addEventListener("popstate",close);
    return () => window.removeEventListener("popstate",close);
  },[]);
  function close() {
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
      <Picture slot={i} piece={piece}/>
      <span><b>{name}</b>{piece && <small>{benefits(piece,user)}</small>}
        {slot !== undefined && i === "weapon" && <small>{weaponNote(user,weapon)}</small>}
        {from && <small>{names[from]} {names[from] === "You" ? "are" : "is"} wearing it</small>}
        {!piece && slot !== undefined && typeof i === "string" && <small>Plain, always there</small>}
      </span>
      <strong>{action}</strong>
    </button>;
  }
  const current = slot === undefined ? undefined : wornAt(user.worn,slot);
  const choices = slot === undefined ? [] : inventory(company).filter(p => fits(user,p,slot));
  return <section className="equipment"><h2>Gear</h2>
    {slots.map(i => option(i,label(i),wornAt(user.worn,i)))}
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
