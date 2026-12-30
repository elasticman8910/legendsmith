import { useState } from "react";
import { deletePlace, editPlace, fillRest, matches, missingItems, putOn, type Kit, type Places } from "../../src/story/loadouts";
import { itemsById } from "../../src/translate/itemRegistry";
import { weaponsById } from "../../src/translate/weapons";
import { Icon } from "../BattleIcon";

export type LoadoutEditor = {
  kit: Kit;
  places: Places;
  store: (places: Places) => void;
  equip: (slots: Kit["slots"], weapon?: string) => void;
};

export function wearLoadout(kit: Kit, setup: Places[number]["setup"], equip: LoadoutEditor["equip"]) {
  const { slots, weapon, warning } = putOn(kit, setup);
  equip(slots, warning ? undefined : weapon);
  return warning;
}

export function itemName(id: string | null) {
  return id ? itemsById.get(id)!.name : "Empty";
}

function details({ weapon, items }: Places[number]["setup"]) {
  return [weapon && (weaponsById.get(weapon)?.name ?? weapon), ...(items ?? []).map(itemName)].filter(Boolean).join(" · ");
}

export default function Loadouts({ kit, places, store, equip }: LoadoutEditor) {
  const [menu, setMenu] = useState<number>();
  const [editing, setEditing] = useState<number>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState<{ entry: Places[number]; warning: string; filled?: boolean }>();
  const held = { weapon: kit.weapon, items: kit.slots[kit.id] };
  const missing = notice ? missingItems(kit, notice.entry.setup) : [];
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
    const warning = wearLoadout(kit, entry.setup, equip);
    setNotice({ entry, warning });
    setMenu(undefined);
    setEditing(undefined);
  }

  return <section className="loadouts">
    <h2>Loadouts <small>Weapon and items</small></h2>
    {!held.items && <p>Choose this unit to use loadouts.</p>}
    {[0, 1, 2].map(index => {
      const entry = places[index];
      const on = entry && held.items && matches(held, entry.setup);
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
            <span>{entry?.name ?? "Empty"}<small>{entry ? details(entry.setup) : "Save what is held now"}</small></span>
            <b>{entry ? on ? "On" : "Put on" : "Save"}</b>
          </button>
          {entry && <button aria-label={"Manage " + entry.name} aria-expanded={menu === index}
            onClick={() => setMenu(menu === index ? undefined : index)}>•••</button>}
          {menu === index && entry && <div className="place-menu">
            <button onClick={() => start(index)}>Rename</button>
            <button disabled={!held.items} onClick={() => save(index, entry.name, true)}>Replace with what is held now</button>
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
            ? "1 slot still needs filling." : "2 slots still need filling."}</strong>}
          {missing.map(line => <div key={line}>{line}</div>)}
          {notice.filled && !!missing.length && <div>No more items of the same kind are free.</div>}
        </div>
      </div>
      <div className="actions">
        <button onClick={() => setNotice(undefined)}>{missing.length ? "Leave empty" : "Close"}</button>
        {!!missing.length && !notice.filled && <button className="primary" onClick={() => {
          equip(fillRest(kit, notice.entry.setup));
          setNotice({ ...notice, filled: true });
        }}>Fill the rest</button>}
      </div>
    </>}
  </section>;
}
