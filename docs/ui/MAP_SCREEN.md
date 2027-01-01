# Map and travel

The Camp link on a mapped story opens `camp?tab=map`. The header carries
the story title and day. Party, Stash and Quests are still one tap away.

## Reading the map

The parchment scrolls vertically within the space above the destination
card. Open with the party in view. Keep the rows tall enough for the
longest wrapped caption. Use dotted links between known places and out
to their immediate unknown neighbours. Draw a little terrain around each
known pin. The seven kinds are hills, woods, road, river, mine, farmland
and town. Use faint hills and trees in empty cells, clear of all pins
and labels. Hide more distant unknown places and roads between unknowns.

Each 44px pin is a button announcing name, state and travel time. In order
of priority, show the following.

- Blue party sign with “You are here”. If the story continues here too,
  add “The story waits here”.
- Gold star for the story.
- Red notice sign with the quest count. Add “· last day” for a notice
  that expires tonight.
- Dark terrain sign with the place name.
- Grey question mark for an unknown neighbour. Selecting this gives
  “Nobody has told you about this place yet.” Keep its name hidden.

Select the story's place initially. Show the name, time or “You are here”,
and one line about the story, local quests or kind of place. “Look around”
opens the current place. “Travel there” opens a confirmation sheet.

## A trip

Show the length and arrival day. Under “Gone before you arrive”, show
unpinned notices with no time left on arrival. Pin works immediately,
as on the rest sheet. Show each hurt member's projected arrival day and
a treatment button if a suitable item is available and the member is
present. Members already behind keep their delay. “Stay here” and Back
cancel the trip. Pins and treatments already made remain in effect.

“Travel” commits the trip once, before showing the road. The road shows
the departure and arrival days, destination and the travelling party.
The destination kind, board seed and departure day select a line from
`data/travel.json`. “Go on” and reload both open the destination.
Ignore a second tap as the road opens. Story-directed trips skip this
screen and bring everyone together. Travel never reduces the battles
left to recover. Use the same class badges as Party on the trip sheet,
including promotions.

## Looking around

At `camp?place`, Map returns to the parchment. Show a picture above the
name, kind and current day. Try the place's picture, then the kind's
landscape. Each uses WebP first, SVG second. Respect reduced motion and
the game's Motion setting.

Use the star to return to the story here. Use the current spot's name
when there is one. Towns have a Notice board with the local count.
Elsewhere show the local notices directly, expanding a lone notice.
“Stay the night” opens the usual rest sheet when rest is available.
If no action is available, show “Nothing keeps you here today.”
