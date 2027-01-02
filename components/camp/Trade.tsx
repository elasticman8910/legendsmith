"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { balance, market, stock, trade, type Side } from "../../src/story/trade";
import { stackSchema, type Item } from "../../src/translate/itemRegistry";
import { Icon } from "../BattleIcon";
import { useStory } from "../StorySession";
import { Confirm } from "./Recovery";
import { Coin, formatGold } from "./Gold";
import "./trade.css";

type Row = ReturnType<typeof stock>[number];

// The sheet can close over a tab. Compare the actual tap times even if
// the browser was busy drawing the next screen when the second tap arrived.
export function useTradeGuard() {
  const last = useRef<{ x: number; y: number; time: number } | null>(null);
  return (event: React.MouseEvent) => {
    if (!event.detail) return;
    const { clientX: x, clientY: y, timeStamp: time } = event;
    const tap = last.current;
    if (tap && (time - tap.time < 350 || event.detail > 1) && Math.hypot(x - tap.x, y - tap.y) < 30) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    // Check for a tap carried over from the row first. Quantity taps never arm the guard.
    const button = (event.target as Element).closest(".market button");
    last.current = button && !button.closest(".trade-amount") ? { x, y, time } : null;
  };
}

function effect(item: Item) {
  const rest = item.effect.type === "heal" ? "Wounded" : item.effect.type === "revive" ? "Downed" : "";
  return item.description.split(" · ")[0] + (rest ? " · ends a " + rest + " rest" : "");
}

function Exchange({ row, side, back, receipt }: {
  row: Row; side: Side; back: () => void; receipt: (message: string) => void;
}) {
  const { story, progress, update } = useStory();
  const [quantity, setQuantity] = useState(1);
  const { item, price, limit, count } = row;
  const buy = side === "buy";
  const total = quantity * price;
  const after = balance(progress.gold, buy ? -total : total);
  function accept() {
    const next = trade(story, progress, side, item.id, quantity, new Date().toISOString());
    if (next === progress) return;
    update(next);
    const name = item.name + (quantity === 1 || item.name.endsWith("s") ? "" : "s");
    receipt(buy ? `Bought ${quantity} ${name}.` : `Sold ${quantity} ${name} for ${formatGold(total)}.`);
  }
  return <Confirm title={item.name} cancel="Close" action={buy ? "Buy" : "Sell"}
    disabled={quantity > limit} back={back} accept={accept}>
    <p className="item-effect">{effect(item)}</p>
    <div className="trade-amount">
      <b>How many</b>
      <button aria-label="Minus" disabled={quantity <= 1} onClick={() => setQuantity(n => Math.max(1, n - 1))}>−</button>
      <output>{quantity}</output>
      <button aria-label="Plus" disabled={quantity >= limit} onClick={() => setQuantity(n => Math.min(limit, n + 1))}>+</button>
    </div>
    <div className="trade-total"><b>Total</b><Coin amount={total}/></div>
    <p aria-live="polite">{!limit ? count === stackSchema.shape.count.maxValue ? "The stash holds 99 at most." : "Not enough gold."
      : <>You have {formatGold(progress.gold)} gold. {buy ? formatGold(after) + " is left after this." : "You will have " + formatGold(after) + " after this."}</>}</p>
  </Confirm>;
}

export default function Trade() {
  const { story, progress } = useStory();
  const params = useSearchParams();
  const [message, receipt] = useState("");
  const [locked, showLocked] = useState(false);
  if (!market(story,progress).open) return <section className="market-closed">
    <h2>No market yet</h2>
    <p>{story.places ? "Trade opens for good when you first reach a town with a market." : "Trade opens after your first battle."}</p>
  </section>;

  const sell = params.has("sell");
  const side = sell ? "sell" : "buy";
  const rows = stock(progress, side);
  const carried = sell ? progress.bag.reduce((n, stack) => n + stack.count, 0)
    - rows.reduce((n, row) => n + row.count, 0) : 0;
  const selected = rows.find(row => row.item.id === params.get("item"));
  const path = "?tab=trade" + (sell ? "&sell" : "");
  function change(selling: boolean) {
    receipt("");
    showLocked(false);
    history.replaceState(null, "", "?tab=trade" + (selling ? "&sell" : ""));
  }
  function back() {
    if (history.state?.tradeSheet) history.back();
    else history.replaceState(null, "", path);
  }
  return <div className="market">
    <div className="shops">
      <button aria-pressed="true" onClick={() => showLocked(false)}><Icon name="items"/>Items</button>
      {["Weapons","Armor","Accessories"].map(name => <button key={name} onClick={() => showLocked(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10V7a5 5 0 0 1 10 0v3"/><rect x="5" y="10" width="14" height="11" rx="2"/></svg>
        {name}</button>)}
    </div>
    {locked && <p role="status">Opens soon.</p>}
    <section>
      <div className="tell-choices">
        <button aria-pressed={!sell} onClick={() => change(false)}>Buy</button>
        <button aria-pressed={sell} onClick={() => change(true)}>Sell</button>
      </div>
      {message && <p role="status">{message}</p>}
      {sell && <p>Only what nobody carries. Shops pay half.</p>}
      {!rows.length && !carried && <p>Nothing to sell.</p>}
      {rows.map(({ item, count, price }) => <button key={item.id} className="merchandise" aria-haspopup="dialog"
        onClick={() => history.pushState({tradeSheet:true}, "", path + "&item=" + item.id)}>
        <Icon name={item.effect.type === "revive" ? "skills" : "items"}/>
        <span><b>{item.name}</b><small className="item-effect">{effect(item)}</small>
          <small>{sell ? count + " free" : "You have " + (count || "none")}</small></span>
        <strong className={!sell && progress.gold < price ? "unaffordable" : ""}>{formatGold(price)}</strong>
      </button>)}
      {carried > 0 && <p>{carried === 1
        ? "1 more is carried by your party. Take it off a member to sell it."
        : carried + " more are carried by your party. Take one off a member to sell it."}</p>}
    </section>
    {selected && <Exchange key={selected.item.id} row={selected} side={side} back={back} receipt={receipt}/>}
  </div>;
}
