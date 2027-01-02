# Battle screen

The approved look is docs/ui/reference/battle-screen-mockup.html, chosen by the Director on 2026-12-15. Build from it, with the differences listed below. Where this document and the mockup disagree, this document wins.

## Colors, type and spacing
Use the values in the mockup's :root block as named CSS variables: background, panel, line, text, muted, gold (three tones), ally (three tones), enemy (three tones), move, reticle, warn, hp and hp-low. Headings use the mockup's serif stack; everything else uses its system sans stack. Panels have a 9px radius; buttons have a 9px radius and are at least 48px tall in the action row.

## Order of the screen, top to bottom
1. Header: Menu on the left, battle title centered, Reach on the right and the turn line under the title ("Turn 4 - Ally phase", with the phase colored).
2. The grid, followed by the optional direction pad.
3. Unit info, or the attack preview while choosing a target.
4. The button row.
5. Area hit list when applicable.
6. Latest event.
7. Goals.
8. Restart.

## Board views

The Battle menu shows View above Motion. Top view keeps the flat board and horizontal pad. Diamonds uses the same frame and controls in formation and battle. Store only the view under `legendsmith:view` (`top` by default, or `diamonds`). Each battle starts unturned at Close, centred on the party. Switching views during play leaves the battle in progress.

- Without rotation, up runs to the upper right and right to the lower right. All ground marks use the same two-to-one diamonds. Tap the ground square, including when a figure overlaps it. Double taps keep their usual timing.
- Every plate lies below every token. The gold arrow points along the facing direction. The gold selection rim and white cursor corners lie on the ground. Tokens, labels, clocks and damage numbers stay upright. Draw figures back to front by standing square, with their own attacks. Fade a covering figure to 40% over a selection, inspection or cursor. The optional sprite test below changes the appearance and fade of eligible figures.
- Slide with one finger. Start on the selected movable unit to draw its route instead. Pinch between Whole and twice Close. At 320 pixels wide a Close square spans about 60 pixels. Whole fits all 100 squares. The gold icon switches between these stops.
- The two curved arrows turn the view a quarter turn. All three camera buttons are 44 pixels square. Motion Off and reduced motion skip the turn animation. The camera follows selections, the cursor and actions outside the frame after fingers lift.
- With the pad on, shorten the frame and put the diagonal arrows beside the unit panel. Up, Right, Down and Left on the keyboard follow the upper-right, lower-right, lower-left and upper-left arrows respectively, including after rotation. Select, Enter and Space act on the cursor square. Long details and the event log scroll inside their panels.

## Sprites (test)

In Diamonds, open Menu during placement or play. Between Motion and Direction pad, **Sprites (test)** says “Starting classes as figures”. It starts off. The browser remembers the switch under `legendsmith:sprites`. Top view always uses tokens.

- Fighters and Guards with swords, Scouts with daggers, Mages and Acolytes with staffs, and Monks with fists use the [sprite pack](SPRITES.md), including their stat variants. Older fixed units keep their tokens. A missing weapon means the class default. Promotions, riders, companions, beasts, creatures, forms and defeated units are excluded. Everyone keeps a token until their art loads, including if it fails.
- Allies keep the look given by their id. Enemies use their face number or the same id rule, stepping past looks already used in their class until all have been used. Load only the people on the board. An ambush loads no enemy art before the reveal.
- Tap the ground diamond. Figures draw back to front by square. A runner changes depth at each nearest square and turns along the path. Stealth uses its own walk. Slides and pushes keep their usual motion.
- Waiting figures breathe out of step at the pace of their own clips. A unit that has acted stands still until its side's turn ends. Everyone else keeps breathing, also while another unit moves or attacks. Fast halves motion times. Off and reduced motion keep figures still. Holding the board speeds up the figures with the rest of the action.
- Downed figures lie still. A Guard holds the shield while choosing its direction and throughout Raise Shield. A Monk holds Recovery from its first frame, runs normally and resumes Recovery when the walk ends. A strike ends Recovery immediately. Finished figures hold the first frame of their stance.
- Melee strikes wind up, lunge, hold at impact and recover. Scouts and Monks use the other hand on a second hit. Shield Bash has its own wind-up and strike. A ranged staff strike winds up for 260 ms (170 on a second hit), swings for 60 ms and sends a bolt from the staff head for 130 ms.
- Flame Cross raises the staff with a fire outline for 340 ms and swings for 60 ms before launching from the staff head. The enemy warning comes first. Mend holds its pose for 220 ms before the effects. Mage, Acolyte and Monk offer aid for 450 ms before helping another unit. Both poses last through the effects and 200 ms longer. Self items and other casts keep the rise and glow. Stealth uses the guard pose.
- A surviving Guard blocks a physical hit covered by the engine’s shield rule, flashing white and sliding back 0.16 squares over 100 ms, holding to 500 ms and returning by 800 ms. Magic, Shieldbreaker and Stone Wall show hurt. Other unblocked hits shake and flash white before the stance resumes. A fall settles on the ground. Flee slides and fades the whole figure.
- A Fighter holds Sweep to the left for 360 ms, then cuts through eight drawings at 42 ms each, hitting left, front and right on drawings 2, 4 and 6. A pale trail passes behind and in front of the figure and fades over the final 220 ms hold. Wait for the last reaction. Tokens keep the usual arc.
- Hidden figures are translucent violet with a light edge. A finished figure loses colour and carries a tick. Inspection and skills outline the figure. Unavailable figures dim to 60%. A covering ally fades to 62% and an enemy to 88%. A speaker stays bright above the veil.
- The plate carries health or the three down-count bars. Stances sit beside the head, Hide and Challenged above it, other marks to the sides or near the feet. The unit panel gives the class.

## Battle menu and direction pad

Use tabs A, B and C of `docs/ui/reference/battle-menu-mockup.html`. Omit the preview strip and explanatory notes.

- A. Prepare keeps its back link. Place your units, the fight and the result screen share the Menu button on the left. Reach appears on the right during play and after a result.
- B. Menu pauses play and traps focus in a modal sheet. Resume, Escape or a tap on the backdrop closes it and restores focus to Menu. Motion offers Normal, Fast and Off. A device request for reduced motion selects Off and disables the choices without overwriting the saved preference. Enemy reach and the header Reach button share one setting.
- During a fight, Resume fills the first row. Restart battle and Leave battle share the row below. Restart battle asks “Restart battle? Your progress in this fight will be lost.” Stay has focus and resumes the unchanged fight. Restart follows Try again with the original lineup, setups, items, placement and seed. It records no result and spends nothing from the story stash. After the fight, use the result buttons to retry. The menu no longer offers Restart battle.
- Leave battle returns to Battles in standalone play. In an unfinished story battle it asks for confirmation inside the sheet. Stay resumes the fight. Leave returns to Battle ahead. Once the battle has ended there is no warning. The result actions stay available as usual.
- C. Direction pad defaults off. Store `on` or `off` under `legendsmith:pad` across battles. In Top view with the pad on, place Left, Up, Down, Right and Select between the stationary board and the unit panel. Hide the row and cursor together when off.
- Draw white corner brackets using the projected square bounds. Start on the selected unit or first unfinished standing ally. Each arrow moves one square up to the board edge. Holding repeats after 350 ms. A board tap also places the cursor there.
- Keyboard arrows move the cursor. Enter and Space select its square, with normal keyboard activation for other focused controls. Select uses the same timing, pairing and previews as tapping the board. During playback a short press does nothing. The pad cannot draw a dragged route.

## Differences from the mockup
- No state switch, no "Field guide" panel.
- No terrain art. The board stays plain until terrain exists as a rule; the mockup's rock, forest and road tiles are the reference for that later.
- The end-of-turn prompt is a card over the grid that covers no more than about a third of the grid's height. It does not dim or blur the rest of the grid, and taps outside the card still work.
- Unit tokens carry the class letters or an original weapon icon as specified below. A numbered unit also shows its number.
- All wording comes from the game, not from the mockup.

## Formation before turn 1

Use tab E of docs/ui/reference/battle-mechanics-mockup.html without the preview strip. Keep the unit tokens. Show “Place your units” under the title. Mark the zone with translucent gold and a thin gold inset edge on every tile. Keep the goals visible.

- Show “Place your units” and “Tap a unit, then a gold tile. Tap another unit to swap places.” Select an ally to see its stats and gold ring. Tap a free gold tile to move the ally or another ally to swap places. Tap the same ally or outside the zone to cancel. Each action clears the selection. After placement the instructions return, and tapping an ally starts a fresh selection.
- Tap a visible enemy for stats and the usual red movement and attack areas. An ambush shows “Ambush! Place your units” and “You cannot see the enemy yet. Tap a unit, then a gold tile.” No enemy positions reach the scene, page markup or accessible grid description before starting. Enemy names may appear in goals.
- Under the placement instructions show “You move first.” or “The enemy moves first.” Use gold for the enemy opening. Omit both lines in an ambush.
- On Place your units, Menu offers View, Motion and Direction pad with the same saved preferences as in play. Switching views preserves the placement and selection. Pad Select works like a tap on the cursor square. Enemy reach is absent. Resume returns to placement. Story or Battles goes back directly without asking.
- The placement actions are plain Reset and gold Start battle. Reset restores the default. Start reveals enemies and opens turn 1 with the faster side and no selection. Story returns to Battle ahead.
- Try again reopens the last arrangement for a normal fight. In an ambush it immediately starts with that arrangement. Leaving and returning always opens a fresh formation. No formation is saved.

When the enemy opens, show “Turn 1 - Enemy phase” and “The enemy is faster and moves first.” in Latest until its first action. This message adds no log event. Keep player actions disabled and use the normal enemy pace, including on retries and after ambush reveals.

Spell release labels count upcoming starts of the caster’s phase. Downed deadlines count upcoming ends of the fallen unit’s phase. Both account for which side has already acted this turn.

## Unit panel

Use tab E of `reference/party-progression-mockup.html` in battle and formation. Keep the unit tokens and omit levels.

1. Name · HP current/max, with “Inspecting” before the name when inspecting.
2. Atk · Def · Mag · Res
3. Spd · Move · Range
4. For the selected ally in battle only, show remaining actions in gold and include “Moved” when applicable.
5. Facing up, Facing down, Facing left or Facing right.

Number duplicate names separately per side in config order. Use no number for a name that occurs once on that side. If both sides share a name, prefix only the enemy with “Enemy ” everywhere, including inspection, previews, Attack from this position, Latest, log and summary. For example, Scout attacks Enemy Mage. In standalone battles with a selectable party, prefix every enemy, including Enemy Monk, even when its class is absent from the lineup. This includes the Facing line on Prepare.

Keep silence and reduced down count visible together, with all six actions above the fold at 320×568. When showing stats and a channel together, place the spell details below the actions. Attack and skill previews show damage to the actual hit unit. Area previews show each unit's damage separately. Channel previews use current positions and stats.

## Lab promotions

Paladin (PA) and Runeknight (RK) keep their starting skills. Choose Aegis from Skills, double-tap a valid target to preview and double-tap again to confirm, or press Confirm. Both leave Wait available. A Guard starter may still choose Raise Shield.

- Aegis targets the Paladin or one adjacent ally. Preview each covered unit’s Defense and Resistance before and after the grant. Show a gold star and “Aegis · Def +N · Res +N” on the unit panel.
- Tap Elemental Shield to raise Flame immediately below level 16. With Rune Mastery choose Flame, Ice or Lightning on the card. Use the same text on buttons and sheets. Flame answers any neighbouring attacker including diagonals, Ice answers physical hits and Chills, and Lightning answers more distant hits and Dazzles. The choice raises that shield and sets the rune. Show both on the sheet. At the next own phase an unused shield becomes “Weapon imbued: Fire · next attack” or its Ice or Lightning equivalent. Colour the shield and imbue marks orange, pale blue or yellow respectively.
- On turns without a cast, Wait, a double tap and automatic completion open a two-column choice headed “Rune” above the available finish buttons. Highlight the current rune. The row and sheet show the current Fire Defense bonus, “Blocks anything that would slow or stop its movement. Does not cure.” for Ice, “Blocks anything that would stop it from acting. Does not cure.” for Lightning or “No rune effect”. Confirm with Wait or a legal Raise Shield direction. Cancel leaves the rune alone, Undo restores the previous one and End turn keeps it. A Mage starter has only Wait. After casting, omit the rune row and offer the ordinary stance card only to an eligible Guard starter.
- Hit rows and Latest show returned damage such as “27 back”, plus Chilled or Dazzled where applicable and matching shield reductions. A prevented status shows “Blocked by rune”. Keep damage back on the attacker's HP bar. Show the sword's extra elemental amounts separately or the staff element and effect. Only ordinary attacks use an imbue. Show the element’s effect on the added sword hit just as for the staff.

At level 16 the Paladin lists Devotion as a passive. Show “Devotion · 8%” using the rounded personal percentage. Latest reports the name and HP gained, and “Keeping vigil over <name>” when a vigil begins. A gold star beside the down count and “Vigil · revives next turn” on the downed ally’s panel identify the target. Undoing Wait restores the previous marks and HP. A successful vigil reports the revival and HP.

At 19 show the store and its current limit for gains as “Judgment · 69 · cap 41”. The store can stay above the cap. Disable Judgment Strike with “Nothing stored” when empty. With a positive store choose Skills → Judgment Strike, then use the ordinary single-target preview and confirmation. Show “Store 69” with the damage and HP bar. Both weapons deal magic damage. The sword reaches one square with melee contact and the staff reaches two with ranged contact. Latest names the skill and damage.

A promoted Knight or Sentinel lists its level 16 passive in Skills without a button or cooldown. At 19, use normal single-target confirmation for Shieldbreaker or Pin. Both have cooldown 2.

- Selecting a Knight marks each attacker it can retaliate against with gold chevrons. The panel lists the names under Retaliate. Show “Retaliate +25%” on affected attack and skill rows. Marks clear when the Knight finishes its turn.
- Shieldbreaker previews use unprotected damage and show “Breaks” with the protections that will be removed, or “Nothing to break”.
- Show “Hold Fast · Ready” or “Hold Fast · Used” on the Sentinel. A lethal preview shows Hold Fast and 1 HP unless another hit downs it. Latest reports when it triggers.
- Pin previews say “Pins the target”. Show a blue pin on the token and “Pinned · Cannot move” in the panel. Remove voluntary movement options until the unit finishes its turn or Dispel frees it.

Knight (KN) keeps its sword and starting skills. In Skills, show Guarded Strike and its cooldown. Use the normal single-target controls, hit row and the line “Shield raised toward the target”. Play a strike, a steel burst on the target and a steel pulse on the Knight. The turn ends facing the target with the usual raised shield badge. Only Guard starters have Raise Shield on Wait.

Sentinel (SN) adds Confront to Wait. For a Guard starter put Raise Shield and Confront above a full-width Wait. For a Monk starter put Confront beside Wait. Keep each button at least 44px tall. Use the shield direction arrows and confirmation gestures. Preview and maintain dashed held-square marks on all four neighbours, without the blue shield arc. Play a guard pose and steel pulse. Show the steel badge alongside any Recovery badge and “Confronting · Enemies stop beside this unit” in the panel. The four stops expire together.

Archmage (AR) and Speed Archmage (ARs) use the existing Firestorm aim and follow controls. Show the remaining count on the centre mark and the “Standing in the area now” list during preview. Use the cast pose and fire pulse at the start, then a fire burst on all affected tiles and a strong shake at impact.

Inspecting a countdown explains when it lands. Before the opposing phase, count all standing opponents. During it, count only those still to finish.

- If there are enough, show “Lands after 4 enemy turns.” or “Your units have 4 turns before impact.” Use the actual count.
- Otherwise show the split, for example “Lands after 4 turns: 2 enemy, then your own. At the latest when Archmage ends its next turn.” For an enemy spell show “Your 2 turns will not finish it. It lands in the enemy's turn, at the latest when Enemy Archmage acts.”
- Once the caster’s phase returns, show “Lands after 2 more of your units' turns, or when Archmage ends its turn.” Selecting that caster shows “Ending this unit's turn casts Firestorm now” in its action line. Show the friendly-fire warning when needed and the current area hit list with HP bars and damage. Wait or move to release immediately. Latest reports the normal landing. Undo restores the countdown and hit list.

Priest (PR) and Magic Priest (PRm) preview Sanctuary like Fortify, showing the Resistance bonus and recipients. Use a cast pose and arcane pulses on all recipients. Show a violet diamond on each token, updated Res and a Sanctuary line on the unit panel. Previews include active Resistance bonuses.

Assassin (AS) and Attack Assassin (ASa) list Backstab as a passive without a button or cooldown. A small gold rear marker appears beside any ×2 badge when the shot or strike arrives through a rear square. Previews include the bonus on each hit.

The Guardian Wait card explains the shared front protection and Hold’s movement stop. Guardian (GD) and HP Guardian (GDh) keep Raise Shield on the left of the Wait card. Hold the Line sits on the right and Wait spans the row below. Both shield options use the same arrows, Confirm and double tap, including direction pad Select. Hold the Line uses the guard pose and steel arc. The shield front stays blue while aiming or inspecting. Dashed gold edges mark the three allied held squares and red edges mark enemy holds until they end.

Fortify previews the bonus and names the recipients. A guard pose and simultaneous steel pulses mark the cast. Each recipient gets a battlement badge and the panel shows its updated Defense and Fortify bonus. Wait still offers both shield options after casting.

Use the promoted name throughout formation and battle, including the Enemy prefix. Slayer uses SL, Speed Slayer SLs, Juggernaut JU and Defense Juggernaut JUd. Sundered units have a cracked shield badge and a “Sundered · Defense halved” line with the effective Defense shown in the stats. The ordinary single-target hit row previews each strike. Sunder and Body Slam strike with a steel burst on the target and a light or strong shake respectively.

## Summoner and creatures

The Earth creature has a brown rock glyph on its round token. Its starting spell is Rockfall, including in form. Select a cardinal neighbour to preview the three tiles across the front and the owner’s 10% HP cost.

Choose Skills → Summon, then Fire, Ice, Lightning or Earth. Show all four in two rows when available. The limit remains two different creatures including form. Only elements this caster has free appear. At capacity show “Both creatures summoned”. If the caster can pay but is surrounded show “No free square”. Tap a marked orthogonal neighbour to preview the cost, resulting HP and creature HP. A fresh double tap only previews. Confirm or double tap the previewed square to spend the action. Undo cannot refund it.

A round blue piece shows a flame, snowflake, yellow lightning bolt or brown rock and an HP bar. Select it to see its owner, stats, element, range and leash. Select the Summoner to see each living creature’s HP. Both show the same mint three-step leash. A move that would leave a creature outside opens a warning for each affected creature with Move and Cancel. The creature can still return before the group finishes.

Skills → Flare opens the four-neighbour preview immediately. For Ice Spike, tap one orthogonal neighbour to preview that direction and the two squares diagonally beyond it. Show the owner’s HP before and after paying, the friendly-fire warning when needed, and one HP bar per target. If the owner also gets hit, its bar starts after payment. Show “Summoner needs more than N HP” when the cost would exhaust it.

At or below half maximum HP rounded up, Skills → Summon offers creature form for any unused element. Confirm the cost warning and retained HP or cancel. The round token keeps a small SU tag. The panel names the form, attack element, range and leash. Skills offers the form’s spells and Leave creature form. Confirming the latter downs the owner. Cancel keeps the form.

From level 16 the owner’s panel includes “Tether · +5% per creature”, including in creature form. Show actual healing in Latest, for example “Tether: Summoner +14”.

From level 19 show a second spell for each creature and its corresponding form. Show the 20% cost and the owner’s HP before and after payment. Chain Lightning appears beside Arc. Choose a direction to tint up to four squares in yellow and include occupied side squares beside each unit on the line. Show each target once with its HP row and flag allies. Detonate and Frost Nova open centred previews. Detonate highlights the radius of two, lists each victim’s damage and warns about allies. Show “The creature will be destroyed” or, in form, “The Summoner will be downed”. Frost Nova highlights the eight surrounding squares and shows only enemies with the resulting Frostbound or Frozen status. Use the usual Confirm and Cancel controls.

Switch between unfinished bodies by tapping them. Other unfinished allies dim until the group finishes. Wait ends just the selected body. End turn finishes all remaining bodies. Creatures may attack or use their skill on arrival. They cannot use items. Latest names the creature and HP on summoning and gives the reason when it vanishes.

## Sage and Dispel

Choose Skills → Dispel. Mark squares within three steps that have a removable effect or an ice illusion. From level 16 also mark hurt standing allies other than the Sage. This includes the Sage’s own square and hidden enemies. Green brackets mark allies and empty illusions, red brackets mark opponents. With no legal square show “No target in range”. Move first to reach a more distant square.

Tap or double tap to preview. Show a crosshair, the occupant’s name or the square’s column and row counted from 1, and the removal list, for example “Removes: Silence, Frostbound”. Include “Ice Illusion” even under an occupant. Confirm or double tap the previewed square to cast. Cancel stays available until casting. There is no Undo for the cast.

Show “Purify · dispels heal, heals dispel” on the Sage’s panel from level 16. For Dispel show the HP gain beside the removal list or “Nothing to remove”. For Mend and healing items show “Clears” with the effects removed. Latest includes healing and removals together.

At level 19 aim Cleansing Fire at a square or a unit. Use the Firestorm countdown, marked area and follow choice. The clipped 3 by 3 preview lists damage and removals per enemy. Allies show “Cleansed”, effects cleared and actual healing, without a friendly-fire warning.

An arcane burst marks the square. Latest reports the same effects, for example “Sage dispelled Stealth from Enemy Assassin”. Update target marks and action availability immediately. Dispel has no damage row.

## Trickster, chill and Melt

At level 16 the sheet says “Chill Step · chills enemies you move through”. While drawing a pass-through move, show the actual gain on each crossed enemy in ice blue, capped at three total stacks. On release show the usual chill pips and a Latest line such as “Chill Step: Enemy Guard +2”. Undo reverses the move and its gains.

At level 19 choose Skills → Frost Shards. With a staff choose a centre within four squares. Otherwise aim next to the Trickster. Use the normal countdown preview, hit list, ally warning and follow-or-area choice. Hatch the centre and two far diagonals in ice blue and show the count on the caster and centre. The pattern follows a chosen unit without turning.

Choose Skills → Ice Illusion → Confirm. The Trickster stays visible. Show the remaining Move and allow a move and an ordinary attack in either order. Disable Skills and Items. The second move uses normal taps, drag and Undo. Undo cannot cross the cast.

- Tint the whole illusion square pale ice blue with a dashed inset border. On empty ground show a translucent head and shoulders with a dashed outline and a snowflake on the chest. When occupied, keep the floor and replace the silhouette with a snowflake in the top left. Tap it to read “Ice Illusion · Chills enemies that step here · Ends at <Trickster>'s next turn”. A legal move takes precedence on a reachable tile. Occupants remain selectable. The mark blocks neither movement nor shots.
- A snowflake and “Iced weapon · Next attack” identify an iced weapon. Show physical and magic damage separately on each dagger hit. Both magic amounts are halved and rounded before Stealth. Scale and round the second by Speed before halving. Omit it when it rounds to zero and keep the physical amount. For example, show 9 physical + 9 magic followed by 6 physical + 6 magic, with 30 damage overall. Latest reports both strikes. Show “+1 Chill” for each staff hit that will land and the resulting status for a survivor. A stopped hit adds nothing.
- Show one to three ice pips and the matching line “Chilled · Move halved”, “Frostbound · Cannot move” or “Frozen · Cannot move or act”. Movement and Reach reflect the reduced allowance, including entry onto ice partway through a path. Disable a Frozen unit’s actions. End turn still passes its turn and advances pending spells.
- Show “Melt +50%”, “Melt +100%” or “Melt +150%” on the affected hit row, including damage back from Elemental Shield. Use the same HP result as the confirmed action.

## Lightning and sight

Choose Lightning Bolt on a level 19 Battlemage or Arc on a Lightning creature or form. Select an orthogonal neighbour to preview the yellow line of up to three squares. Show the usual HP rows, friendly-fire warning and Arc payment. The rows and Latest name Dazzles, Blinds and Conduct gains such as “Conduct: Enemy Guard +1”. Use “Immune” instead of damage for a matching creature or form. For partial immunity show the surviving damage and label the immune component.

Show a yellow four-point spark and a white slashed eye on separate dark discs at the top corners. Leave space for countdown and chill marks. The sheet says “Dazzled · adjacent squares only”, adding “· 2 turns” after Ice, and “Blinded · cannot aim at units” while blind. Limit highlights to legal adjacent or self targets. Disable prohibited actions with “Blinded”. A blinded caster aiming a countdown at an occupied square uses the ground without a follow prompt.

## Battlemage and Spellstrike

At level 16 show “Arcane Edge · not primed” until a mark is ready. Then show “Arcane Edge · next weapon hit +25%” or “Arcane Edge · next spell +25%”, one line per held mark. Boosted hit rows show “Arcane Edge +25%” and the resulting damage. Label Fire and Sword separately in a charge preview.

A Battlemage (BM) keeps its chosen weapon for the fight. A Fighter starter on a staff sees Sweep disabled with “Needs the sword”. A Mage starter can always cast Flame Cross. Spellstrike has cooldown 1. Mark only direct targets, up to four straight or exact diagonal steps away. A first double tap previews. Confirm or a second double tap on the aim square casts.

- Staff can aim at empty ground. Highlight the path in orange and keep the caster in place.
- Sword marks eligible enemies with brackets. Show the chosen landing in gold and the other free orthogonal neighbours with dashed teal edges. On a held landing square, draw the landing outline inside the red dashed edge so both marks remain visible. A single tap on a landing changes the preview. Double tap a marked landing to choose it and cast there. Double tapping the target or pressing Confirm casts with the current choice. A held empty square can cut the path short. Show “Stopped by” with the holder’s name and mark the actual stop in gold.
- List one HP bar per affected unit. Show Fire and sword amounts separately with the combined HP change. Warn about allies and use caution Confirm. A stopped charge or a target downed by Fire has no sword amount. Show the elemental response to each part and judge Raise Shield from the chosen landing.
- Play the Fire burst before sliding to the landing and striking. Latest names the targets and both amounts where applicable.

## Equipped weapons

Show Move after equipment and chill. List blocked skills in grey with their reason, even when every learned skill needs different gear. A Scout Trickster can hide with either weapon and keeps the attack bonus with a staff.

Flame Cross shows “range 4” in the skill row and preview on a staff, and “adjacent squares” with a sword or daggers. For the short form, mark the four orthogonal neighbours on the board. A faded centre requires a move first and must be adjacent to the resulting casting position. Highlight the centre and its neighbours except the caster’s tile. Keep the usual ally warning, HP rows and ranged Elemental Shield result.

In The Proving Ground show the equipped weapon beside Range in formation and battle, for example “Range 2 · Lance”. The token keeps its class letters and shows the weapon below them, including a curved axe or a pointed lance for a Slayer. Equipment cannot change here.

Attack highlights up to two lance squares in each cardinal direction. Preview both squares in the chosen line. One hit unit gets the normal single-target preview. For two units reuse the area hit rows with enemies first, amber “(yours)” labels and friendly-fire caution. Use the same rows in “Attack from this position?”. Approach prefers a line clear of allies. Taps and confirmation work as for other attacks. Inspection and Reach show the straight lines from each possible position.

## The board
- Tiles: plain, in the mockup's two grass tones, with thin dark gaps between tiles and the mockup's gold frame. No rock, forest or road tiles.
- Your units: the mockup's shield shape (point down) with a light rim and the blue gradient. Enemy units: the mockup's horned shape with a dark rim and the red gradient.
- The six base classes keep their letters above a small equipped weapon icon. Fighter (`unit_fighter`) shows FI, Guard (`unit_guard`) GU, Scout (`unit_scout`) SC, Mage (`unit_class_mage`) MA, Acolyte (`unit_acolyte`) AC and Monk (`unit_monk`) MO. Append any number directly, for example SC2. Both sides use the same letters and keep their side shapes, colors, HP bars and state markers.
- Variants add a lower-case suffix. Speed Fighter shows FIs, HP Guard GUh, Attack Scout SCa, Speed Mage MAs, Magic Acolyte ACm and Defense Monk MOd. Any number follows the suffix, as in FIs2. Fit the whole label inside the token at 320px. The unit panel, Latest and Prepare badges use the same class labels as the board.
- All other units keep their original weapon icons and any number. The original Mage (`unit_mage`) keeps its staff. Full display names appear in the info panel.
- Icons by unit type: Hero sword; Knight shield; Archer and Bandit Archer bow; Bandit axe; Bandit Scout dagger; Bandit Leader crown; Brute club; Villager pitchfork; Mage and Bandit Mage staff. Any other unit: bow if its range is 2 or more, otherwise sword.
- HP bar under each token in the mockup's style, switching to the low-HP color at 25% or less.
- Selected unit: gold rim and glow on its tile.
- During the ally phase, while the selected unit locks selection after moving or acting, show every other standing unfinished ally at 45% opacity, including labels, HP, facing and badges. Keep tiles, taps, finished units, enemies and downed units unchanged. Restore normal opacity as soon as the lock ends. Never dim in formation.
- Finished unit: token greyed, with the mockup's check badge at its top right corner.
- Tile the selected unit can move to: a plain translucent blue fill over the whole tile, with no pattern or border (changed from the mockup by the Director on 2026-12-15).
- Inspected enemy: every tile it could move to on its turn gets a light translucent red fill, and every tile it could not move to but could attack after moving gets a stronger red fill. Both are plain fills in the same style as the blue tiles.
- Enemy that can be targeted: red corner brackets. Own-side unit that can be targeted (attack mode only): dashed amber border with a small warning badge.
- Chosen target: the unit that will actually be hit gets the white crosshair. If the shot is intercepted, the unit that was aimed at keeps its brackets.
- Shot line, only while a target is chosen: a solid line from the attacker to the unit that will be hit, white for a normal hit and amber when an ally will be hit; when intercepted, a dashed white line continues from the hit unit to the unit aimed at.
- Inspected unit: a thin light outline around its token.
- Any text drawn on the board is at least 12 CSS pixels tall on a 320-pixel-wide screen.
- The selected unit and crosshair pulse gently. Honor reduced motion for pulses, hit numbers and area flashes.

## Facing and route choice

Use tab A of `docs/ui/reference/battle-facing-mockup.html` for facing. The behaviour below replaces tab B, which remains the reference only for the look of the route dots. A gold notch on each token shows its facing in formation and battle. Keep the notch clear of letters, weapons, numbers, HP and badges. In ambush formation allies face up until the reveal.

A tap, double tap, approach or enemy move faces the largest group of standing opponents. There are no route dots or arrival controls after moving.

- When a selected ally can move, drag from its tile by touch or mouse. Only a drag from that tile prevents scrolling. A press and release that stays there is a tap. Disable dragging during formation, enemy phases, targeting, lists, cards and prompts.
- Draw dots as the route extends one legal orthogonal step at a time, up to Move. Ignore blocked or out-of-range steps. Revisiting any route tile trims the route to that point. Returning to the start clears it.
- Exception for Chill Step after Ice Illusion or on emerging from Stealth. Each step extends the drawn route, including backtracking. You can stop on the vacated starting square. Use Undo after moving to correct the route.
- Outline the last tile in gold if the unit can stop there or grey if it can only pass through. Show a notch pointing along the last step.
- Release on the gold endpoint to move. Any other release cancels and keeps the selection. Clear the preview in either case. A drag never counts toward a double tap. Apply the same automatic Wait, end-of-turn prompt and Undo as for a tap.

## Sweep and Raise Shield

Use tabs C to F of `docs/ui/reference/battle-facing-mockup.html`.

- C. Sweep uses area targeting and is ready again next turn. Mark the adjacent orthogonal squares and preview the three front squares with the title “Fighter uses Sweep, facing up” for an upward strike. Latest and the log use “uses”. Use the same preview and double-tap controls as other areas, without distant markers.
- D. After an item or non-attacking skill, show the available stance in the action hint and keep the Wait card accessible, even after moving. An attack closes the stance choices. Keep a Guard that can raise its shield selected after moving. Show a small upward chevron at the top right of Wait when it offers an end-of-turn choice. Keep the label “Wait”. Double-tapping an ally opens the same card when the chevron would show. Otherwise the ally waits immediately. Double-tapping a destination moves the unit first, then applies the same choice. Put gold Raise Shield on the left, on the same side as Confirm, and Wait on the right. Keep Raise Shield out of the Skills list.
- E. Start with the current facing. The first tap on an adjacent arrow immediately previews that direction with the three front tiles tinted blue. Clip arrows and tiles to the board. Double-tap an arrow to choose and confirm it, or double-tap the unit to confirm the current direction. Both taps must land on the same tile less than 350 ms apart. The confirming tap cannot start another double tap. Confirm ends the turn. Cancel from either step keeps the unit selected. Undo works as for Wait.
- F. Show a steel badge while the shield is raised. On inspection or selection tint the protected front blue and show “Shield raised: halves physical attacks from its front”. Use actual damage throughout. For a reduced hit, append “· halved by its shield” and show “From its side or rear the same hit would deal N.” Include this comparison in the approach box.

## Hit feedback and class skills

Use tabs A, B, C, D, E and F of `docs/ui/reference/battle-classes-mockup.html` as the visual reference.

- A. While aiming an ordinary attack, mark each unit that would take two hits with a gold ×2. Use the single-target hit row in both attack previews. Show a double hit as “24 damage (12 + 12)” and “−24 (12 + 12)” in attack and skill forecasts. Keep the elemental breakdown and the separate hit amounts in Latest.
- Only a story encounter can request flight. Append “, will flee” for each unit that leaves in the resolved preview. A countdown forecasts the release at current positions. Latest keeps the action and names everyone who fled. The unit fades and slides toward its own edge for 300 ms, scaled by Motion. “Fled” stays at the departure square for one second in either view. Motion Off shows just the label. Keep the end-of-turn prompt clear until the label has shown.
- B. For either side, each hit shows a rising, fading damage number. Start the second number about 250 ms later. Show HP restored in green with a plus sign. Keep numbers on the board and clear of class letters. With reduced motion, hold the numbers still for about a second. Never delay input, the enemy phase or the result.
- C. Tint every valid Mend tile green. Show “Acolyte casts Mend on Fighter”, “Heals 16” and HP before and after. Latest names both units and gives the actual amount restored.
- D. Recovery uses a green plus badge and a solid ring in the same green on both sides. Keep the ring visible through selection and Wait, clear of the token text, HP bar, facing notch and badges. Remove it when Recovery ends. Choosing the skill previews it on the user. Confirm enters the stance. The list then shows “In Recovery”. The panel gives the uncapped next heal, for example “In Recovery: heals 24 at the start of its next turn”. Show the actual gain as a green number and in Latest, for example “Monk recovers 24 HP”.
- E. Stealth also previews on the user. Latest reads “Scout slips into stealth”. Fade either side’s hidden token and add a dashed outline and violet crossed-eye badge. Skip all target markers on hidden units. Inspection shows “In stealth until its next turn” and “It cannot be targeted. Area attacks still hit it.” On reveal restore the token and keep the violet badge until the ordinary attack or phase end. Preview both boosted hits when applicable.
- F. For the Guard’s Shield Bash, draw a gold arrow on the landing tile. Outline an occupied landing tile with grey dashes. At the board edge outline the target tile instead. A fall has no landing mark. Preview and Latest name the user and target and give the result, such as “5 damage, pushed back 1 square” or “5 damage, cannot be pushed”.

## Skills, items and Downed

Use tabs A through F of docs/ui/reference/battle-actions-mockup.html. Keep the unit tokens. Hide the preview tabs.

- End turn in the action row asks “Are you sure?” when any ally has a legal move or action left. Count each controllable body once, including a choice of stance. Keep playing has focus and leaves the selection alone. The all-finished prompt ends the turn directly.
- The row reads Attack, Skills, Items, Wait, Undo, End turn. Each button is at least 44px wide. Keep all labels visible at 320px.
- Skills opens the sheet from tab B upward from the bottom of the action row. Cover the row and unit panel, then only the lower grid needed (roughly one third with two skills at 320×568). Stop at the top of the grid and scroll inside for long lists. Show name, description and “Ready” for usable skills. A cooldown entry of zero shows “Ready next turn”. Otherwise show “Ready in N turns”, where N is the stored count plus one. Grey out unavailable rows and explain the cooldown, missing target or spent action. When the only heal target is at full health, show “Already at full HP”. Cancel closes the sheet.
- Show remaining stash counts on Prepare. In battle, list the two slots in the ally panel, including while down. After revival, clear any prior Recovery, Stealth or shield markers.
- Items opens “Items” for a carrier, listing only the selected unit’s remaining copies. For shared supplies it opens Party bag as in tab C, anchored like Skills. Disable it without a selected ally or stock. Show each remaining item’s icon, name, description and count (x2). Grey out unavailable items with “Already acted”, “No one is down”, “Already at full HP” or “No target in range”. Cancel closes the list.
- Green brackets mark valid recipients, including the user for healing. Keep the HP row. For carried items show “Used up after this” in place of the shared bag’s remaining count. Use the same cast and “You” wording as skills in previews and Latest. The summary lists totals used and left for battles with supplies.
- Mark skill targets with red enemy brackets and green ally brackets. Show the exact effect, any interception, friendly damage warning and cooldown before Confirm. The cooldown line reads “Ready again next turn.” for zero, “Unavailable for 1 turn after this.” for one or “Unavailable for N turns after this.” for higher cooldowns. Cancel spends nothing.
- Turn a downed token sideways and dim its own color. In Easy, an ally shows “Down” and “Can be revived” without pips, number or deadline. Previews say “goes down”. For counted units light one pip per remaining count and show the remaining number in a red badge at least 12 CSS pixels high. Latest gives the count left on a fall and names revives and deaths.
- Tapping a counted fallen unit shows “Name · Down · N turns left”. For allies use “Dies when your turn 6 ends unless revived or you win first.” For enemies use “Dies when the enemy’s turn 6 ends.” Use the current turn plus the remaining count minus one.
- A standing unit below three shows “Down count N of 3” and at one adds “next fall is death”. A lethal hit at one previews immediate death. The revive preview gives the count kept and says “Can act this turn”. Death goals read “Hero dies” with the relevant name.
- A played victory in a story battle, quest or [road fight](ROAD_SCREEN.md) with a dead party member offers plain Try again beside gold Continue. Retry without recording the victory or its losses. A downed member or a guest death alone does not qualify. Sent parties have no retry.
- A Standard story defeat with the hero fielded shows Game over, gold Try again and plain Back to before the battle. Keep the hero death message for a key death. Otherwise show “The fight is lost.” Practice always shows normal result buttons. Easy story defeats also allow Continue story and a return to Battle ahead without recording a result. Show Standing, Down, Dead or Fled in the result list. The Villager lose goal reads “the Villager goes down”.
- Use only existing motion and honor reduced motion.

## Area skills and target taps

Use tab A of docs/ui/reference/battle-mechanics-mockup.html with the existing unit tokens and no preview tabs. Show the shape in the Skills description (cross or, for example, 2 tiles around).

- Mark all possible centres. Tap a tile to preview an orange area with a white crosshair on its centre. Bracket enemies in red and affected allies in amber.
- Show the caster, skill, count and damage per unit. Mark falls and deaths. Use amber and “(yours)” for friendly hits. Empty areas say “Hits no one” and allow Confirm.
- Tap or double-tap a new valid tile or unit to preview or re-aim a skill or item. A single tap on the preview does nothing. Confirm or a fresh double tap on that preview uses the action, including empty areas and friendly hits. Keep the caution Confirm style for friendly damage. Pair taps on the same tile less than 350 ms apart and consume the pair, so three quick taps from a new target only preview. These taps never start a wait or movement gesture. Self-use reads “on itself” or “on yourself” for You.
- Keep the usual marks for current targets. Before moving, also show targets available from a legal stopping tile with the same marks at 45% opacity and a dashed outline. Enable the skill or item in its list even when only these targets are available. Include area centres and channels, excluding front shapes such as Sweep and Spellstrike paths.
- A tap or double tap on a pale mark moves and previews. Prefer the greatest casting distance, then the fewest steps, lowest row and lowest column. Cancel restores the previous position and facing and returns to aiming the same skill or item.
- Briefly flash an enemy’s area before applying the visible result. Skip this for reduced motion. Latest names the cast and hit count.

## Single-target previews

- In Attack, shortcut attacks, “Attack from this position?”, skills and items, show one read-only hit row between the sentence and the buttons. Keep the board fixed and Attack or Confirm on the left. Area lists stay below the buttons.
- Use the engine preview for the actual recipient, including an interceptor. Show the badge, battle name, HP before → after and both amounts separately for a double hit (−15 −15). Use green for retained HP, hatched red for loss and brighter green for a gain (+N), including revives. At zero append “goes down” for an Easy ally and Downed for counted falls.
- A tap or double tap on a fresh target only previews it. A single tap on the same target does nothing. Confirm with the button or a fresh double tap on the aimed tile, even for an intercepted shot. Consume each pair of taps less than 350 ms apart, so three quick taps never confirm a new target. A different valid target starts a fresh preview.
- After a double tap moves the unit into position, another double tap on the same target attacks. Taps continuing the gesture on that target can finish the approach animation and count toward confirmation. Go back and Cancel work as before.

## Channeling, silence and approach

Use tabs B, C, D, F and G of docs/ui/reference/battle-mechanics-mockup.html. Keep the unit tokens and omit the tab strip.

- Skills shows “· channeled” and the normal cooldown. Mark centres in range. Preview the area first. If a standing unit can be followed there, Confirm or a new double tap opens “Aim Firestorm at…” with equal plain Follow and This area buttons, explanatory lines and Cancel. Keep the board visible. Show who is in the area now. Follow or This area starts the chosen channel. Cancel returns to aiming and rolls back any automatic approach. Use caution Confirm for friendly hits.
- Hatch friendly areas in amber and hostile areas in red. Put turns remaining on the centre, a dashed ring around a followed unit and a matching numbered badge on the caster. On both sides, update the badge with the remaining unit turns or whole turns and remove it when the channel ends. Update the area as its target moves. Inspect the caster, target or marked ground to see the spell, target, release phase or remaining unit turns and risk or counter.
- Preview Silencing Shot with the actual damage, interception, silence and any channel broken. A crossed speech bubble replaces the countdown badge while silenced. Show the affected turn in the panel and disable Skills. Latest reports starts, releases and hit counts, loss, interruption, silence, expiry and fizzles.
- Only a double-tap approach opens “Attack from this position?” Mark the starting square with dashes. Show the damage, gold Attack and plain Go back. Go back restores the starting tile, move and selection.

## Area hit list and enemy Reach

Use tabs A, B and C of `docs/ui/reference/battle-reach-mockup.html`. The lettered tabs are only for previewing the design.

- **A. Area hits.** While Confirm and Cancel are visible, put one read-only row per hit directly below them. Keep the existing preview and warnings above. The board and buttons stay in place, and long lists scroll with the page. Omit the list when nobody would be hit. For channels use “Standing in the area now” above the current occupants.
- List enemies first and allies second, each by row then column. Show the unit badge, battle name including any Enemy prefix, current HP → remaining HP and −damage from the engine preview. Mark allies in amber with “(yours)”. At zero HP show “goes down” for an Easy ally and Downed for counted falls. The bar shows HP kept in green and HP lost in hatched red against maximum HP.
- **B and C. Reach on and off.** Use a 44px or larger eye button labelled Reach with `aria-pressed` and a red border and tint when enabled. Remember “on” or “off” under `legendsmith:reach` across battles. Default to on if unavailable or invalid.
- During play, show possible enemy coverage with translucent red tiles and light edges above blue movement, below individual inspection marks and tokens. Include each standing enemy, even in Stealth, from its current square and every legal stopping square. Include basic range and damaging skills ready at the next enemy phase, including their area. This shows potential range independently of the enemy’s chosen action.
- Refresh with battle state changes including moves, actions, Undo and phase changes. Hide the tint during the enemy phase and attack, skill or item targeting and previews. Keep the toggle setting and the usual inspection controls.

## Rules that always hold
- At 320 by 568 the whole grid and the whole button row are visible without scrolling, in every mode. It must also look right at 390 by 844.
- Every button is at least 44px tall. No text under 12px.
- Only one button in the row is emphasized at a time: Attack when the selected unit can attack, Confirm while choosing a target, End turn in the prompt when every unit has finished.
- Friendly and enemy units are told apart by shape as well as color.

## Other screens
The home page and the battle list use the same background, colors, fonts, panel style and button style as the battle screen. They add no new components.

## Battle motion

Use the Flat Move, Attack, Double hit and Downed clips in `docs/ui/reference/motion-view-demo.html`. The rules produce the final state immediately. The board plays the transition on display copies and then draws that exact state. No path, motion or timing data goes into the battle log.

- In `src/engine/scene/projection.ts`, `squareToScreen` gives a tile’s origin on the logical canvas. Use `tileCentre` for grid marks and `squareBounds` for the drag surface. `screenToSquare` inverts the scaled board rectangle for pointer input. Use `anchor(unit, part)` for feet, centre and head positions. Projectiles travel centre to centre. Numbers start at the head and move to a free gap if crowded or near an edge.
- `playback.ts` defines the unit orders. Each returns a promise. `stand` sets facing, `walk` follows a path including its origin, `strike` calls impact at contact and waits for both impact and return, `hurt` updates HP and flashes the token, `fall` tips it over, and `settle` snaps to the final state. The sprite view extends the token view with the same playback clock and cancellation. A view may also play Sweep one square at a time.
- Moves have no event. Compare positions and move flags, using the released drag path or the previous board’s shortest route. Walk at about 90 ms per step, capped at 450 ms. A push slides after impact in 120 ms. Undo, Cancel, formation and position restoration are instant.
- Process appended events in order. Adjacent strikes lunge, ranged strikes recoil and fire a pale arrow or a glowing magic bolt at the actual hit unit. Apply HP changes and show numbers at each impact, about 250 ms apart for two hits. Fall over 300 ms. Enemy casts flash their tiles before all targets react together. Number fades run independently.
- The enemy controller waits for `done`, then leaves a 150 ms pause before the next decision. Action buttons outside the board still settle playback before acting.
- During playback or the enemy turn, hold the board, Enter or Space for 300 ms to double the current Normal or Fast speed until release. The gold 2x mark sits on the board’s upper rim, clear of health bars. A hold carries through enemy actions and pauses, including camera follow, figures, effects and numbers. Sliding still pans Diamonds. Short presses during playback do nothing, including a second destination tap. Scrolling never ends a clip.
- On short, narrow screens in Top view, keep the board and action row in the viewport. Longer details and Latest with Goals scroll internally.
- Read `legendsmith:motion` through the storage module. Default to `normal`. Use half durations for `fast`. With `off` or reduced motion, apply the final board directly, keep the stationary numbers and the previous 500 ms enemy pace, and omit flashes and pulses.

## Skill motion

Use the Flat Flame Cross, Mend, Sweep and Shield Bash clips in `docs/ui/reference/motion-view-demo.html`. The scene reads `presentation` from the skills registry. See `docs/BATTLE_SCHEMA.md` for a complete example.

The `pose` is `strike`, `cast` or `guard`. Strike lunges toward the aim or recoils for a projectile. Cast rises with a glow in the first effect’s colour. Guard presses down and settles. Each unit order returns a completion promise. The optional `release` list replaces the pose and initial effects when a channel goes off. Detect new channels, Recovery, Stealth and raised shields by comparing units across states, so a descriptive log entry never plays the effect twice.

The `effects` and `release` lists each contain one to six ordered pieces. Use `color` names from `src/engine/scene/effects.ts` — `fire`, `heal`, `steel`, `shadow`, `arcane` or `gold`.

| type | Fields | Timing and aim |
|---|---|---|
| projectile | color, style (arrow, bolt or orb) | From the caster’s centre to the hit unit’s centre or the centre of the aimed square. |
| burst | color | Flash every affected square and expand a ring at each centre. All units react together at the start of the burst. |
| pulse | color, on (user or target) | Expand a ring at the feet. Recovery ticks use a smaller ring. Items cast and pulse the target in heal green, or gold for a revive. |
| arc | color | Sweep across the affected squares or the raised shield’s front. Apply the visible hit at the midpoint. |
| shove | none | After hurt, slide to the resolved position only if the event records a push. |
| shake | style (light or strong) | Briefly offset the board at impact, then restore it. |

Each piece returns a promise on the unit clock. A burst or shake can run alongside reactions. The next action waits for all pieces and reactions. Numbers and HP changes for damage start at impact. Enemy area warnings still precede casting. Skipping clears both drawing layers and resets the camera. Fast halves the durations. Off and reduced motion bypass the kit.

## Templar and Berserker

Smite highlights eight neighbouring direction choices, reduced to four when Dazzled. Tap a direction to see the actual line, clipped at rubble, the board edge or the staff’s first target. Each hit row includes HP, damage and Silence or protection. Allies use the existing warning. The Templar’s gold W shield and “Ward · ready” show the available ward. A protected preview names Spell Ward. Condemn shows the multiplier and capped effect count, for example “×2.0 · 2 effects”.

The Berserker’s unit card shows its current Bloodrage percentage. Reckless Strike previews the cost, HP before and after, and “This will down you” when lethal. If a kill restores Move, the card offers another move and only Reckless Strike or Wait. The second preview uses the higher cost. Bloodthirst shows the user’s HP change alongside the target row. Confirm and the usual second double tap commit each action.

## Stone Wall and rubble

Choose Skills → Stone Wall. With the staff aim at a tile within four steps, adjacent only when Dazzled. With the sword choose a neighbouring unit. The row forms beyond that unit and the hit list separates the sword and Earth amounts. Blinded disables the sword form. Confirm or double tap a previewed target as usual.

For Bastion, choose Skills → Bastion on the Earth creature or a Summoner in Earth form. Tap a marked orthogonal neighbour to face that way. Tint the five squares three steps ahead and the two ends of each nearer row in stone colours. Keep the six interior squares clear. Clip the wall at the board edge. Show the rubble count, the 20% HP cost and the Summoner’s HP before and after payment. Confirm to raise the wall or Cancel to go back.

Stone Wall and Rockfall tint the row in stone colours. All three spells share the same tile labels. Mark each available square “Rubble” and each standing target with damage or immunity. Highlight friendly damage in amber. Downed squares stay clear of labels.

Draw a grey rock with a dark edge and a stack badge. Tap it to show “Rubble ×2 · blocks movement and straight shots · each weapon hit removes one” with the actual count. Attack or a physical skill marks reachable piles and previews the stack change. Movement, drag routes and Reach reflect the obstruction. Lightning lines end before the rock. A blocked Spellstrike charge highlights the actual stopping square in gold.

## Warden and Chronomancer

Choose another ally for Lifelink, Haste or Time Slip. Confirm with the usual second double tap or Confirm button. The cast commits the action. Sacrifice opens its own preview immediately.

- A teal chain marks both ends of Lifelink. Tap either token for “Linked” and the other unit’s name. A split hit shows both shares, for example “18 + 18 to Warden”. Wellspring reports the actual heal in Latest.
- Sacrifice shows the HP payment, remaining HP, adjacent allies’ HP rows and each unit’s cleared effects. At or below the cost the button reads “Not enough HP”.
- Haste previews Speed before and after adding a quarter of the Chronomancer’s exact Speed. Gold chevrons mark the recipient. Show the original displayed Speed plus the increase in displayed Speed, so the numbers add up even when exact Speed contains fractions. Quickening shows “+1 Move” beside the unit’s current movement information.
- Time Slip lists the affected cooldowns before and after. A pending countdown adds “Lands now”, the spell’s hit rows and any friendly-fire warning. Show “Nothing to speed up” when no target has a running cooldown or countdown.

## Ranger

- A bow targets one unit at range 1–4. A Fighter’s Volley hits the cross at 50% with friendly fire. Stealth works with bows. A Beastmaster with a bow cannot inflict Bleed through Rend.
- Charged Shot locks a unit or square within five. Check the path to the first unit, the countdown and lock marker. A lost shot still spends its cooldown. Dazzled restricts aim to adjacent squares and Blinded prevents unit locks.
- The Ranger’s sheet and previews show Steady Aim. Standing and attacking builds +25%, +50%, then +75%. Moving breaks the chain. Charging locks the bonus, and waiting for release holds the chain.
- Piercing Shot shows damage after each cut, including the Speed follow-up. Inspect the target for Pierced 25% or 50%. It shares the Defense reduction mark with Sunder.
- A numbered red drop shows Bleed. Tap the unit for the total percentage of max HP lost each turn. Healing or a harmful-effect cleanse removes the drop. Latest reports the start-of-turn loss and any Hold Fast save.

## Riding, Charge and Ride Through

A small amber horseshoe at the lower right marks a mounted rider. Select the Outrider to see Mounted · +1 Move or On foot. Move and reach include the active equipment, mount and movement restrictions. A free horse appears as a round amber horseshoe token with its own HP bar and status marks. Tap it to see its level, HP, stats and owner. An Outrider's horse can only be inspected. Its Attack and Move are unused.

- **Dismount** is available before acting. Before moving, tap it to get off in place. After moving, tap it and choose a gold square along the route. Only legal drop-off squares light up. Cancel keeps the horse with the rider.
- **Mount** appears for a rider on foot sharing a standing allied horse’s square. Tap the horse’s square to move there, then Mount. From level 16, Horsemanship makes this free. The sheet reads “Mounted · +1 Move · free to mount” or “On foot · free to mount”. The movement overlay shows what remains, including the mounted bonus.
- **Skills → Charge** marks valid directions. Tap the adjacent marker or the first enemy in that direction. The amber line shows the ride, gold shows the stop, and teal shows a successful sword push. The card reports a blocked push. Hit rows include the second lance target, with a warning for an ally. Confirm or repeat the target gesture to commit. Charge spends movement and the action together.
- **Skills → Ride Through** at level 19 highlights free stopping squares beyond enemies in straight lines. On foot the description adds “2 squares on foot”. Tap a stop to see the amber path, gold stop and one damage row for each enemy crossed. If a shield answer would down the rider, gold marks the fall square and later enemies drop out of the preview. Confirm or repeat the target gesture to spend both movement and action. There is no Undo.

## Beastmaster

Tap the round teal token with pointed ears for Wolf, tusks for Boar, round ears for Bear, spread wings for Hawk or eight legs for Spider. Its card shows name, level, HP, owner, stats and all unlocked skills. The Beastmaster's card and Skills list name the source of each borrowed skill, for example “Rend · from Wolf”. All borrowed rows dim and say “Wolf is down” while unavailable. Reviving the beast restores them.

Switch between the beast and owner until both have finished. Each can move, attack or use its own ability and Wait. The pair shares the turn lock without a leash. Hide appears independently on the Bear and its owner while each guard is ready. The label sits above the face, clear of the facing arrow and HP bar.

Beast choice prefixes future skills with their unlock level. Battle ahead, Prepare and inspection show the current kit. Skills scrolls inside its sheet, including the Beastmaster's borrowed actions. A spent Brood stays unavailable after revival.

Forecasts name Pack Tactics and Stoop bonuses, show Harry's Silence or its prevention, list Rampage's second victim and show the Weakened penalty. A purple down arrow marks Weakened and Latest names the affected unit. Brood highlights the actual free squares and lists their column and row from one. Spiderlings use Spider tokens and the summon bond in both views. Howl lists the recipients and resulting Speed. Roar lists challenged enemies and wards.

In both views wild beasts use the same shapes on red tokens. Battle ahead and Prepare list each visible beast by role or kind with its level and skills. Duplicate names are numbered. The inspection and result panels identify leaders and show the kit without an owner. Ambushes withhold this information until the reveal.

Gore previews the stopping square in gold, the push in teal or a blocked push message, and the target’s HP after the hit including Fury. Lurk uses the Stealth marker. Web previews Pinned or its blocker, with no HP loss.

For Pounce, choose a marked landing square two steps away. Gold marks the landing. The crosshair and HP preview show the selected enemy. Tap another marked adjacent enemy to change the target, then Confirm. The leap cannot be undone. Maul uses the ordinary adjacent attack preview with “Pins the target” when it applies.

The Hawk's move overlay shows free landing squares across units, held squares, rubble and illusions. Keen Eyes reveals hidden enemies within three squares of the Hawk or its owner. Latest names the reveal. Choose Dive and double tap an enemy within three squares to preview one physical hit over intervening obstacles. Confirm to strike in place.

The Beastmaster's sheet shows “Fleet · from Horse” and “Kick · from Horse” together with Mounted or On foot. Use the usual Mount and Dismount controls. Mount costs an action. Fleet on foot and the riding bonus each give +1 Move and never stack.

Once the Horse is on a separate square, select its amber token to move, attack, use Skills or Wait within the Beastmaster's group. Riding earlier that turn leaves the Horse's own actions available. On either unit, choose Skills, Kick and double tap an adjacent enemy. Check damage and the push or blocked push before confirming. Kick leaves the rider mounted.

Tamer's damage bonus is included in hit previews from level 16.

At level 19 choose Lifeshare and target the owner's beast within three squares. Tap the rider for a Horse sharing its square. The preview shows the HP cost, the owner's remaining HP and the beast's HP change or “Revives”. “Not enough HP” means paying the cost would leave the owner at zero or below.

### Archmage, Guardian and Priest in The Proving Ground

- Show **Focus +30%** for a square spell hitting three enemies. Display the adjusted damage on all rows, allies included. Firestorm's aim choice also previews **Focus ×2** when following one isolated unit. Update the pending preview when units move.
- For **Hex**, select an enemy within four squares and show Resistance before and after, helpful effects removed and any ward block.
- For **Challenge**, preview the two-square radius and affected enemies. Mark each affected token **Challenged**. Tapping it identifies the Guardian it may attack. Remove the marks when the effect ends.
- **Blessing** extends the usual Mend highlights to three squares. Preview **Prayer** on the Priest's own square. Show heals and effects cleared for everyone in range, labelling enemies explicitly. Keep the area centred on the Priest during the countdown and show the count on the caster. It starts at four regardless of Speed.

### Slayer, Assassin and Juggernaut in The Proving Ground

The player's level-16 passives apply automatically. Executioner damage is already included in previews, including when the first hit takes an enemy below half HP for the second. Latest names Vanish when a kill grants Stealth and shows Composure with the HP regained at turn start.

At level 19 choose the skill from Skills. Tap a marked square to preview, then Confirm or double tap the previewed aim. The list below the board shows each HP change and flags allies. A confirmed skill cannot be undone.

- **Whirlwind** marks legal landings including the Slayer's own square. Gold shows the spin centre. The tint follows the current weapon. When Pinned, Frostbound or Frozen only the current square is legal. A Frozen Slayer has only this skill available.
- **Blink Strike** marks enemies in range. Tap an enemy to see the free landing squares. Gold shows the current choice, teal the alternatives and B the permitted rear square. Tap an alternative to recalculate the attack or double tap it to commit. The Assassin faces its victim.
- **Bull Rush** marks straight aims. Choose Shove left or Shove right relative to the run, with left selected initially. The preview updates the route, the gold stop, teal displacement destinations, any blocked push and the hit list in travel order. Confirm spends movement and the action.

## Story dialogue

After formation and any reveal, show start lines before turn one. At a turn boundary show the new turn’s lines before input. After playback, check the first time each named unit is standing at half HP or less, or falls. Queue matching moments in file order and put outcome lines last, before the result or Game over. Ignore missing, fled, fallen and dead speakers. Restart and retry clear the seen moments.

The speaker’s square lights up in either view. Keep the board visible and the Menu reachable. The text-only box uses the reader’s gold name tab, with space above for a future portrait. It is 124px tall, 98px on a 320px phone. Tap to advance or close. Skip talk dismisses the current batch. Suspend board input, action buttons and the next enemy action until it closes, including with Motion off. Unit details show a small role tag beside the personal name. Tokens keep their usual class letters.
