# Story test tools

Use the single TEST_TOOLS switch. Off hides the Stories panel, shows “Story not found”
on all playtest pages and makes the check return 404.

## Stories and Test tools

1. Below the story cards, show a dashed “Playtest story” panel with a TEST tag.
   Say “Play scenes written by the storyteller in chat. Not a real story.”
   “Open test tools” opens /story/playtest/tools.
2. Keep Stories on the left of the fixed header, Test tools centered and a solid teal
   TEST tag on the right. The tag has no action. Only the body below scrolls.
3. “Paste from the storyteller” labels a five-line box with its own scrolling.
   Paste fills it or says “Press and hold in the box to paste.” Load it checks the
   text. Show “Loaded. N scenes added, N replaced. N open ends.” in green. Use “1 scene added” and “1 open end” for one.
   For a reset say “Loaded, but your saved place no longer fits. The story will start
   from the beginning.” In red show “Not loaded. Nothing was changed.” with the
   errors and “Copy errors for the storyteller” below. Copy errors as plain text.
4. “Play from where I was” is the one gold action. Disable it without a valid story.
   Opening any playtest page without a usable story shows these tools and the reason.
5. Mode follows Play. Select Easy or Standard for the next fight. A new playtest defaults to Standard. Jump, Start over and pasting keep the chosen mode. Load save restores the saved mode, including Easy for versions through 1.7. Regular stories never show this switch.
6. Storyteller follows Mode. Five test buttons select Dawn (initially), Echo,
   Ink, Hush or Fate. Show “Real players choose once, before the story begins.”
   Changing voice keeps the requests. Jump and Start over keep the voice and
   clear requests and the attempted battle. Load save uses Dawn through 1.14.
7. “Jump to a scene” lists each scene id followed by the chapter, in story order.
   Mark unfinished destinations “(open end)”. Disable the list and Jump until a story
   passes the check.
8. “Save as text” offers Copy save and Load save. Disable Copy save without a save
   and Load save without a checked story.
9. Under “Playtest story”, Copy whole story copies the raw source. Start over asks
   “Start over and erase your saved progress and all your notes?” and keeps the story.
   Clear all asks “Remove the playtest story and its save?” and removes both.

## Places in playtest stories

Load a whole 1.11 story with places or add them in a pack. Include the
complete place when adding a link, spot, direction or picture. Keep its
ID, name and kind.
Places left out of a pack stay in the story. A pack cannot clear the list.
Load it checks the merged story, including every scene's location. The
loaded and replaced counts still refer to scenes.

The reader keeps showing the author's place text, including in a carried
scene. Picture IDs are checked even in stories without places. No pictures
are needed for a pack to pass validation. An open end borrows `at` from the first referring scene and
leaves out its `spot`, `carried` and `picture`.

With places, Copy my turn includes `places` with any directions, the current
`at` and any `spot`. It omits picture IDs and `carried`. Without places the
turn stays unchanged.

A mapped turn also includes `party_at`, `known`, `days_from_party` (one
`id` and `days` per place, even unknown ones) and `days_travelled`. A pack
extends the saved layout. Filling an open end can stop the story before
a distant scene. While stopped, `waiting_for` identifies that scene and
`entered: false` distinguishes it from a scene the party left mid-line.
The chapter remains the one last read. Jump travels to each stop and opens
the reader there, including along chains of silent scenes. Try the
[four-place story](../../tests/fixtures/story-waits.json) and win the opening battle.
Load save repairs old map references. Use the [six-place test story](../../tests/fixtures/map.json)
to try travel. Skip a quest only after reaching it.

## Jump and save controls

These tools apply only to the playtest story. Jump asks “Jump to <scene id>? This
replaces your current place and notes. Copy your save first if you want it back.”
On confirmation show “Jumped to <scene id>.” or “No playable route reaches <scene id>.”
Stay in Test tools. Tap Play from where I was to read.

Jump can stop at the first visible line of a chapter-ending scene or pass
through its card and save the finished recap. At a fork it follows the
first matching condition. Where routes meet, earlier choices and deaths
can still lead to different destinations. Missing destinations in these
lists are open ends until the storyteller supplies them.

Copy save uses the usual Copied message or selectable text box. Load save opens a
bottom sheet with a dashed teal top edge, “Load a save” and a TEST tag. The five-line
text box scrolls inside itself. Paste fills it or says “Press and hold in the box to
paste.” Cancel closes the sheet. Load it checks the save first. Keep an invalid save
in the box and show “Not loaded. This save does not fit the current playtest story.”
For a valid save ask “Replace your current place with this save?” On confirmation
close the sheet and show “Save loaded.” Keep the whole sheet visible at 320 × 568.

## Reader

Keep Notes in place. Use a teal Test tools back link. At an open end keep the scene
and earlier lines including the chosen words. Replace dialogue, pin and end card with
a dashed panel headed “Waiting for the storyteller” and a TEST tag. Say “The story is
written up to here. Copy your turn, paste it in the chat, then paste the reply in Test
tools.” Offer “Copy my turn” and “Test tools”. Never show or advance the temporary line.

## Phone layout

Use a 1.5px dashed teal (#6fd6c8) border, teal text and faint teal fill for test controls.
Keep controls at least 44px tall, type at least 12px and inputs at 16px at both 320 × 568
and 390 × 844. After any copy show “Copied” for about two seconds. If refused, show
the text in a selectable box.

## Story battles

With TEST_TOOLS on, these controls appear in every story. Standalone battles stay
unchanged. Use the same dashed teal controls and TEST tags as the reader.

- Below Begin battle, Skip battle opens a bottom sheet with a dashed teal top edge.
  Tag the button and the “Skip this battle” heading. Outcome starts on Won, with
  Lost beside it. Disable Lost in Standard and show “A loss in Standard is game over.”
  Under “At the end of the fight” list the default lineup, or legacy cast, by story name.
  Add “Others in this fight” for guests and tied opponents. Begin each row on Standing. Offer Down for everyone, Died for Standard companions and guests, and Died for enemies in either mode. Disable Continue story for a win with a required standing guest fallen or a tied defeat target still standing. An inline ambush requires Reveal for skip before showing these rows. Skipping never plays dialogue.
  Turns starts at 5 and ranges from 1 to 99.
- Only the member list scrolls. Four rows fit at 320 × 568. Cancel closes without saving.
  Continue story uses ordinary exits, history and party changes and keeps the bag.
  Show [results](RESULTS_SCREEN.md) for a party. Skip and Jump award ordinary XP and pay gold for victories.
  Jump opens the destination directly. Before any fight, recheck the starting
  level after a paste. Load save migrates earlier versions to 1.12.
- Copy my turn includes the storyteller ID and every saved request in order
  as `{ chapter, scene, text }`. Help answers stay out of the turn.
  Include closed chapters in `player_notes` with their final titles and saved
  words, even when the player left them unedited.
- Copy my turn includes the current gold balance in `gold`, the mode, `expected_level` and each party member’s `level`. Battle arrivals and copied results distinguish down and dead.
  Jump tries standing, down and eligible deaths for party members, guests and tied opponents. Copy battle result and the remembered result in Copy my turn include personal names, roles, classes and character IDs, plus the encounter title and difficulty. Paste checks encounters and talk along with the story and fills open exits as usual. The full pasted story stays local, including hidden cast information.
  Only Easy also tries a loss.
- Beside the real result actions, show Copy battle result with a TEST tag.
  Copying leaves the result on screen and records nothing. Use the same Copied
  message and manual fallback as Copy my turn. A Standard loss with the hero fielded gives Game over. There are no result buttons there, so
  Copy battle result is unavailable.
- Start over and Clear all in Test tools forget the last result only when it
  belongs to the playtest story.

## Write your own action

Only the playtest reader with TEST_TOOLS on offers “Write your own...” under two
or three choices. Use the regular reader colors and pen icon from the story mockup.
The dashed row is as tall as a choice. Four choices fill every slot and hide the row.

Tapping the row replaces the choices with a three-line, scrollable 16px text box,
an “N / 200” counter, Choices and a gold Send button. Choices keeps the draft.
Enter adds a newline. Disable Send for blank input and disable the editor and both
buttons during the check. If the check fails, keep the words and show
“Could not send. Try again.” Leave the stored story and progress alone.

Send collapses whitespace and adds the words as a regular choice. Its id and
destination are the first free `own_<scene id>_<number>` starting at 1. Check the
story, store its source, then choose that option and save progress before refreshing
the session. Show the player's words above Waiting for the storyteller. Copy my turn
lists all choices in order and marks typed actions. Paste the storyteller's reply
in Test tools to fill that open end. Typed choices remain available on later visits.

## Quest checks

With TEST_TOOLS enabled, open a notice in Camp to see two dashed teal TEST
controls. Skip: done and Skip: failed send the default party with no falls
or items used. Both settle the day like a real quest. On Standard, skipping
a failure with the hero advances just the day. Copy my turn includes the day
and up to five latest quests in reverse order, with title, outcome, day,
down and dead. Jump starts from day 1 and includes trips along its route. Start over and a restarted paste start at day 1.
Entering a new chapter from a pasted pack replaces the board, keeping the pin.

Jump preserves Story mode and the used difficulty change. Start over clears
both. Both clear rests, days and history. The Mode control does not spend
the difficulty change. Copy battle result includes a nonzero `enemy_shift`.
Copy my turn includes that field and non-default `xp` when present in
the arrival battle or recent quest records.
Test battle lineups use the same defaults for resting members. Copy my turn
includes the setting, resting rows, number of days rested and, when present,
the told flag, wounded IDs and player words on the arrival battle and last
five quest entries. See [the save format](../STORY_SCHEMA.md).

In stories with places, Copy my turn includes `encounters` when the party
has answered a road encounter. List the last three, newest first, with
`title`, departure `day` and `stopped` (true for stopping, false for
walking past). An unanswered choice stays out of the list.
