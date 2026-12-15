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

## The board
- Tiles: plain, in the mockup's two grass tones, with thin dark gaps between tiles and the mockup's gold frame. No rock, forest or road tiles.
- Your units: the mockup's shield shape (point down) with a light rim and the blue gradient. Enemy units: the mockup's horned shape with a dark rim and the red gradient.
- Each token shows a weapon icon for its unit type, and a numbered unit ("Bandit 2") also shows its number. No names on the board; the name is in the info panel.
- Icons by unit type: Hero sword; Knight shield; Archer and Bandit Archer bow; Bandit axe; Bandit Leader crown; Brute club; Villager pitchfork. Any other unit: bow if its range is 2 or more, otherwise sword.
- HP bar under each token in the mockup's style, switching to the low-HP color at 25% or less.
- Selected unit: gold rim and glow on its tile.
- Finished unit: token greyed, with the mockup's check badge at its top right corner.
- Tile the selected unit can move to: a plain translucent blue fill over the whole tile, with no pattern or border (changed from the mockup by the Director on 2026-12-15).
- Inspected enemy: every tile it could move to on its turn gets a light translucent red fill, and every tile it could not move to but could attack after moving gets a stronger red fill. Both are plain fills in the same style as the blue tiles.
- Enemy that can be targeted: red corner brackets. Own-side unit that can be targeted (attack mode only): dashed amber border with a small warning badge.
- Chosen target: the unit that will actually be hit gets the white crosshair. If the shot is intercepted, the unit that was aimed at keeps its brackets.
- Shot line, only while a target is chosen: a solid line from the attacker to the unit that will be hit, white for a normal hit and amber when an ally will be hit; when intercepted, a dashed white line continues from the hit unit to the unit aimed at.
- Inspected unit: a thin light outline around its token.
- Any text drawn on the board is at least 12 CSS pixels tall on a 320-pixel-wide screen.
- Motion is limited to a gentle pulse on the selected unit and the crosshair, and is switched off when the device asks for reduced motion.

## Rules that always hold
- At 320 by 568 the whole grid and the whole button row are visible without scrolling, in every mode. It must also look right at 390 by 844.
- Every button is at least 44px tall. No text under 12px.
- Only one button in the row is emphasized at a time: Attack when the selected unit can attack, Confirm while choosing a target, End turn when every unit has finished.
- Friendly and enemy units are told apart by shape as well as color.

## Other screens
The home page and the battle list use the same background, colors, fonts, panel style and button style as the battle screen. They add no new components.
