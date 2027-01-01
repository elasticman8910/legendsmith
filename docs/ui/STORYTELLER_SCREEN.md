# The storyteller

Speak on the Story tab of [Notes](NOTES_SCREEN.md) opens
`/story/[id]/storyteller`. With no save or while choosing a new story,
return to the reader. Use the same page for playtest.

## Private chat

- Show Notes on the left, the name above the title and “· private” in the
  centre. Notes returns to the Story tab. Use a 44px gold ring containing
  the first initial on the start screen and the Notes card.
- Keep the full-width, gold-bordered “What should I do next?” above the
  conversation. Only the conversation scrolls. Show the latest reply at
  the bottom on opening, sending and asking for help.
- Start with the greeting. For each saved request, show the player's words
  on the right and a gold-bordered serif reply on the left. Cycle through
  the three replies in order across chapters. Under each reply show
  “Changes the story from your next scene.” The five voices and their
  lines live in `src/story/storytellers.ts`. This build saves requests
  locally for later use. It makes no call and generates no new scenes.
- Keep “Ask or tell <name>…” and gold Send at the bottom. Use 16px text,
  limit input to 300 characters and show the count from 250. Disable Send
  on blank input. Save immediately and clear the box on sending.
- Centre “Asking for help is free · N of 5 free requests left” below.
  Count requests by the full chapter text. At zero, show the voice's
  limit message after the fifth reply. Put a new help answer below it and
  scroll the answer into view. Disable the box and Send at zero or at the ending.

## Change storyteller

- Until the story ends, put “···” at the right of the header with the
  accessible name “More”. It opens one row below it, “Change storyteller”.
  Tapping outside or pressing Escape closes the menu.
- Add the current storyteller’s protest to the conversation and show a
  gold-edged “Change storyteller?” card below. Hide More, help, the composer
  and the counter until the player decides. Keep any unsent text.
- Show “What is already told stays in <Name>'s voice. The rest will sound
  different. The requests you have used this chapter stay used.” List the
  other four in start-screen order with their initial rings, names and
  italic titles. Keep the plain “Stay with <Name>” button full width.
- Staying replaces the card with the current storyteller’s stay line
  and leaves the save alone. Choosing someone else replaces the card with
  the outgoing voice’s farewell, a “<New name> now tells your story”
  divider and the new greeting. Update the header and composer at once.
- Scroll the conversation to show the card or latest reply. Keep earlier
  words in their original voice during this visit. On returning, show the
  saved requests in the current voice without the exchange.
- Only the storyteller ID changes in the save. Changes are free and
  unlimited, even after all five requests for the chapter are used.

## What should I do next?

Keep a single temporary answer. Asking again moves the new answer to the
end of the exchange. Help remains free even after five requests. Use the
first matching line from the selected voice.

1. Finished story.
2. Playtest open end already entered.
3. Story elsewhere. Give the voice’s travel line with the place and days.
   Show only a gold-edged card with ★ and the place, the reader’s spot or
   reason and distance with direction, and **Open the map**.
4. Arrived but still outside the scene. Give the reading line with the place name.
   Keep counting requests against the chapter last read until the reader opens.
5. Chapter card. Use the voice’s chapter line alone.
6. Pending battle already tried. Include the card below.
7. Pending battle. Use the Battle ahead title and win text with a lower-case
   first letter. For an ambush use the same public wording.
8. Visible choices. Use the current place.
9. Reading. Use the current place.

Entering a story fight counts even when the player turns back from Prepare.
Quests do not count. Recording the fight or changing scene clears the attempt.

## What can help

| Show when | Row | Detail | Link |
|---|---|---|---|
| Always on this card | Camp | Gear, loadouts and training | Open Camp |
| Board has notices | A quest | N on the board, for XP | See quests |
| Standard with difficulty change unused | Easier difficulty | Your one change | Settings |
| Story mode off | Story mode | Send them, or lower the enemy | Settings |
| Story mode on | Send them | Hear how it went | Send |
