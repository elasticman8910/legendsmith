# Battle screen

The approved look is docs/ui/reference/battle-screen-mockup.html, chosen by the Director on 2026-12-15. Build from it, with the differences listed below. Where this document and the mockup disagree, this document wins.

## Colors, type and spacing
Use the values in the mockup's :root block as named CSS variables: background, panel, line, text, muted, gold (three tones), ally (three tones), enemy (three tones), move, reticle, warn, hp and hp-low. Headings use the mockup's serif stack; everything else uses its system sans stack. Panels have a 9px radius; buttons have a 9px radius and are at least 48px tall in the action row.

## Order of the screen, top to bottom
1. Header: "Battles" back link on the left, battle title centered, and the turn line under the title ("Turn 4 - Ally phase", with the phase colored).
2. The grid.
3. Unit info, or the attack preview while choosing a target.
4. The button row.
5. Latest event.
6. Goals.
7. Restart.

## Differences from the mockup
- No state switch, no "Field guide" panel.
- No terrain art. The board stays plain until terrain exists as a rule; the mockup's rock, forest and road tiles are the reference for that later.
- The end-of-turn prompt is a card over the grid that covers no more than about a third of the grid's height. It does not dim or blur the rest of the grid, and taps outside the card still work.
- Unit tokens carry a weapon icon for the unit's type, drawn for this project (do not copy icon files from elsewhere). A numbered unit also shows its number.
- All wording comes from the game, not from the mockup.

## Rules that always hold
- At 320 by 568 the whole grid and the whole button row are visible without scrolling, in every mode. It must also look right at 390 by 844.
- Every button is at least 44px tall. No text under 12px.
- Only one button in the row is emphasized at a time: Attack when the selected unit can attack, Confirm while choosing a target, End turn when every unit has finished.
- Friendly and enemy units are told apart by shape as well as color.
