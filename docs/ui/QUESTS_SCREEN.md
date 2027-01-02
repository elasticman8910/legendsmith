# Quests

## Quests on the map

In a story with places, add the current place beside the day. Group notices
under “Here” and “A day or more away”, hiding empty groups. Within each
group put a pinned notice first, then sort by travel time. Show the place
and “you are here” or the number of days away in place of the hook.

Open a distant notice to travel via the [trip sheet](MAP_SCREEN.md).
An address for a fight elsewhere returns to that notice. Disable travel
and dispatch if the notice would expire by arrival and say “It will be
over before you get there.” Pinning protects it. The test result buttons
appear only at the quest's location.

Hills are the first choice for Hawks Above the Goat Path, Old Nine-Toes,
Smoke on the Far Hill, The Captain Without a Company, The Bell Must Ring
and The Surveyor Who Saw Too Much. They are the second choice for Wolves
at the Lambing Pens, The Long Winter Pack, The White Wolf’s Run, The Old
Soldier and The Empty Campfire. What Spins in the Cellar prefers a town
and can also appear at a mine.

## The board

Choose Quests in Camp. Center the heading above the current day. Until the
first story fight is recorded, show “No word has reached you yet.” Afterward
display up to five notices, pinned first with a gold edge and Pinned in place of days, then oldest first. One tap anywhere on a card opens it.
Keep the address at `camp?tab=quests`, adding `&quest=<id>` for the open notice.
On reload, fall back to the board if the notice is gone.

Each card shows kind, difficulty, title, hook, base XP, gold, level, any item or piece and days
left. Use orange for “1 day left”. Use a paw for beast Hunts and Great Hunts,
a sword for other Hunts, a skull for Bounty, a shield for Watch, a person for
Rescue and an eye for Ambush. Label easy green Easy and even light gold Medium.
Hard and Horde share orange. Mini-boss and Boss share red, with a dark fill
only on Boss. Keep the words visible alongside colour and icon cues.

## Reading a notice

Display the kind above “Level N · N days left”, then the title, difficulty and
full text. The objective says “Defeat every enemy”, “Bring down their leader”,
“Bring down the beast” for a Great Hunt, or “Hold out for N turns”. Add the
guest's name and “must stay standing” if present. Show the fixed party limit
and the base XP per fighter beside the gold for the whole party, followed by any item or [piece](GEAR.md). For gear show its picture, name
and who it fits. When someone gains, show the greatest improvement with
the member's name and “better than worn”.

Use Pin at top right. Gold Pinned unpins the notice. Replacing a pin asks
“Pin this quest?” and names the notice released. Offer Not now and Pin it.
Above the actions list other unpinned notices due tonight under “Gone when
they return”. Show title, difficulty, XP and immediate Pin as on Rest. If
a pin exists, say “Pinning this lets go of” and its title. Refresh the rows
immediately. A pinned notice pauses at its current days until released or
completed, including across chapters.

Leave it returns to the board. Choose party opens [Prepare](PREPARE_SCREEN.md).
The guest joins outside the limit. The hero may stay home. An unavailable
server shows “Cannot reach that place right now.” and Try again. Reveal a
hidden force only at Start battle. Leaving before the result costs no day.

## Coming home

Continue completes a quest. After a failed attempt, Try again returns to
formation with the same party, placements and day. Return to Camp settles
the attempt. See [Results](RESULTS_SCREEN.md) for rewards and exceptions.
The two dashed TEST shortcuts use the same settlement with no casualties or
supplies spent. See [Story test tools](STORY_TEST_TOOLS.md).

Use targets at least 44 CSS pixels tall and type of at least 12 CSS pixels.
Allow wrapping and vertical scrolling down to 320 × 568.

## Sending a party

In [Story mode](STORY_MODE.md) replace Leave it with a Quests back link.
Show This battle between Rewards and Party. Match the base victory XP
in both panels. Validate the level shift and XP in the fight address on
reload. Ignore both outside Story mode. Show the party after these panels, then Fight it yourself and the gold Send
them button. The hero can stay home. Resting members cannot go, even with
Story mode off. If nobody can go, show “Everyone is resting.” and disable
dispatch, Prepare and test actions. A sent failure with the hero pays half
XP even on Standard. Only a fought Standard loss with the hero is undone.

## Gold

Show gold beside XP on the board, the opened notice and road fight cards.
A Bounty pays the full story rate. Other quests and road fights pay half.
See [Gold and trade](../DESIGN.md#gold-and-trade) for the Standard loss rule.
Results include a coin and the actual gain or loss beside XP. Use warning
colour for a loss and omit the line for zero.
