# Story screen

The approved look is docs/ui/reference/story-screen-mockup.html, chosen by the Director on 2026-12-15. It uses the same colors, fonts, panels and buttons as the battle screen. Where this document and the mockup disagree, this document wins.

## Before you begin

Show an Easy or Standard tag beside a saved story title. Continue opens the saved line. Start, Start again, confirmed Start over and a direct visit without a save show “Before you begin”. Keep Stories and the story title above both steps.

1. “Who tells your story” offers Dawn, Echo, Ink, Hush and Fate in that order.
   Select Dawn initially. Each radio panel shows the gold initial ring, bold
   name, italic title and description. Show “Sets the voice of your private chat
   only.” and a gold Next button.
2. “When a unit goes down” shows the two difficulty cards. Select Standard initially. Show “You can change this once during the story.” Back returns to the storytellers and keeps both selections. Only the gold “Begin the story” button replaces progress. Returning to Stories leaves the previous save intact. Playtest skips both steps and starts with Dawn. Both steps fit 320 × 568 without scrolling.

## Order of the screen, top to bottom
1. Keep Stories on the left and [Camp](CAMP_SCREEN.md) beside Notes on the right. Give each link at least 44 × 44px. Center the title and chapter between them, one line each with an ellipsis. Below 360px show only the Stories arrow with its accessible name. Keep Test tools visible for playtest. Show Camp whenever the party is present during reading, including the waiting card and Battle ahead. Hide it before beginning and at the end.
2. Scene panel: the place line in gold capitals, then the earlier lines of the current scene, newest at the bottom. When they do not fit, the oldest fade out at the top.
3. Dialogue box: the current line. A spoken line shows the speaker's name on a gold tab on the box's top edge. Narration has no tab and is italic serif. When tapping the box advances the story, show “Tap to go on” in gold at the bottom right, at least 12px. The hint moves gently unless reduced motion is on. The same hint appears in battle dialogue.
4. Choices, when the scene offers them: one button per choice under the dialogue box, all with equal weight. Hide the hint while the player chooses.
5. While away, keep Camp, Notes and the last scene’s heading, picture and history.
   Replace the controls with a gold-edged card and a full-width **Open the map**.
   For a new destination show **★ The story continues at**, the place name,
   then its spot if present and the distance with direction, e.g. “The Market · 2 days north”.
   When the party left mid-scene use **★ The story waits at** with “A battle is
   ahead there”, “A choice waits there”, “The chapter ends there” or “The scene
   is not over” in place of the spot. Returning restores the same line or card.
   Hide battle, send, skip, pins and chapter actions while waiting. After a fight,
   Continue story goes from results to this card. A finished story never waits.

6. After the last line of a battle scene, the Battle ahead card replaces the dialogue box. It shows the battle title, win and lose objectives, and a gold "Begin battle" button. With a party, put a plain "Camp first" to its left. Returning from Camp preserves the card or current line.
7. When a chapter closes, show the chapter card below.
8. At the end of the story: an end card in place of the dialogue box, with "The end" in gold capitals, the ending text, the saved recap under "Saved to your notes" when available, and two buttons, "Start over" and "Stories".

Omit a dead character's dialogue from both the box and earlier lines, even
on returning from a quest. Keep narration and anyone who merely left. If
nothing remains to read, follow the jump or show the choices or card at once.

## Scene pictures

In the reader, including playtest, use the scene’s picture or, if absent, its
place’s picture. Try WebP first, then SVG. Keep the usual scene panel until
the picture loads. If neither file loads or there is no ID, keep that panel
without an error or a change in layout.

Cover the screen from the top centre. Shade the header lightly and fade the
lower part into the page colour from 40% to 80% of the screen height. Keep
earlier lines readable over the picture. Dialogue, choices and all cards
keep their own panels, including Battle ahead, chapter and ending cards.
The picture is decorative. It takes no taps and screen readers ignore it.

Fade in a new picture over 300 ms, or show it immediately with reduced
motion or Motion off. A shared picture stays in place across scenes.
Leave other screens, including battles, without the reader background.

## Chapter complete

Use state G after the last visible line. Keep Camp and Notes in the header.
In place of dialogue show the notes icon with “Chapter N complete”, the
recap title, “Saved to your notes:” and the saved words. Let long recap
text scroll inside the card. Keep both actions in view at 320 × 568.

Plain “Edit recap” opens that chapter in Notes. Gold “Next chapter” follows
the exit and shows the travel card if the next scene is elsewhere and the
story does not carry the party. Reloading or returning from Notes keeps the card in place
until the player moves on.

## Remembering a line

A round pin sits over the top right edge of the dialogue box as in tabs A, D and E. Keep its 44 × 44 tap area separate from the dialogue button. Neither the pin nor its message changes the layout. Keep the pin beside the last line during choices. Hide it on battle, chapter and ending cards.

Tapping the pin remembers the exact line and fills the pin gold. Tapping again forgets it. A story can also pin a line on first display. Announce "Remembered" above the pin for about two seconds. At capacity, keep existing lines and show "20 lines remembered. Unpin one in Notes." for a manual attempt. Unpinning remains available. Messages appear and disappear without motion.

## Presentation tiers
The mockup shows how paid tiers will change this screen later. Only tier 1 is built now.
- Tier 1, tab A: the dialogue box shows text only.
- Tier 2, tab D: one fixed picture of the speaker inside the dialogue box.
- Tier 3, tab E: a side portrait on the top left corner of the dialogue box that changes with the line's expression.
- Tier 4: the tier 3 portrait with a moving mouth and blinking.
- Tab F is built. It shows the hand-off to a battle.
- Notes opens [the story notes](NOTES_SCREEN.md) and preserves the current line.
The layout must not change between tiers: pictures fill reserved space.

## Returning from a battle
Begin battle opens the battle within the story. During a fight, Menu → Leave battle asks inside the paused sheet "Leave battle? Your progress in this fight will be lost and you will return to the story." Pause play during the prompt. The gold Stay button resumes play. The plain Leave action discards the fight and returns to Battle ahead. After a result, Menu → Leave battle returns directly to the card. A reload still returns to the card. After victory the summary offers a gold "Continue story" button. After an Easy defeat show “The fight is lost”, turns, “Everyone recovers after the fight”, gold Try again, Continue story and Back to before the battle. In Standard a loss with the protagonist fielded shows Game over with only Try again and Back to before the battle. Only Continue story records the result. It saves the outcome, turns, down and dead members, adds a history line to each fallen character’s existing person note, and opens the first matching scene for that outcome. A locked note still receives history. Deleted notes stay deleted.

Battle ahead and the fight use story character names for cast allies. The player appears as “You”, with wording such as “Lose: you die or all party members are out” and “You use Second Wind on yourself”. Keep long names on one line with an ellipsis. Preserve the grid and action row at both phone sizes. Practice allies keep roster names. Visible enemies have personal names and small role labels. Battle ahead includes the encounter description. An ambush replaces the enemy list with “You cannot see the enemy.” The reader and battle share the same gold-tab dialogue box. Battle dialogue does not enter earlier lines, notes or pins.

## Writing your own action
Built for the playtest story only while TEST_TOOLS is on. A storyteller in chat
answers the player's action. Handwritten stories offer fixed choices only.
- Tab B: when the playtest scene shows two or three choices, a "Write your own..." row appears under the choices, with a dashed outline.
- Tab C: tapping it replaces the choices with a text box, a character counter with a 200-character limit, a "Choices" button that returns to the choices, and a gold "Send" button.
- A scene that allows free typing offers at most three fixed choices.
- Choices keeps the draft. Enter adds a line break. Only Send submits. Keep Send disabled for blank text.
- Content checks and credits will arrive with the AI storyteller. At that point the game will check typed words against docs/DESIGN.md before sending them, and each written action will cost a story turn in credits.

## Rules that always hold
- At 320 by 568 the header, scene panel, dialogue box and all choices are visible without scrolling. It must also look right at 390 by 844.
- Every button and link is at least 44px tall. No text under 12px. The current line is 16px.
- All wording comes from the story data, not from the mockup.

For the playtest back link and waiting card, see [Story test tools](STORY_TEST_TOOLS.md).

With [Story mode](STORY_MODE.md) on, Battle ahead offers Send them below
Camp first and Begin battle. Begin battle always uses Same and Normal. The party page has a Story back link.
Accepting a defeat follows its story exit on either difficulty. Starting
the fight instead keeps all regular battle and Game over rules.
