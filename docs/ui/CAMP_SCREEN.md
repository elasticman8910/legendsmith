# Camp

Open Camp from the reader or choose **Camp first** on Battle ahead. Story and
browser Back return to the same line. Camp also works at a playtest open end.
A direct visit without a party, before beginning, after the ending or during
a fight returns to the reader.

## Order of the screen

1. Show Story on the left, Camp in the middle and “N in the party · Day D” below it.
2. With places, the reader opens [Map](MAP_SCREEN.md). Camp first and
   stories without places open Party. Keep the tabs fixed above the safe
   area in this order — Map when present, Party, Stash, [Quests](QUESTS_SCREEN.md)
   and [Trade](TRADE_SCREEN.md). Mark the selected tab in gold.
3. Keep the tab, open notice or open unit in the address so a reload restores the view.
   Switching tabs replaces the Camp history entry. Mapped places, trip sheets
   and opened quests support browser Back to the previous view.

## Party

Members behind the party show **Catching up** in gold with “Arrives tomorrow”
or “Arrives in 2 days” here, in Prepare and on the rest sheet. Hide treatment
until they are present again.

Before the first battle show one Party group. After a battle show Last line-up
in recorded order, leaving out anyone who died or left. Show everyone else
under Also in camp in party order. Omit empty groups. Give each heading a count. Show the badge,
story name, class, level and four [gear pictures](GEAR.md). Wrap the pictures below the name on narrow screens. Add a green Can promote mark when a path is open and the member is unpromoted.

When the free stock can improve the party, put “Better gear is waiting”
above the groups. Count members who would change. Show a green arrow labeled
“Better gear is free” for each member who could upgrade individually.
After accepting [Optimize party](GEAR.md#optimize), replace the card with
the change count and Undo at the same width as the other cards. Keep Rest for a day and the bottom tabs in place.

Tap a member to open the [unit sheet](PREPARE_SCREEN.md). Camp returns to
Party. Show the member’s level and XP towards the next level under the
name. At 40 show the level alone. Use actual training for stats and promotion
requirements. The player chooses a promotion. Changing focus after the first
recorded fight affects only future levels.

Every edit saves immediately. Focus edits change training history. Other edits change setups. An unusable loadout weapon leaves the saved weapon untouched, even when no weapon was saved. Leaving Camp never spends
supplies or advances the story. When no one has saved items, deal as on
Prepare, starting with the last line-up. Restore saved slots in that order
while stock lasts. On the first item change or Put on, save everyone's shown
slots together.

## Loadouts

Open Loadouts from Gear in a bottom sheet with three places. Save starts with “Loadout 1”, “Loadout 2” or
“Loadout 3”. Trim the name and require 1 to 20 characters. Names are unique
within a unit, ignoring case. Show weapon, armor, accessory kinds and items in words. Mark a
matching place On. The menu offers Rename, Replace with what is worn now and
Delete. Confirm deletion. Keep remaining entries together in saved order.

Put on leaves an unusable weapon in the loadout and explains why the held
weapon stayed. Return the member's two items before filling slots in order.
Use the best free grades as described in [Gear](GEAR.md). Never take another member's supplies. List unfilled requests below the places,
including the holder or the lack of stock. Leave empty closes the notice.
Fill the rest uses the strongest free healing item for healing and a free
revival item for revival. For missing gear follow Optimize using only free pieces and the missing slots. Keep filled slots and the weapon. Report any slot
that still has no suitable item.

## Stash

End the second header line with a coin and the gold balance.
Start with [Gear](GEAR.md#stash). Choose Items to show each stack in bag order with its effect, total count and carriers.
Use “The stash is empty.” when needed. To change a slot, go to Party.

## Phone layout

Use at least 12px text, 16px name input and 44px controls. Allow item labels
to wrap. Keep the tabs reachable in portrait at 320 × 568 and 390 × 844.

## Settings and recovery

Map, Party, Stash, Quests and Trade share a 44px Settings gear at the top
right. Keep the tab in the address when opening Settings so **Camp**
returns to that tab even after a reload. Shorten long header text with
an ellipsis to leave room for the gear.

The [Story mode](STORY_MODE.md) switch opens **Turn on Story mode?**.
Explain sending a party, choosing enemy levels and XP, and the permanent
commitment. Offer Not now and Turn on. Replace the switch with a tick and
“On for the rest of this story” after confirmation.

Between Story mode and Difficulty, only in stories with places, show
**Random encounters** and “Now and then something happens on the road.
You choose whether to stop.” This reversible switch starts off and controls
[road encounters](ROAD_SCREEN.md) for this story.

Show Difficulty and the current Easy or Standard setting. Under Standard
include “A badly hurt unit must rest.” On the story start screen, add
“A unit that ends a fight badly hurt misses the next one or two.” to Standard. Offer one change
to the other difficulty. Explain the new death and defeat rules, that prior
deaths stand, and that the change is final. Offer Keep and Change buttons
naming their difficulties. Afterward show “You have already changed this.”
The change affects future fights only. The player can still choose Killed
when editing a sent party's account.

Use the same bottom sheet as Rest for both confirmations. Trap focus,
scroll only the list, keep actions visible and accept once per opening.
Escape and browser Back cancel without saving.

Both sent parties and fought Standard victories can leave members
[Hurt](RESULTS_SCREEN.md#hurt). Treatment on Results uses the same stash as Camp.
Show **Misses 1 battle** or **Misses 2 battles** beside the level and on
the sheet, with Wounded in gold or Downed in orange. Show a single Use
button with the remaining count when treatment is possible. Spend the
weakest available healing item for Wounded or a revival item for Downed.

Once the board opens or a member needs rest, show a moon and **Rest for a day**
below the party. Open **Rest for a day?** as a bottom sheet with a gold top
edge over the dimmed Party tab. Keep focus inside. List who will be ready,
who still needs a day and, under **Gone by morning**, which notices will
expire. Include difficulty, XP and Pin on each row. Pin immediately and refresh the list, including any released notice due tonight. Stay up keeps the pin. With no such changes say “Nothing here will change but the day.”

Only the list scrolls. Keep **Stay up** and the gold **Rest** button with
the same moon side by side and in view. Stay up, Escape and browser Back
close the sheet without spending a day. Rest advances recovery and the
board once. Reloading with the sheet open keeps it open.
