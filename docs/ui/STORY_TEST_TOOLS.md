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
5. “Jump to a scene” lists each scene id followed by the chapter, in story order.
   Mark unfinished destinations “(open end)”. Disable the list and Jump until a story
   passes the check.
6. “Save as text” offers Copy save and Load save. Disable Copy save without a save
   and Load save without a checked story.
7. Under “Playtest story”, Copy whole story copies the raw source. Start over asks
   “Start over and erase your saved progress and all your notes?” and keeps the story.
   Clear all asks “Remove the playtest story and its save?” and removes both.

## Jump and save controls

These tools apply only to the playtest story. Jump asks “Jump to <scene id>? This
replaces your current place and notes. Copy your save first if you want it back.”
On confirmation show “Jumped to <scene id>.” or “No playable route reaches <scene id>.”
Stay in Test tools. Tap Play from where I was to read.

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
  Lost beside it. Who fell lists the default lineup by story name, including You,
  or the cast for an older story. Start with every box clear. Turns starts at 5.
  Minus and plus stop at 1 and 99.
- Only Who fell can scroll. Four rows fit at 320 × 568. Cancel closes without saving.
  Disable Continue story and show “The protagonist cannot die in this battle.”
  if the chosen falls would remove the protagonist. Otherwise Continue story uses
  the usual battle exits, history and party changes and keeps the bag.
- Beside the real result actions, show Copy battle result with a TEST tag.
  Copying leaves the result on screen and records nothing. Use the same Copied
  message and manual fallback as Copy my turn. A key character’s death under
  Downed or Death can cause game over. There are no result buttons there, so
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
