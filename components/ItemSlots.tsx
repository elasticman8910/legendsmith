import { useState } from "react";
import { itemsById, type Bag } from "../src/translate/itemRegistry";
import type { Loadout } from "../src/engine/core/carriedItems";

type Stock = (Bag[number] & { total: number })[];
export type Supplies = {
  left: Stock;
  slots: Loadout;
  choose: (id: string, index: number, item: string | null) => void;
};

const name = (id: string | null) => id ? itemsById.get(id)!.name : "Empty";

export function Stash({ left }: { left: Stock }) {
  return <section>
    <h2>Stash</h2>
    {!left.length && <p>Empty</p>}
    {left.map(stack => <p key={stack.id}>{name(stack.id)} {stack.count} of {stack.total} left</p>)}
  </section>;
}

export function ItemSlots({ supplies, id }: { supplies: Supplies; id: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const slots = supplies.slots[id];
  function pick(item: string | null) {
    if (open !== null) supplies.choose(id, open, item);
    setOpen(null);
  }
  return <section>
    <h2>Items</h2>
    <div className="level-choice carried-slots">
      {(slots ?? [null, null]).map((item, i) => <button key={i} disabled={!slots}
        aria-label={`Slot ${i + 1}: ${name(item)}`} aria-pressed={open === i}
        onClick={() => setOpen(open === i ? null : i)}>{name(item)}</button>)}
    </div>
    {!slots && <p>Choose this unit to give it items.</p>}
    {open !== null && <div className="level-choice slot-options">
      <button onClick={() => pick(null)}>Empty</button>
      {supplies.left.map(({id, count}) => <button key={id} disabled={!count && slots[open] !== id}
        onClick={() => pick(id)}>{name(id)} · {count} left</button>)}
    </div>}
  </section>;
}
