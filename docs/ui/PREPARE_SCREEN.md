# Prepare and unit sheet

Use tabs A and B of `reference/party-progression-mockup.html`. The lettered tabs are only for the preview. Only standalone battles with a party offer a level setting.

## Story battles

Begin battle opens Prepare inside the story visit. The header shows the battle title and “Prepare”. Story goes straight back to Battle ahead.

- **The battle** shows Win and Lose tags followed by “Facing” with counts grouped by enemy class in first appearance order. In an ambush replace the list with “You cannot see the enemy.” Send no enemy roster, coordinates or trigger IDs to the screen. A public goal may name an enemy.
- **Who comes** shows the chosen count and maximum. Each party row has an ally badge, name, class and a separate tick box. The protagonist “always comes”. Other required characters “must come”. Lock those ticks and disable unselected boxes at the limit. Show guests below as “Joining you” without boxes. Guests do not count toward the limit.
- **Party bag** lists the saved supplies and counts in one read-only line, or “Empty”.
- **To formation** is the only gold action. It opens the existing placement screen with the chosen members and guests. Trying again keeps that lineup. To choose again, return to Battle ahead and press Begin battle.

## Standalone battles

Only entries with `party` open Prepare. The rest open formation directly. In The Proving Ground, Battles returns to the list. Show the battle title, Prepare, the usual goals and Facing line, and the read-only index bag or “Empty”.

Under Facing in The battle, show “Level” and six buttons in one row, 1, 5, 10, 20, 30 and 40. Use the gold selected style on exactly one choice, initially 1. Each button is at least 44px wide and tall, including at 320px. The chosen level applies to both sides.

Show all twelve members in file order. Each row has the bold roster name and “Move N · Range N”. Show “N chosen · up to 4”. No member is required. Disable the last remaining tick and disable unticked boxes at four. The first visit selects Fighter, Guard, Scout and Mage. The unit sheet shows “Level N” beside the roster name and stats for that level, including for unticked members.

**To formation** is the only gold action. The chosen lineup determines who moves first. Start battle remembers the picks, level and all twelve training allocations together on this browser for this battle. Trying again keeps them. Returning through Battles restores them on Prepare. A missing or invalid allocation restores the preset for that unit only. Invalid picks restore the original four. A missing or invalid level defaults to 1 and preserves valid picks from earlier visits.

In formation and battle, keep the original level 1 heading. At higher levels show “Fighter · Lv 20 · HP 136/136” on one line. Move “Inspecting” beside the facing on inspected units at these levels to leave room for the full name.

## Unit sheet

Tap anywhere on a row outside its checkbox to open the sheet, even for an unselected or required member. Show the character name and class in the header. The Stats panel has two rows of three values, HP, Attack, Defense, Magic, Resist and Speed. Move and Range follow. Show every skill name and description in a read-only Skills panel. Prepare returns to the same selection.

## Training picker

Use tabs A, B and C of `reference/training-picker-mockup.html` for preset, split and unspent points. Only trained members of a standalone party get this section between Stats and Skills. Unticked units can also be edited. Story sheets stay read-only.

- Show “Training” and “N points at level L”. List HP, Attack, Magic, Defense, Resist and Speed in that order. Show “+1 each” except for HP, where one point adds body HP divided by six. Show fractional worth to one decimal place, for example “+8.3 each”.
- Each row has a minus, a point count and a plus. Disable minus at zero and all plus buttons when the budget is spent. Highlight allocated rows in gold. Update stats on every tap, with a gold edge and “+N trained” for each stat with points. N counts points, including for HP.
- Show “N left to place” and Reset. Reset restores this unit’s current-level preset. Unspent points turn the count amber and add “· N points unspent” in amber after Move and Range on Prepare. The player can still go to formation.
- When the level changes, presets follow the new budget. Keep custom counts and leave any extra points unspent. If over budget, remove one point at a time from the largest count, using the earlier row for ties.

## Phone layout

At 320×568 and 390×844, use at least 12px text and 44px tap targets. No horizontal scrolling. A large party scrolls vertically to the action.
