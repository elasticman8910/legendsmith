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

**To formation** is the only gold action. The chosen lineup determines who moves first. Start battle remembers the picks, level and all twelve focus choices together on this browser for this battle. Trying again keeps them. Returning through Battles restores them on Prepare. A missing or invalid focus restores the preset for that unit only. Invalid picks restore the original four. A missing or invalid level defaults to 1 and preserves valid picks from earlier visits.

In formation and battle, keep the original level 1 heading. At higher levels show “Fighter · Lv 20 · HP 136/136” on one line. Move “Inspecting” beside the facing on inspected units at these levels to leave room for the full name.

## Unit sheet

Tap anywhere on a row outside its checkbox to open the sheet, even for an unselected or required member. Show the character name and class in the header. The Stats panel has two rows of three values, HP, Attack, Defense, Magic, Resist and Speed. Move and Range follow. Show every skill name and description in a read-only Skills panel. Prepare returns to the same selection.

## Focus picker

Use tab E of `reference/story-start-mockup.html` for the growth tiles and tab G for the picker. In The Proving Ground, open any party member’s sheet, even if unticked. Story sheets stay read-only.

- The six stat tiles show the value at the chosen level and its growth per level. Highlight focused stats in green. Move and Range stay fixed.
- Between Stats and Skills, tick one or two of Attack, Defense, Magic, Resistance, Speed and HP. Highlight checked rows in gold. Disable removing the last check and adding a third. Reset restores that member’s default.
- Show +10% for a sole focus, +8.3% for each of two and +6.7% otherwise. Refresh the tiles immediately. Changing level keeps the choices and applies them from level 1 through the chosen level. Focus has no effect at level 1.

## Promotion

The Proving Ground uses `reference/promotion-mockup.html`, tabs A–D. All six classes and their variants have a compact Focus row. Tap Change focus to expand the picker.

- Between Focus and Skills, show the promoted name, all granted skills and one chip per need. Each chip shows the current and required values. Met needs turn green with a check. Enable the gold Promote button only when both pass.
- After promotion, show the new name, “Promoted from” with the original name and Undo. Tag each added skill “New”. The party row shows the new letters and name with a “Promoted” tag. Keep the current lineup selection.
- Assassin needs level 10 and Speed 17 and grants Backstab. Guardian needs level 10 and Defense 17 and lists both Hold the Line and Fortify.
- Archmage requires level 10 and Magic 35 and gains Firestorm. Priest requires level 10 and Resistance 17 and gains Sanctuary. Speed Mage and Magic Acolyte use those same checks.
- Dropping below a requirement removes the promotion immediately. Start battle remembers choices with the lineup. The Facing line lists the enemy promotions at the selected level.

## Weapon

In The Proving Ground, show Weapon after Focus and Promotion and before Skills. Fixed equipment is plain text. The Slayer promotion explains that an axe enables Sunder and a lance is another option. After promotion show Sword, Axe and Lance in one row of buttons at least 44px tall. Highlight the equipped weapon. Show “Sweep”, “Sunder” or “Reaches 2 squares in a straight line and hits both” below. Refresh Range and Skills immediately, including the party row’s range on return.

New Slayers start with Axe. Save the choice per roster ID with the lineup at Start battle. Undo or losing eligibility clears the choice and restores Sword.

## Phone layout

At 320×568 and 390×844, use at least 12px text and 44px tap targets. No horizontal scrolling. A large party scrolls vertically to the action.
