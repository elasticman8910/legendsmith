# Story mode

At [Camp](CAMP_SCREEN.md), open Settings and turn on Story mode for the current story.
Confirm once. It stays on until Start over. The player may still take command. Practice has no setting.

## Choosing a party

Open a [quest](QUESTS_SCREEN.md) or choose **Send them** on Battle ahead.
Show the title, description, objective, party count and badges. Capitalize
the objective on the story send page. **Change** opens the list. Keep the
Camp badges in both states, with a separate tick box while choosing.
Members who must come stay selected. Show Resting on recovering members
and apply the same limits as [Prepare](PREPARE_SCREEN.md).
**Fight it yourself** takes this selection into Prepare. **Send them** asks
for an account of the outing without starting a battle.

Show “You cannot see the enemy.” for an ambush. Only on sending may a
published encounter request its tied characters. Show “No word has come
back yet.” and **Try again** if the request fails. Use a pasted story locally.

## This battle

Between Objective (or quest Rewards) and Party, show Story mode beside the
heading. Keep the original level in the page header. Start Enemy levels at
Same and XP at Normal. Give each row five (−2 through +2) or three (None,
Normal, Double) keyboard buttons with a pressed state and 44px minimum
height. Keep each row together at 320px. Disable levels outside 1–40.
Show only the adjusted fight level and the chosen base victory XP per
member, or “No XP”. Both actions use the choices. A failed request leaves
the player here with “No word has come back yet.”

Keep the selection and choices on Back from Prepare or battle. A reloaded
story fight returns to the card. A quest keeps its orders in the address.

## The return

A quest opens **They have returned**. A story battle opens **It is over**.
Show the title and an italic line from the relevant pool in
`data/telling.json`. Show Victory or Defeat, XP per survivor or the range,
“No XP” when none is paid, any gold change, each injury, the unhurt group and any find. **Continue** accepts the account.

**Change what happened** opens **What happened?**. The outcome resets only
the other characters' suggestions. Give each party member one row of
Unhurt, Wounded, Downed and Killed choices. Omit Killed for the hero.
Offer Standing, Downed and Killed for guests and tied enemies. Explain
contradictions and disable Confirm until the proposed result fits the goal.
The optional text field accepts 500 characters and shows the count from 400.
Cancel restores the original account.

Continue and Confirm record exactly once, then open Results. When a sent
story party loses a member permanently, show **Fallen** after **Who fought**
as for a quest. Use each fallen member’s name, badge, class and level from
before the battle. Omit guests and opponents. Hide the panel when no party
member died. List [Hurt](RESULTS_SCREEN.md#hurt) before Fallen for injuries from
accepted accounts, including defeats. Fighting by hand on Standard uses the
same recovery rules as a fought victory outside Story mode.

Leaving or reloading before acceptance restores the notice or the battle
card without a record. The player's [words](NOTES_SCREEN.md) remain with the record.

On They have returned, show the posted piece alongside Found on success.
Settling the account awards it once, just as in a played quest.

## Sending a party to another place

A distant notice offers **Travel there** and **Send them**. The party can
fight in person only after travelling. When sending, confirm the account
to save the journey and quest together. Travel days pass before the quest
day and the party stays at the destination. Resting members follow behind.
A notice due to expire on the way needs a pin before either action.

For a [road fight](ROAD_SCREEN.md), offer both ways to play with the
usual enemy level and XP choices. The journey has already happened.
Sending spends only the fight day. Accepting the account leads through
results to the destination. Sending to a distant notice never triggers
another road encounter.

## Gold in an account

Pay for the accepted outcome, including any change made in What happened.
Enemy levels and XP choices leave gold alone. On a failed Standard quest
or road fight, Downed and Killed count towards the loss even for a sent
party. Show the change beside XP on results, omitting zero.
