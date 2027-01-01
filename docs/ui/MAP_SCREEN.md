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

Select the story's place initially, even if its star is the first lead
to an undiscovered destination. The star alone grants no discoveries.
Count days along the shortest road. From the party's saved cell, compare
row and column to name the direction, combining them for diagonals. At
the start use the author's bearing when given, even if a crowded row
forced a pin aside.

Show the name, time or “You are here”,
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
An unanswered [road encounter](ROAD_SCREEN.md) replaces this line and
survives reload until answered or dismissed by moving on.
Ignore a second tap as the road opens. Story-directed trips skip this
screen and bring everyone together. Travel never reduces the battles
left to recover. Use the same class badges as Party on the trip sheet,
including promotions.

## Looking around

At `camp?place`, Map returns to the parchment. Show a picture above the
name, kind and current day. Try the place's picture, then the kind's
landscape. Each uses WebP first, SVG second. Respect reduced motion and
the game's Motion setting.

The star opens the story here. Show the destination spot when given.
Arriving, looking around and reloading the map leave the scene unopened.
Following the star or returning to the reader here enters it once. Towns have a Notice board with the local count
or “Nothing new today” when empty. Fill the phone width with the landscape
and fade its foot into the page, including on tall phones.
Elsewhere show the local notices directly, expanding a lone notice.
“Stay the night” opens the usual rest sheet when rest is available.
If no action is available, show “Nothing keeps you here today.”
