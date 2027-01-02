# Something on the road

Turn on **Random encounters** in Camp settings in a story with places.
The [map](MAP_SCREEN.md) saves the journey first. An unanswered encounter
replaces the usual road line at the destination's `camp?place` address.
A reload keeps the choice and the same fight or discovery.

Count 3–6 days walked between offers, starting over after the trip that
brought the last one. Quiet days with the switch off count. A fight gets
first turn when eligible, then help or news. If only one group fits,
use it. See [the encounter rules](../DESIGN.md#optional-road-encounters).

On every trip show the destination kind's landscape without walking figures.
Use `kind_<kind>.webp`, then the matching SVG, then the road landscape.
Shade the sky behind the day and title so both stay legible on light pictures.

## The choice

Keep the day range and destination. Above the two actions
show the title and italic account in a dark panel. Keep the reward secret.
For fights show difficulty, level and base victory XP. When stopping costs
a day, warn in orange about unpinned notices on their last day. Name one
or two, then use a count for three or more.

**Keep walking** opens the destination. The gold button carries the action
from `data/road.json`. Show **Takes a day** for a day or the item's name
with A or An for an item cost, such as **A Bandage**. After helping
or hearing news, show the outcome in place of the question, the gain in gold and the revised day range. **Go on** opens
the destination. Save the answer immediately. Reload after an answer goes
to the place. Guard the next screen against the second tap of a double tap.

## Fights

The Fire Without Badges is available from level 4. At level 6 its card
reads **Hard · Level 6 · 130 XP**. Show no gear reward.

Open Prepare with the encounter title and description. In Story mode open
the party page first, with enemy levels, XP and the choice to send or fight.
Back from Prepare returns to the unanswered encounter. A retry spends
nothing. Settle once on accepting a result, including a told result. Return
from results to the destination. A Standard defeat that sends the hero
back to Camp goes straight to that place.
