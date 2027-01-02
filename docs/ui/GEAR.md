# Worn gear

## The story unit sheet

Under Stats, list Weapon, Armor and two Accessory rows. Each row shows
a picture, name, slot and gains for this wearer at this level. One diamond
means Sturdy, two Fine, three Superior, four Exquisite and five Master.
Dim plain equipment and show
Nothing for an unused accessory slot. Show each weapon type with its own
picture, including the held type for a plain weapon. Use green for each
piece’s stat gains on the sheet, in the picker and in quest rewards.

Use the battle stat calculation for totals. Beside each affected stat show
the unrounded contribution to one decimal in green, with “green is from gear”
at the heading. Hide the key when nothing is worn. Check promotion requirements
with training alone. Use the same piece names in battle details.

## Choose a piece

Tap a row to open the [Camp](CAMP_SCREEN.md) bottom sheet. Name the slot and
member. Show the following in order.

1. The current choice marked Worn.
2. Free pieces that fit, best grade first. Put on uses one.
3. Pieces worn by another member. Name the wearer. Take returns that member
   to plain equipment or an empty accessory slot.
4. Plain, always there. Offer every legal weapon type, the starting class's
   plain armor or Nothing. List the current choice only once.

Show Move, range and the weapon note alongside weapon options. Exclude the
other accessory's kind. Keep Close below the scrolling list. Close, Escape
and browser Back leave the choice alone. Selecting a piece closes the sheet.
Save at once in Camp and only at Start battle on [Prepare](PREPARE_SCREEN.md).

## Found gear

List everyone who can use the piece under Fits. Recommend a weapon only
to someone already holding that type. Choose the greatest improvement
among those holders. If nobody gains, omit the recommendation and show
“In the stash” without Put on. Use the weapon picker to change type by hand.

## Stash

Gear opens first. Show the total and free counts. Group owned stacks under
Weapons, Armor and Accessories in descending grade order. Name the wearers.
When any are free, show Free and the names of those who fit, or “Fits nobody
here”. Keep this list read-only. With no pieces show “No gear yet. Hard quests
pay some.” Items returns to the supplies list.

## Loadouts and locks

Show Loadouts and Optimize at the top of Gear with the matching loadout name
beside the heading. Match weapon type, armor element (plain and ordinary
match), accessory kinds in either order and items in slot order. Ignore
grades. Older loadouts compare and change just weapon type and items.

Save what is worn now remembers types, including empty accessory slots.
Put on releases the unit’s own pieces first and uses the best free grade.
Keep an unusable weapon request in the loadout and explain why the current
weapon stays. Plain weapons and plain ordinary armor need no warning.
A missing element leaves plain armor and a missing accessory leaves an
empty place. List each shortage with its holders or “none left in the
stash”. Leave empty dismisses the notice. Fill the rest considers only
the missing slots and free stock. See [Camp](CAMP_SCREEN.md#loadouts).

Give each slot a separate 44px lock control. Name its action and slot,
including first or second accessory. Gold means locked. A lock follows
the slot through manual changes, Take, promotion and loadouts. Empty slots
can be locked. Only Optimize observes locks.

## Optimize

Keep weapon type. Upgrade ordinary armor and weapons by grade. Never equip
element armor or change it while worn. Keep locked slots and count their
kinds. In training order, Attack or Magic wants Power, Defense or Resistance
wants Guard, HP wants Vigor and Speed wants Swift. For a missing or repeated
second choice use Vigor, or Guard after Vigor.

1. Upgrade a wanted kind in place. For a new kind prefer an empty slot,
   then an unlocked unwanted piece of equal or lower grade.
2. Upgrade remaining unwanted kinds in place.
3. Fill empty unlocked places by highest remaining grade, breaking ties
   by Vigor, Guard, Power, Swift. Never repeat a kind.

Show the net changes by member, training, old and new pieces and exact stat
differences rounded to one decimal. Use green for gains and a minus for losses.
Explain locks that block improvements. Offer the borrowing tick only when
it makes a difference. Start unchecked. Use free copies before borrowing,
protect locked slots and elemental armor, and name recipients on donor rows.
For **Optimize** on one member, only reserves who gave up gear may take
free replacements. For **Optimize party**, all reserves remain eligible,
even with only one member chosen on Prepare. Count the final changed slots.

Keep the preview in the address. Reload recomputes from saved gear.
Cancel, Back and Escape leave gear alone. With no changes show “Nothing
better is free.” Accept applies the displayed plan once. Offer Undo beside
the change count on returning to the card or Gear. Match the width of the
other cards in Camp and on Prepare. Discard it on reload,
leaving the screen, changing party, promotion, loadouts or gear.
