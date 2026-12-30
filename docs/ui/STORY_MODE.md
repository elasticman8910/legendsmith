# Story mode

At [Camp](CAMP_SCREEN.md), open Settings and turn on Story mode for the current story.
The player may still take command. Practice has no setting.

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

## The return

A quest opens **They have returned**. A story battle opens **It is over**.
Show the title and an italic line from the relevant pool in
`data/telling.json`. Show Victory or Defeat, XP per survivor or the range,
each injury, the unhurt group and any find. **Continue** accepts the account.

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
member died. Fought story battles keep their existing results.

Leaving or reloading before acceptance restores the notice or the battle
card without a record. The player's [words](NOTES_SCREEN.md) remain with the record.
