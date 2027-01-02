# Trade

Open **Trade** after Quests in Camp. A **Market** row labelled “Items”
also opens it in a town with a market. Keep **Story** and Settings in the
header. Below **Trade**, show a small coin and the saved balance. When
there is a market town, start the line with “Market of” and the name of
the last one visited. Shorten the town name with an ellipsis before the
balance would run out of space.

All screens use the same en-US grouping for gold, including balances,
prices, totals, receipts, quest and road rewards, and results. For example,
show 999, 1,000 and 9,999,999. Copy my turn keeps the plain number.

## Opening the market

With places, visiting a town with `shop: true` opens Trade everywhere for
the rest of that story. Starting in one counts. Without places, the first
recorded story battle opens it, regardless of outcome. Until then show
**No market yet** and explain what opens it. Visiting the address directly
uses the same check.

## Items

Show Items selected. Weapons, Armor and Accessories have a dashed border
and lock. Tapping any of them says “Opens soon.” and leaves Items selected.

- **Buy** lists Bandage, Healing Draught, Healing Tonic and Smelling Salts in
  price order. Each row has the effect in green, including which rest it
  ends, the total in the stash including carried copies, and the price
  for one. Dim prices above the current balance.
- **Sell** says “Only what nobody carries. Shops pay half.” Show only free
  copies, the number free and the sale price per copy, rounded down.
  Under the rows, count all carried copies together. Show “N more are
  carried by your party. Take one off a member to sell it.” For one,
  show “1 more is carried by your party. Take it off a member to sell it.”
  Omit the line when nobody carries anything. When nothing is free,
  show the carried line alone or “Nothing to sell.” for an empty stash.

## Confirming a trade

Tap a row to open a bottom sheet. Show the name and effect, **How many**
with minus and plus, the total and the balance before and after. Start
at one. Every tap on plus or minus counts, even in rapid succession,
between one and the limit. Limit purchases by gold and space in the
stack of 99. A full stack or insufficient gold explains the disabled Buy
button. Limit sales by the free count. Recheck the transaction on confirmation.

**Close**, Escape and browser Back dismiss the sheet. **Buy** or **Sell**
changes the stash and purse in one save, closes the sheet and shows a
receipt below the switch. A second tap in the same spot cannot activate
a control on the newly opened sheet or behind a closing sheet. A double
tap on Buy or Sell trades once. Back and reload preserve completed trades.
