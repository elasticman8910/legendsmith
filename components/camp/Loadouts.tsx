import { useState } from "react";
import { gaps, rememberGear, deletePlace, editPlace, fillRest, matches, missingItems, putOn, type Kit, type Places } from "../../src/story/loadouts";
import { itemsById } from "../../src/translate/itemRegistry";
import { weaponsById } from "../../src/translate/weapons";
import { pieceName, type Slot, type Company, type Wearer } from "../../src/story/gear";
import { Icon } from "../BattleIcon";

export type LoadoutEditor = {
  kit: Kit;
  places: Places;
  store: (places: Places) => void;
  equip: (slots: Kit["slots"], weapon?: string, gear?: Places[number]["gear"]) => void;
  fill: (slots: Kit["slots"], missing: Slot[]) => void;
};

export function wearLoadout(kit: Kit, setup: Places[number]["setup"], equip: LoadoutEditor["equip"], gear?: Places[number]["gear"]) {
  const { slots, weapon, warning } = putOn(kit, setup);
  equip(slots, warning ? undefined : weapon, gear);
  return warning;
}

export function itemName(id: string | null) {
  return id ? itemsById.get(id)!.name : "Empty";
}

function details({ setup: {weapon,items}, gear }: Places[number], user: Wearer) {
  const parts = [weapon && (weaponsById.get(weapon)?.name ?? weapon)];
  if (gear) parts.push(pieceName("armor",user.ref,user.weapon,undefined,gear.element), ...gear.accessories.filter(Boolean).map(String));
  return [parts.filter(Boolean).join(", "), items?.filter(Boolean).map(itemName).join(", ")].filter(Boolean).join(" · ");
}
export function heldNow(kit: Kit, user: Wearer) {
  return { weapon: kit.weapon, items: kit.slots[kit.id], gear: rememberGear(user) };
}

export default function Loadouts({ kit, places, store, equip, fill, user, company }: LoadoutEditor & { user: Wearer; company: Company }) {
  const [menu, setMenu] = useState<number>();
  const [editing, setEditing] = useState<number>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ entry: Places[number]; warning: string; filled?: boolean }>();
  const held = heldNow(kit,user);
  const gear = gaps(company,kit.id,notice?.entry.gear,kit.names);
  const missing = notice ? [...gear.map(g => g.message), ...missingItems(kit, notice.entry.setup)] : [];
  function save(index: number, name: string, replace = false) {
    try {
      store(editPlace(places, index, name, replace || !places[index] ? held : undefined));
      setEditing(undefined);
      setMenu(undefined);
      setNotice(undefined);
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function start(index: number) {
    setError("");
    setMenu(undefined);
    setEditing(index);
  }
  function wear(entry: Places[number]) {
    const warning = wearLoadout(kit, entry.setup, equip, entry.gear);
    setNotice({ entry, warning });
    setMenu(undefined);
    setEditing(undefined);
  }

  return <div className="loadouts">
    {[0, 1, 2].map(index => {
      const entry = places[index];
      const on = entry && held.items && matches(held, entry.setup,entry.gear);
      return <div key={index} className={entry ? "place" : "place vacant"} data-on={on}>
        {editing === index ? <form onSubmit={event => {
          event.preventDefault();
          save(index, String(new FormData(event.currentTarget).get("name")));
        }}>
          <input aria-label="Loadout name" name="name" autoFocus maxLength={20}
            defaultValue={entry?.name ?? "Loadout " + (index + 1)} />
          {error && <p role="alert">{error}</p>}
          <div className="actions">
            <button type="button" onClick={() => setEditing(undefined)}>Cancel</button>
            <button className="primary">Save</button>
          </div>
        </form> : <>
          <button className="place-action" disabled={!held.items || on} onClick={() => entry ? wear(entry) : start(index)}>
            <span>{entry?.name ?? "Empty"}<small>{entry ? details(entry,user) : "Save what is worn now"}</small></span>
            <b>{entry ? on ? "On" : "Put on" : "Save"}</b>
          </button>
          {entry && <button aria-label={"Manage " + entry.name} aria-expanded={menu === index}
            onClick={() => setMenu(menu === index ? undefined : index)}>•••</button>}
          {menu === index && entry && <div className="place-menu">
            <button onClick={() => start(index)}>Rename</button>
            <button disabled={!held.items} onClick={() => save(index, entry.name, true)}>Replace with what is worn now</button>
            <button onClick={() => {
              if (!confirm("Delete " + entry.name + "?")) return;
              store(deletePlace(places, index));
              setMenu(undefined);
              setNotice(undefined);
            }}>Delete</button>
          </div>}
        </>}
      </div>;
    })}
    {notice && (notice.warning || missing.length > 0) && <>
      <div role="status">
        <Icon name="warning" />
        <div>{notice.warning && <div>{notice.warning}</div>}
          {!!missing.length && <strong>{notice.entry.name} is on. {missing.length === 1
            ? "1 slot still needs filling." : missing.length + " slots still need filling."}</strong>}
          {missing.map(line => <div key={line}>{line}</div>)}
          {notice.filled && missingItems(kit,notice.entry.setup).length > 0 && <div>No more items of the same kind are free.</div>}
        </div>
      </div>
      <div className="actions">
        <button onClick={() => setNotice(undefined)}>{missing.length ? "Leave empty" : "Close"}</button>
        {!!missing.length && !notice.filled && <button className="primary" onClick={() => {
          fill(fillRest(kit, notice.entry.setup),gear.map(g => g.slot));
          setNotice({ ...notice, filled: true });
        }}>Fill the rest</button>}
      </div>
    </>}
  </div>;
}
