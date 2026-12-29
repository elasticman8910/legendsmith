# Prepare and unit sheet

Use tabs A and B of `reference/party-progression-mockup.html`. The lettered tabs are only for the preview. Only The Proving Ground offers a level setting.

## Story battles

Begin battle opens Prepare inside the story visit. The header shows the battle title and “Prepare”. Story goes straight back to Battle ahead.

- **The battle** shows Win and Lose tags followed by “Facing” with counts grouped by enemy class in first appearance order. In an ambush replace the list with “You cannot see the enemy.” Send no enemy roster, coordinates or trigger IDs to the screen. A public goal may name an enemy.
- **Who comes** shows the chosen count and maximum. Each party row has an ally badge, name, class and a separate tick box. The protagonist “always comes”. Other required characters “must come”. Lock those ticks and disable unselected boxes at the limit. Show guests below as “Joining you” without boxes. Guests do not count toward the limit.
- **Party bag** lists the saved supplies and counts in one read-only line, or “Empty”.
- **To formation** is the only gold action. It opens the existing placement screen with the chosen members and guests. Trying again keeps that lineup. To choose again, return to Battle ahead and press Begin battle.

## Standalone battles

Only entries with `party` open Prepare. The rest open formation directly. In The Proving Ground, Battles returns to the list. Show the battle title, Prepare, the usual goals and the remaining stash.

### Fixed battles

At level 10 or higher, a new lineup starts every unit, including reserves, on its pure class. Saved choices take precedence, including promotions the player removed.

Slay the Brute shows Level 10 as plain text below the goals. Each enemy row shows its badge, name and individual level. Tap the row for a read-only sheet with stats, weapon and skills. Prepare returns to the list. The level picker, Change enemy, Shuffle and Default five are absent.

Change party opens the usual party picker with focus, promotion, weapon, tree, beast and item slots. Start battle saves those choices under the battle's own lineup key. The battle file always supplies the enemy lineup and the index fixes the party level, even when an older save contains different choices. Formation, opening Speed, Try again and the summary work as in The Proving Ground.

### The Proving Ground

Under the goals in The battle, show “Level” and six buttons in one row, 1, 5, 10, 20, 30 and 40. Use the gold selected style on exactly one choice, initially 1. Each button is at least 44px wide and tall, including at 320px. The chosen level applies to both sides.

Follow `reference/enemy-lineup-mockup.html`, tabs A–C. Under Level, show Your party and Enemy with chosen counts, limits, badges and current names. Enemy chips are red. Keep Stash and To formation below them.

**Change party** opens the party list. Show all twelve members in file order. Each row has the bold roster name and “Move N · Range N”. Show “N chosen · up to 4”. No member is required. Disable the last remaining tick and disable unticked boxes at four. The first visit selects Fighter, Guard, Scout and Mage. The unit sheet shows “Level N” beside the roster name and stats for that level, including for unticked members.

**Change enemy** opens “Choose the enemy” with “1 to 5 units · Level N”. Show twelve red badges in party order, current names and Focus. Tap a name for the sheet or a separate 44px checkbox to toggle. Keep one to five distinct members. Default five restores Fighter, Guard, Scout, Mage and Monk and resets enemy preferences. Shuffle on either screen draws the same number without replacement and resets each pick to the pure path with default equipment. Done and Prepare return to the overview.

The enemy sheet returns to Enemy. Show the Enemy prefix in its heading. Use the party’s Promotion, Weapon, Tree and Beast panels. Show Focus as a summary. Each path checks the stats it would train. Selecting it sets those stats and the starting weapon, then updates the name and badge in the list. A hybrid’s two stat choices default independently to its starting class’s stat. Beastmaster defaults to Wolf. No enemy has item slots. Start battle saves these choices separately from the party.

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

- Between Focus and Weapon, list the six paths for the starting class in registry order. Variants follow the same paths.
- Keep the pure path first, followed by hybrids in data order. Each ready row shows “Gains” with the skill name and description, every requirement with a tick, and “Promote to X”. A locked row shows the name, grants and only unmet chips. Hide the button until all checks pass. Only one promotion may be active. On the player sheet hide the other rows until Undo. On the enemy sheet keep all alternatives available for direct replacement. Buttons must be at least 44px tall.
- At level 10, choose Attack and Defense to qualify a Fighter or Guard for Knight. Choose Defense and HP to qualify a Guard or Monk for Sentinel. For Paladin choose Defense and Resistance on a Guard or Acolyte. For Runeknight choose Magic and Defense on a Mage or Guard. For Battlemage choose Attack and Magic on a Fighter or Mage. For Trickster choose Speed and Magic on a Scout or Mage. Any focus meeting the displayed thresholds works. A hybrid keeps the starter’s weapon and existing skills.
- After promotion, show the new name, “Promoted from” with the original name and Undo. Tag each added skill “New”. The party row shows the new letters and name with a “Promoted” tag. Keep the current lineup selection.
- Assassin needs level 10 and Speed 17 and grants Backstab. Guardian needs level 10 and Defense 17 and lists both Hold the Line and Fortify.
- Archmage requires level 10 and Magic 35 and gains Firestorm. Priest requires level 10 and Resistance 17 and gains Sanctuary. Speed Mage and Magic Acolyte use those same checks.
- Dropping below a requirement removes the promotion immediately. Start battle remembers choices with the lineup. Enemy chips show promotions at the selected level.

### Tree

Show the Tree between Promotion and Weapon only on promoted sheets. Each row shows its level and Reached or Locked. Level 10 lists the signature grants. Levels 16 and 19 show the passive and second skill with descriptions when reached. Knight, Sentinel, Paladin, Runeknight, Battlemage, Trickster, Sage, Summoner, Templar, Berserker, Warden, Chronomancer and Outrider have both steps. Both Trickster origins show Chill Step at 16 and Frost Shards at 19. Both Battlemage origins show Arcane Edge at 16 and Lightning Bolt at 19. Either weapon supports the full bolt. Both Paladin origins show Devotion at 16 and Judgment Strike at 19, keeping their starting weapon. Use “Not yet available” for missing grants and keep Final form locked at 25.

At levels 13 and 22, pure classes show their automatic increase. Each reached hybrid row has two separate stat buttons at least 44px tall. Highlight the selected one and update the stats above immediately. Compare both 20% increases with 5 HP worth one point. Raise the smaller to half the larger if it falls below that threshold. Show fractional amounts to one decimal on both hybrid buttons and fixed pure steps. Omit the decimal for whole amounts such as “HP +12”. A Fighter-born Knight shows “Attack +3.8” and “Defense +1.9”. A Guard-born Paladin shows “Defense +1.8” and “Resistance +1.2”. Saved selections use the new amounts without reselecting. The total includes the exact increase before rounding, so the visible change can differ by one. Level 20 opens one choice and levels 30 and 40 open both. Default each to the starter's pure stat and remember choices with the lineup. Earlier saves use these defaults. Undoing or losing the promotion removes its choices.

For either side's Archmage, Guardian and Priest, the Tree shows **Focus** and **Hex**, **Stalwart** and **Challenge**, and **Blessing** and **Prayer** respectively. At level 20 both ability rows are reached. The level-13 and level-22 increases remain automatic.

For pure promotions on both sides, show **Executioner** and **Whirlwind** on Slayer, **Vanish** and **Blink Strike** on Assassin, and **Composure** and **Bull Rush** on Juggernaut. Levels 16 and 19 use the existing tree rows. The Whirlwind description in both Tree and Skills follows the chosen weapon.

## Weapon

A Warden (WA) chooses Resistance or HP at 13 and 22. An Acolyte keeps Staff and Mend. A Monk keeps Fists and Recovery. Both show Move 3. The tree lists Lifelink, Wellspring at 16 and Sacrifice at 19.

A Chronomancer (CH) chooses Speed or Resistance at those steps. A Scout starts on Daggers and keeps Stealth. An Acolyte starts on Staff and keeps Mend. Offer both weapons before battle and save the choice. A Scout moves 5 with Daggers or 4 with Staff. An Acolyte moves 4 or 3 respectively. Show Haste, Quickening at 16 and Time Slip at 19.

A Fighter or Acolyte with Attack and Resistance can qualify for Templar (TE). Start on the original weapon, with Sword (Move 4) and Staff (Move 3) available. Switching updates the Smite description, Move and Range. A Fighter’s Sweep requires Sword. An Acolyte keeps Mend. Show Spell Ward at 16 and Condemn at 19.

A Fighter or Monk with Attack and HP can qualify for Berserker (BE). Keep the fixed Sword and Sweep or Fists and Recovery. Show Reckless Strike, then Bloodrage at 16 and Bloodthirst at 19. Both new trees offer their paired stats independently at 13 and 22. Save them with the existing lineup choices.

A Runeknight (RK) starts with Sword from Guard or Staff from Mage. Offer both on the weapon row. Remember the choice with the lineup and use the starting weapon for older saves. Both carry a shield, so show Move 3 on Sword and Move 2 on Staff. Mage keeps Flame Cross with its adjacent form on Sword. Only Guard keeps Shield Bash and Raise Shield. Show Rune Mastery at 16, the three-shield description for Elemental Shield once mastered, and Stone Wall at 19. The Tree and Skills descriptions follow the equipped weapon. Sword strikes a unit and builds behind it. Staff aims the row at a square.

A Battlemage (BM) can choose Sword or Staff. Show both in one row, with the starting weapon selected on first promotion. A Fighter starts with Sword and a Mage with Staff. The note below the buttons explains the charge or the stationary line of Fire. Refresh Move, Range and Skills immediately. Display “Needs the sword” for a Fighter’s unavailable Sweep. A Mage keeps Flame Cross, with “range 4” on a staff or “adjacent squares” on a sword. Both have Spellstrike. Remember the choice per unit at battle start and clear it if the promotion is undone or lost.

A Trickster (TR) chooses Daggers or Staff on the same row. A Scout starts on Daggers and keeps Stealth on Staff. A Mage starts on Staff and can cast the short Flame Cross on Daggers. Show Ice Illusion with either choice. Explain that iced daggers add half a magic hit on each strike and an iced staff adds one Chill per hit. Save the choice with the lineup.

For Summoner (SU), choose level 10 and focus on Magic and HP. Mage needs Magic 33 and HP 88 and keeps Flame Cross and its staff. Monk needs HP 155 and Magic 28 and keeps Recovery and fists. Both variants follow their class. Promote to Summoner adds Summon. At 16 show Tether. The level 19 row reads “Creature skills” and lists Detonate, Frost Nova, Chain Lightning and Bastion with their descriptions, in element order. Each creature and its corresponding form gain only their own second spell. Earth shows Bastion beside Rockfall. Lightning shows Chain Lightning beside Arc. The owner’s normal Skills list stays separate. Choose the element in battle. Only the promotion is saved, and creatures never appear in the lineup or use item slots.

For Sage (SG), select level 10 and focus on Magic and Resistance. Mage needs Magic 33 and Resistance 11. Acolyte needs Resistance 16 and Magic 28. Variants use the same needs. Tap Promote to Sage. Show Staff as plain text, keep Flame Cross or Mend from the starting class and mark Dispel as new. Show Purify at 16 and Cleansing Fire at 19 in the Tree. Select level 20 or higher to see both descriptions. The existing promotion, Undo, eligibility and lineup storage rules apply.

In The Proving Ground, show Weapon after Focus and Promotion and before Skills. Fixed equipment is plain text. Append “Move −1” to the staff note and list “Shield · Move −1” for Guard starters and Mage-born Runeknights. Show final Move on the sheet and in the party list. Keep learned skills in grey with their reason when the loadout prevents their use. Build the Slayer promotion text from its weapon list and granted skills. After promotion show Sword, Axe and Lance in one row of buttons at least 44px tall. Highlight the equipped weapon. Show the chosen weapon’s registry note below. Refresh Move, Range and Skills immediately, including the party row on return.

New Slayers start with Axe. Save the choice per roster ID with the lineup at Start battle. Undo or losing eligibility clears the choice and restores Sword.

## Phone layout

At 320×568 and 390×844, use at least 12px text and 44px tap targets. No horizontal scrolling. A large party scrolls vertically to the action.

## Stash and slots

In The Proving Ground, Stash shows each item’s remaining and total copies. Start with one Smelling Salts for each of the first two members present. Deal Healing Tonics one per member in party order, repeating until slots or stock run out. Removing a member releases both items immediately. Adding a member gives two empty slots.

Under Weapon on an ally sheet, show two 44px or taller buttons with names or Empty. Slots are disabled for unchosen members. Tap a slot to see Empty and the remaining counts below. Disable exhausted supplies except the current choice. Choosing closes the list. Enemy sheets have no Items section. Save with the lineup on Start battle.

## Ranger

In The Proving Ground, focus a Fighter or Scout on Attack and Speed at level 10. Ranger (RA) needs Attack 33 and Speed 11 from Fighter, or Speed 16 and Attack 28 from Scout. Variants qualify on the same terms.

The Weapon row starts on Sword for Fighter and Daggers for Scout. Both offer Bow, one target within four squares. Move stays 4 or 5 respectively. Sweep needs the sword. Stealth works with either Scout weapon. Save the weapon with the lineup.

The Tree shows Charged Shot on promotion, independent Attack or Speed choices at 13 and 22, Open Wound at 16 and Volley at 19. The skill descriptions follow the selected weapon.

## Outrider

In The Proving Ground, focus Scout or Guard on Speed and Defense. The level 10 thresholds are Speed 16 and Defense 11 for Scout, Defense 16 and Speed 11 for Guard. Variants use the same rules. Outrider (OR) keeps its starting weapon selected. The three choices are Daggers, Sword + shield and Lance + shield. Changing sets updates the saved weapon choice, equipment, skill availability and mounted stats together.

| Starting class | Daggers | Sword + shield | Lance + shield |
| --- | --- | --- | --- |
| Scout | Move 6, Range 2 | Move 5, Range 1 | Move 5, Range 2 |
| Guard | Move 5, Range 2 | Move 4, Range 1 | Move 4, Range 2 |

The Tree shows Charge, separate Speed or Defense choices at 13 and 22, Horsemanship at 16 and Ride Through at 19. Both origins gain the same steps with every weapon set. The horse shares the rider’s formation square. It takes no party slot, item allocation or separate placement.

## Beastmaster

In The Proving Ground, choose Speed and HP for a Scout or Monk and promote to Beastmaster at level 10 once both requirements are met. The Tree shows Companion at 10, separate Speed or HP choices at 13 and 22, Tamer at 16 and Lifeshare at 19.

The Beast panel follows Weapon. Tap Wolf, Bear, Hawk or Horse to highlight that choice. Wolf is the default. Starting battle saves each owner's choice with the lineup. Each card shows the beast's own stats at the chosen level, passive and ability. The Horse card reads “Can be ridden · +1 Move mounted” and lists Fleet and Kick. Its base Move 5 becomes 6 with Fleet. The Beastmaster starts mounted. Other beasts start on a free adjacent square. None takes a formation slot.
