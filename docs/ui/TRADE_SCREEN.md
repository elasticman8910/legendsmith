# Trade

Open **Trade** after Quests in Camp. A **Market** row labelled “Items”
also opens it in a town with a market. Keep **Story** and Settings in the
header. Below **Trade**, show a small coin and the saved balance. When
there is a market town, start the line with “Market of” and the name of
the last one visited. Shorten the town name with an ellipsis before the
balance would run out of space.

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
  When every item is carried or the stash is empty, show “Nothing to sell.”

## Confirming a trade

Tap a row to open a bottom sheet. Show the name and effect, **How many**
with minus and plus, the total and the balance before and after. Start
at one. Limit purchases by gold and space in the stack of 99. A full
stack or insufficient gold explains the disabled Buy button. Limit sales
by the free count. Recheck the transaction on confirmation.

**Close**, Escape and browser Back dismiss the sheet. **Buy** or **Sell**
changes the stash and purse in one save, closes the sheet and shows a
receipt below the switch. A second tap in the same spot cannot activate
the next screen. Back and reload preserve completed trades.
