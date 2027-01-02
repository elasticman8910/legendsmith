# Legendsmith - Design

Tagline: Your Story, Your Battles.

## Vision
Legendsmith is a story game where the player shapes the tale and fights its battles. An AI storyteller writes the story with the player. When the story reaches a fight, a rule-based tactical battle engine runs it. The result of the battle goes back to the storyteller, and the story continues from what really happened.

The storyteller never decides who wins a fight. The battle engine never writes story. Each does one job.

## Core loop (story -> battle -> story)
1. Story: the player reads and makes choices. The storyteller writes the next scene.
2. Setup: when a fight starts, the storyteller describes it as a battle config (docs/BATTLE_SCHEMA.md). It may only use units, mechanics and words listed in data/.
3. Check: the validator rejects or repairs anything the engine cannot run.
4. Battle: the player fights on the grid. No AI calls happen during a battle.
5. Summary: the engine writes a battle summary: outcome, turns, key events, what happened to each unit.
6. Story: the storyteller continues from the summary.

## Story layer
In progress (Phase 4). A story is a set of scenes. Each scene has a place and a list of lines, and ends in choices, a jump to another scene, or an ending. Every spoken line records its speaker and an expression from a fixed list, so that pictures can be added later without changing the story. The first stories are written by hand; the AI storyteller will later write scenes in the same shape. The storyteller runs only before and after battles, and all AI calls go through server routes, never from the browser. Progress is saved as one document per story through a single saving module, which starts in the browser and will move to a database with email sign-in.

The player chooses Easy or Standard once before beginning a story. Standard is selected initially. Earlier saves resume in Easy. Each battle records the turns and separates allies still down from those who died. A story can branch on either result.

### Party and Prepare

A story starts with an ordered party of up to twelve characters. Recruit and leave instructions run once on scene entry. The protagonist cannot leave. Before a story battle, choose a lineup on Prepare and set each member’s training, class, equipment and items. The story chooses the size limit and can override the battle level. The protagonist and any required members still present must come. Guests join outside the limit. The lineup and guests determine placement and the team’s average Speed.

An ambush hides the enemies and opening order through Prepare and formation. Trying again keeps the lineup. Returning to Battle ahead allows another choice. Continue records the participants and removes permanent deaths. Members still down at the end stay in the party. Standalone battles open directly in formation unless their index entry offers a party.

### Party growth

Before the first battle record, use the nearest fight in breadth-first order
from the current scene, including that scene. Use its specified level or
the battle index level. With no reachable fight use 1. Recheck on scene
entry and story paste. Everyone starts at that level with zero XP and
the former default training. Focus edits retrain from level 1 until then.

Continue pays each surviving lineup member once, including members still
down. Reserves and guests earn nothing. The fight, its outcome, the XP and
the next scene save together. Retries and leaving before Continue pay nothing.
[Results](ui/RESULTS_SCREEN.md) shows the awards without changing them.

Use `data/progression.json`. Easy encounters pay 60, even and indexed fights
100, hard and mini-boss 130, horde 150 and boss 200. For each level above
the member add 25% of base. Each level below subtracts 20%, down to 10%
of base. Halve a carried defeat. Round once to the nearest whole XP and
carry the balance through all affordable steps. Level 40 holds zero XP.
The 39 steps cost 11,550 XP in total.

After a battle, new recruits share the pre-entry party average rounded down.
Returning members keep progress and rise to that average if lower. On a change
of chapter text, raise anyone more than five levels below expected to five
below. These raises clear XP and keep training. The expected level belongs
to an imaginary member who started at the first recorded fight's level and
earned every recorded award. Before any record use the current start level.
Compute it on demand, independently of the saved balances.

## Battle engine
Built and playable. All rules are pure code in src/engine/core/.

- Grid: 10 by 10. Enemies start on the top rows. By default the player arranges allies on the bottom rows.
- Turns: The side with the higher average Speed after stat modifiers opens every turn. The player wins ties. The opening order is fixed at battle start, even if units later fall. A turn ends after both sides have acted. Survival goals count complete turns.
- Units have HP, Attack, Defense, Magic, Resistance, Speed, Move and Range. Battle configs may multiply these per unit. Speed determines which side opens, with no effect on individual actions or accuracy.
- Movement: up, down, left, right. Units pass through their own side, are blocked by the other side except on the turn after hiding, and cannot stop on an occupied tile. The last move or wait can be undone until another unit acts; attacks, instant skills and item uses can never be undone.
- Physical damage uses Attack plus any skill bonus (at least 1) against Defense. Magical damage uses Magic plus spell power against Resistance. Subtract the defending value from the attacking value, with a minimum of one quarter of the attacking value rounded up and at least 1 damage. Flat skills like the Knight’s Shield Bash deal their stated amount. Apply channeling vulnerability last.
- Range: column distance plus row distance. Distance 1 is melee. Distance 2 or more is ranged.
- At 0 HP the defeat rule determines whether the unit leaves or goes down. Only a story encounter can make an enemy flee. A cast entry marked `flees` leaves the fight while still standing below 25% HP. Ready-made opponents stay, including when a story uses a battle by ID.
- Goals: each battle lists ways to win and ways to lose: defeat a target, a unit dies, defeat all, survive a number of turns. Losing is checked before winning. If every ally is out, the battle is lost. If every enemy is out, it is won.
- Enemy behavior: each enemy ranks the attacks it can make this turn: an attack that defeats a unit first, then the most damage, then the lowest HP left. Its ordinary attacks never hit its own side. A unit's behavior decides how it positions: aggressive_charge closes in by the shortest route, keep_distance shoots from as far away as it can, hunt_target goes for the unit whose loss ends the battle and prefers hitting it over anything else, and hold_ground waits until an ally comes within its reach or it is hurt. Enemies use the same action order as the player: one that attacks from where it stands then moves toward the unit it most wants to hit, and one with nothing to attack moves toward that unit. A keep_distance unit that shoots from where it stands then retreats as far as it can.
- Before any attack the player sees a preview of the exact result. The real attack uses the same calculation.

### Formation

Before turn 1, the player can move and swap the battle’s allies within the gold zone, inspect visible enemies, reset the layout or start. Moving to an empty gold tile or swapping with another ally clears the selection. Tap an ally to start a new placement. Bandit Ambush hides enemies until the fight starts. Formation spends no actions or turns. A retry normally reopens the last formation. An ambush retry starts immediately with the same arrangement. Leaving discards the arrangement.

### Facing and route choice
Every unit starts facing its nearest standing opponent. After a tap, double tap, approach or enemy move, it faces the largest group of standing opponents from its destination. Count each opponent along the larger axis, vertically on an exact diagonal. Break ties by the nearest opponent in each group, then up, down, left and right. With no opponents, face along the last step.

To control facing, drag from the selected ally along a legal route within Move. Backtrack to shorten the route. Release on its last empty square to move and face along the last step. Any other release cancels. Undo restores the original position and facing. Attacks, skills and items still turn toward the aim, keeping the current axis on diagonals.

Fighter and Speed Fighter can use Sweep every turn (cooldown 0). Aim one square up, down, left or right to turn and strike across the three front squares for 75% of one physical hit each. The usual area rules cover hidden units and friendly fire. Enemy Fighters compare Sweep with an ordinary attack.

Guard and HP Guard can end their turn with Raise Shield. Pick a facing to halve each physical hit arriving through the three front squares, rounded halves up to at least 1 before channeling vulnerability. Shots use their last step. Magic ignores the shield. The shield blocks pushes from all directions and lasts until a fall or the next own phase. An item or support skill leaves the same stance choices for either side. Attacking closes those choices. Enemy Guards using the priority rules face the nearest standing opponent when raising a shield. Enemies weigh attacks from the tile they would use.

### Skills and the protagonist

Allies can use one skill in place of an attack. The original allies have Field Dressing to revive an adjacent ally at 25% of maximum HP. There is no separate limit on revives. A revived ally keeps its down count and cooldowns and gets a fresh move and action in the current phase. The Knight has Shield Bash, the Archer has Aimed Shot and the Hero has Second Wind. A skill’s cooldown counts how many of the user’s own turns it is unavailable after the turn of use. A skill used on turn one with cooldown zero is ready next turn. With cooldown one it is ready on turn three, and with cooldown two on turn four.

In a battle you fight yourself on Easy, the whole party recovers even after defeat. Try again, continue on the defeat branch or go back before the battle. In Standard a fielded protagonist dying ends the fight. A Standard loss while commanding the protagonist gives Game over. Try again or go back with no result recorded. Practice has no game over.

### Area skills

Both ally Mages and the Bandit Mage can cast Flame Cross on any tile within four steps. It hits the centre and its four neighbours with magical power 0 and a one-turn cooldown. A radius skill covers all tiles within its stated number of steps. Areas ignore interception and sight. Damage lands together on standing units, including the caster’s own side when friendly fire is on. The Bandit Mage weighs damage and falls on both sides and casts only when the result beats an ordinary attack without hitting more friends than opponents.

### Items and the party bag

A story party hands out its saved stash in two slots per member. Older standalone battles may use a shared bag. Using an item spends the action in place of a skill or attack and consumes one copy without a cooldown. At range one, Bandage restores 15% of max HP, Healing Draught restores 20% and Healing Tonic restores 30%, including on the user. Smelling Salts revives an adjacent ally at half health with the same down count and a fresh move and action. Enemies cannot use items.

The Rearguard starts with two Healing Draughts and one Smelling Salts. The Pass at Dusk starts with two Bandages and one Healing Draught. A scene can give supplies on first entry. Only Continue story subtracts consumed items from the stash. Notes shows the bag separately from editable item notes.

### Rule settings
Rules that can differ from game to game live in one rules object, separate from the battle config. Defaults:

- second_hit defaults to off. Scaled encounters and The Proving Ground enable it. The six new classes and the second hit apply only where this rule is on.
- At zero HP, units go down on their tile and can be revived. Standard units and enemies in both modes start with three counts. Spend one immediately on falling and one at the end of each own phase still down. At zero the unit dies. Ordinary revivals do not refill the count. Easy allies, including guests and party beasts, have no count and never die. They stay down until revived or the fight ends. Down counts for defeat goals immediately. Only death triggers a death goal. Protect the Villager is lost when the Villager goes down.
- action_order: "free". Each unit may move once and attack, use a skill or use an item once per turn, in either order. The other value, "move_then_attack", ends the unit's turn when it spends its action.
- line_of_sight: on. A ranged attack hits the first visible unit standing in the straight line between attacker and target. Melee attacks are never blocked.
- friendly_fire: on. A unit may aim at its own side, and a blocked shot can hit its own side. When off, own-side units cannot be aimed at and shots that would hit them are not offered.
- unit_commitment: on. Once a unit has moved or spent its action, the player cannot switch to another unit until it finishes. While switching is locked, other standing allies with a turn left appear dimmed. When off, the player may switch away from a unit that has spent its action but not moved.

Players will be able to change these settings later. New rules that could differ between games are added here, not hard-coded.

### Scaled practice

Bandit Ambush, Hold the Pass, Protect the Villager, The Ember Circle and Slay the Brute use a selected party size and level. The size sets both a party limit and the enemy reinforcements. Taking fewer members leaves those enemies in place. Each enemy trains for its path, levels with the party plus a fixed offset and promotes when eligible. The Villager joins under player control outside the limit. If every party member falls, a surviving guest cannot save the battle.

Practice uses scored enemies and Speed second hits. No Hero loss rule applies. Stories use these same scaled battles.

### The Proving Ground

This standalone battle opens Prepare. Choose Easy or Standard on Prepare. The party starts with two Smelling Salts and four Healing Tonics. Revival leaves Recovery, Stealth and raised shields cleared. Choose one to four of twelve units, with no required members. Fighter, Guard, Scout and Mage are selected by default. Acolyte, Monk and one variant of each of the six classes are also available. Choose one level for both sides on Prepare from 1, 5, 10, 20, 30 and 40. The browser remembers the lineup, mode, level and the focus of each of the twelve units when the battle starts, separately from story progress. Trying again keeps those choices. Formation uses the average of the displayed Speed values.

Levels are whole numbers from 1 to 40. A class and its variant start with identical stats at level 1. Every later level adds a share of each stat’s original value. Unfocused stats gain 4/60 (6.7%), a single focus gains 6/60 (10%), and a pair of focused stats each gain 5/60 (8.3%). This applies to HP, Attack, Magic, Defense, Resistance and Speed. Keep the accumulated sixtieths for each stat.

Story members fight at individual levels. A training
history records the starting focus at level 1 and each later change. A segment's
`from` is the level when the player set that focus. Switching at 6 keeps the
first five gains and changes the gain from 6 to 7. Add the growth before
rounding once. Each segment is an object with room for a later optional
per-level points field.

For members with a history, only the player's chosen promotion can apply, and
only when the member's own level and grown stats qualify. Promotion leaves the
history intact. Tree grants and companions follow the member's level. The fight
keeps its own level. Choose promotions in Camp or Prepare. Reaching the
requirements alone leaves the member in the starting class.

Worn gear is fixed when a party member enters a battle. The battle side
accepts it now. The game does not yet supply it through the stash or saves.
A promotion must qualify without it. Ordinary hits, skills, recovery and
turn order use the equipped stats. Element armor remains effective even
after a temporary shield has answered an attack. Guests wear no gear.
Enemy gear is disabled in [the gear rules](../data/gear.json). When enabled,
use the original visible rank for the grade and the shifted level for growth.

On practice Prepare, tap a member’s name to choose one or two stats. Recalculate all levels with the same focus. Reset restores the default. Fighter focuses Attack, Guard Defense, Scout Speed, Mage Magic, Acolyte Resistance and Monk HP. Variants focus the stat in their name. Enemies always use their class default.

Round once to the nearest integer, halves up, before applying battle modifiers. Move and Range do not grow. Everyone starts at full HP. Story battles and standalone battles without a party remain at level 1.

The current class sets base Move and available weapons. Skills carry over, with impossible gear requirements hidden. Fighters and Scouts can choose bows from level 1. After promotion only Rangers and Scout-born Beastmasters can use them. Fighters learn Volley, while Rangers build stationary damage with Steady Aim and lower Defense for allies with Piercing Shot.

The default five are Fighter, Guard, Scout, Mage and Monk. Every enemy in The Proving Ground carries the Enemy prefix regardless of the lineup. Defeat all opponents to win. Losing everyone is the only loss condition. The new Mage uses `unit_class_mage` so the existing Mage keeps its stats and skills.

Acolyte and Magic Acolyte can cast Mend on another adjacent, injured, standing ally. It restores the caster’s Magic in HP up to the target’s maximum. Among enemies, only a promoted Priest can choose Mend.

Guard and HP Guard have their own Shield Bash. Halve one physical hit including its minimum, round halves up, keep at least 1 damage, then apply channeling vulnerability. Push a surviving target one tile directly away if the tile is on the board and free of standing and downed units. The push costs the target nothing and preserves channels, including spells following the target. Check exits and goals after the push. An enemy Guard uses a ready bash instead of its chosen attack only when the target stands beside another standing caster on the Guard’s side and the push has room. Both new skills have a one-turn cooldown.

Monk and Defense Monk can spend an action on Recovery. A solid green ring and a green badge mark units in this stance on both sides. Starting the stance heals nothing. At the start of each later phase of their side they heal 20% of maximum HP, then 10%, then 5%, continuing to halve the share. Round halves up, with a minimum of 1 and a cap at full HP. Moving, waiting and silence preserve Recovery. Attacking, using another skill or item, or falling ends it. Recovery has cooldown zero and can only restart after the stance ends.

Scout and Attack Scout can spend an action on Stealth, with a one-turn cooldown. Until their next phase they still occupy their tiles but opponents cannot pick them as targets. Friendly targeting remains available. Shots pass over hidden units and area damage still hits them without revealing survivors. In their next phase they can move through opponents and must stop on an empty tile. Each hit of their first ordinary attack deals 50% more, rounded halves up. The movement benefit lasts the entire phase. Skills gain no damage and unused benefits expire.

When no attack is available, an enemy Scout hides after moving if ready. An enemy Monk starts Recovery under the same conditions at half HP or less. If all standing opponents are hidden, enemies approach the nearest one and wait.

The roster’s `attack_type` defaults to physical. Mage, Speed Mage, Acolyte and Magic Acolyte have range 2 with their staffs. They use Magic against Resistance with the usual damage floor and shot rules. Flame Cross still reaches four tiles and Mend one. The original Mage is unchanged.

With `second_hit` on, a faster unit can strike twice with an ordinary physical or magic attack at any legal range. If the target survives the first hit, the second deals a share of Attack minus Defense for physical attacks or Magic minus Resistance for magic attacks. The share equals the attacker’s exact Speed divided by the actual target’s exact Speed minus one, limited to 0–100%. Use both unrounded speeds after growth. Round halves up and skip nonpositive damage. Apply the channeling penalty separately to each hit. The two hits spend one action. The preview and Latest show both amounts. A gold ×2 marks double hits while aiming. Each hit and heal shows its own number without delaying play. Enemies consider the combined damage. Raise Shield leaves both magic hits unchanged. Skills and items never earn a second hit.

### Promotions in The Proving Ground

On Prepare, a Fighter with level 10 and displayed Attack 35 or more can become a Slayer. A Monk with level 10 and displayed HP 165 or more can become a Juggernaut. Both thresholds are minimums. Variants keep their prefix and token suffix. Promotion adds one or more skills and changes the name and token letters. All stats, growth and existing skills stay the same. The player can undo a promotion. Losing eligibility clears it. Enemies promote automatically.

- Slayer gains Sunder. One adjacent physical strike lands before Defense is halved. The cut lasts until the Slayer’s side next begins a phase, even if the Slayer falls. An enemy Slayer chooses it when another unspent ally can follow up against that target this phase. Otherwise the usual choice between Sweep and attack applies.
- Juggernaut gains Body Slam. It uses 20% of current HP, rounded halves up, as the strength of one adjacent physical strike. An enemy chooses it only if it outdamages the entire ordinary attack against the chosen target.
- Both have cooldown 1. A frontal shield reduces damage from either strike but cannot prevent Sunder.
- At level 10 or higher, a Scout with displayed Speed 17 or more can become an Assassin. Backstab passively adds 50% to each hit through a rear tile, using the same incoming direction as a shield. With Stealth the combined bonus is 100%.
- At level 10 or higher, a Guard with displayed Defense 17 or more can become a Guardian. Hold the Line raises its shield and stops opponents entering the square ahead or either flank. They can still act or leave on a later move. Even Stealth must stop.
- At level 10 with shown Magic 35 or higher, a Mage can become an Archmage. Its separate Firestorm uses range 4, radius 2 and cooldown 2. Pick a fixed centre or follow a unit to its current or last square. It deals 150% of a magic hit after Resistance and the damage floor, rounded halves up. Friendly fire and channel risks apply.
- The Archmage counts completed opposing unit turns across phases, including waits. It releases immediately after four such turns, or three at 1.5 times the standing opponents’ average Speed, or two at twice that average. Use exact speeds at cast time. Enemy Archmages use the existing group targeting and mark avoidance rules.
- At level 10 with shown Resistance 17 or higher, an Acolyte can become a Priest. Sanctuary grants half its own Resistance, rounded halves up, to itself and adjacent standing allies until the next phase of its side. The bonus stays with moving recipients. Use only the strongest grant and exclude previous grants when calculating it. Sanctuary costs the action and has cooldown 1. Enemy Priests with adjacent allies use ready Mend if someone there needs healing, otherwise ready Sanctuary.
- Fortify spends the action and grants half the Guardian’s own Defense excluding any existing Fortify bonus, rounded halves up, to itself and adjacent standing allies until their next phase. Recipients can move away. Use only the highest bonus, before Sunder. Either shield choice remains available. Enemy Guardians hold when they would raise a shield and cast a ready Fortify first if they have a touching ally and no attack.

### Turn order

Team turns are built. Choosing between modes is planned.

- Team turns group each side’s units into one phase. Formation shows who moves first unless the battle is an ambush. An ambush hides the order until the reveal and uses the same Speed rule. Cooldowns and channels tick at the start of the unit’s own phase. Down counts drop at the end of that side’s phase.
- Speed order will give each unit one place per round in speed order. One turn covers a full round. Ties favor the player's unit, then a fixed unit order. A unit still down when its place comes up loses one count. A revived unit can act in the current round only if its place has yet to come.

### Battle views

Top view is the default. Diamonds shows the same ten-by-ten battlefield from an angle, with upright letter tokens on coloured plates. Formation and play share the saved view. Switching in the Battle menu preserves the turn, selection, pending action and battle log. Sprites are outside this release.

`src/engine/scene/projection.ts` supplies the ground transform and its inverse. Camera zoom, slide and rotation belong to the display. The engine still receives the same column and row, and replay and battle results are independent of the view.

### Controls
After an attack, skill or item, a unit with an unused move and a reachable square stays selected. Targeting closes, the blue squares open immediately and the direction pad returns to the acting unit. This screen transition preserves the existing Undo history.

Tapping an ally selects it. Tapping a highlighted tile moves. Tapping an enemy in reach shows the attack preview. Tapping any other unit inspects it. The button row is Attack, Skills, Items, Wait, Undo and End turn. Attack opens attack mode, where every unit that can be aimed at is outlined, including allies, and the row becomes Confirm and Cancel. A unit that has moved and cannot hit an enemy or use a helpful skill or item finishes automatically. A ready area skill still allows casting on empty ground. A Guard able to raise its shield stays selected after moving. An upward chevron on Wait shows when it offers Raise Shield on the left, aligned with Confirm, and Wait on the right. Both have the usual Wait undo. Double-tapping an ally or its move destination opens the Wait card if the unit can raise its shield. Otherwise the unit waits immediately. When choosing a shield direction, double-tap the unit to confirm the current direction or an arrow to choose and confirm that direction. When every unit has finished, a prompt offers End turn or Undo last. While choosing an attack target, tapping the selected unit cancels targeting. The Skills list opens upward from the bottom of the action row. A heal with only a full-health target shows “Already at full HP”. Tap or double-tap a marked target or centre to preview a skill or item. Once previewed, use Confirm or a new double tap on the same target. A single repeat does nothing. On a channel aimed at a targetable unit, choose whether to follow it or keep the area fixed at the point of use.

Pale dashed marks show additional targets available by moving, except for front skills such as Sweep. Tap one to move and preview. Choose the farthest valid casting tile from the target, then fewest steps, lowest row and lowest column. Cancel restores the previous tile, facing and move and keeps the same action ready to aim. Tapping an enemy shows how far it can move, in light red, and how much farther it can attack, in stronger red. With a unit selected, double-tapping an enemy it cannot yet hit moves the unit to the farthest tile it can attack that enemy from and asks “Attack from this position?” Go back restores the previous position and selection.

### Channeling and silence

The original Firestorm takes one turn to cast. The Mage and Bandit Sorcerer choose a fixed area or follow a standing unit. At the start of the caster’s next phase it deals magical damage with power 2 within two steps of the centre. Following continues to the tile where a unit fell. A skill may set a maximum range for a followed target.

Starting a channel spends the action and starts the cooldown. Undo can reverse the start until the phase ends, including the cooldown. Undo a subsequent move first. While channeling, the caster can move or wait and takes 50% more damage, rounded up. Falling or being silenced breaks the spell without a refund.

Both Archers can use Silencing Shot. It subtracts 3 from Attack before applying Defense, the damage floor and any channeling penalty. The unit it hits loses access to skills through its next phase. Movement, attacks, items and Wait still work. A friendly interception during the unit’s own phase also silences it for the rest of that phase. Silence cannot stack and going down clears it.

Enemies avoid opposing marks and give priority to bringing a unit down. Otherwise ranged enemies favour channeling casters and Bandit Archers try to silence them. The Sorcerer looks for groups of at least two opponents. The Ember Circle lets the player step out of danger, interrupt a spell or shield the Mage from a shot.

### Planned battle features (not built)

- Further status effects will live in `status.ts` and may end or block a channel through `endChannel`.
- In Speed order, channel duration counts the caster’s own turns. Silence lasts through the unit’s own next turn. The End turn / Undo last card appears when a unit’s turn ended on a move or wait.
- Training battles will allow a lineup without the protagonist.
- The storyteller will be able to set a battle's zone or mark it an ambush.
- Ordinary attacks always hit. Only specific skills, situations and status effects can introduce a chance to hit or dodge. No stat grants it. Dice use a per-battle seed for exact replay.
- Learning a skill may require specific stats.

## Progression plan

Tasks 1–3 are built. Task 4 has fixed growth and a level selector in The Proving Ground. Earning levels, growth modes and tasks 5–8 are planned.

1. Stats and damage (built)
2. First mover by Speed (built)
3. Party and Prepare screen (built)
4. Fixed stat growth to level 40 (built), levelling up and three growth modes (planned)
5. Skill trees
6. Equipment in four slots
7. Gold and shops
8. Bag choice

## Mechanic modules
Planned for Phase 6. A module is an optional rule set that a battle can switch on, listed in data/mechanics_registry.json, so that different stories can fight differently. Nothing here is built yet. Candidates:

- Terrain: tiles that block shots, slow movement or give cover; height.
- Future use of elemental armor with area spells. Example the Director wants supported: a mage channels a fire spell onto an ally wearing fire armor, the ally walks into the enemy group, and the spell goes off around them.
- More enemy behaviors and effects for unit dispositions.
- A second battle engine with menu-based turn combat, using the same battle config and battle summary. The battle part of the game must stay replaceable.

## Editable story state
Each saved story keeps notes about people, places, items and open or completed threads, along with person histories and chapter recaps. Adding or editing a note or editing a recap locks it. The story cannot overwrite a locked entry unless the player unlocks it. It can still add history to a locked person.

Each story can remember up to 20 lines. The storyteller will read every remembered line word for word on every turn.

The storyteller will read the notes, recaps of finished chapters, a summary of the older part of the current chapter and the recent scenes in full. Older text will be compressed silently. The player sees no context meter.

## Presentation tiers
Planned, not built. The same saved story plays at every tier; a tier only changes how a scene is shown. Tier 1: text only. Tier 2: one fixed picture of each character in the dialogue box. Tier 3: a side portrait that changes with the line's expression. Tier 4: the side portrait with a moving mouth and blinking, made by repainting only the mouth and eyes of each expression picture, with the mouth and eye areas found automatically and adjustable by hand. Character pictures are AI-generated from the player's own description of the character. Expression prompts are written by the game and cannot be edited by players. Players can reroll a picture and can report a bad one. A player's tier and credits are stored on the server, never in the browser. Credits meter usage: story turns and every picture generated, including rerolls.

## Content rules
Allowed: blood, battle wounds and death; romance between clearly adult characters; crime as part of a story. Not allowed: nudity, sexual content, extreme gore or torture, romance or sexual content involving anyone who is or looks underage, real people, other companies' characters, and real-world illegal content or instructions for harm. These rules apply to the storyteller's writing and to pictures. Player-written text is checked before it is used, generated pictures are checked before they are shown, and repeated violations lock a player's picture generation.

## Scope of v1
In: one story at a time, the storyteller, the grid battle engine with rule settings, the full story-battle-story loop, editable story state, a small set of mechanic modules.

Out for v1: multiplayer, AI-generated images in the base tier, AI-generated video, voice, a second battle engine, a public module editor.

### Story-written fights

A 1.9 story may supply a cast and goal alongside its party instructions. The encounter builder fits that cast to the lineup maximum and compiles it to the same scaled battle configuration used by indexed fights. Personal names and face numbers are deterministic display data independent of combat randomness. Dialogue waits for action playback and pauses input before the next action. Only the finished summary feeds character fates back to the story. Story saves use version 1.11. Practice battle rules stay unchanged.

A story cast can mix class enemies with wild Wolves, Boars, Bears, Hawks and Spiders. Each wild beast takes a full enemy turn, counts toward the goal and uses its kind’s companion stats and all skills unlocked at its unshifted level. A leader has half again as much HP. A wild beast has no bond or personal face. Its role or kind is its name. The Beastmaster borrows the whole kit of its standing companion. Both can use the same ability independently. The horse keeps its original pair.

At level 13 each fighting kind gains a third skill and at 22 a fourth. Wolves reward staying together, boars break through a line, hawks strike and silence from afar, spiders weaken their prey and raise a brood, and bears draw attacks and survive a lethal blow. The two new skills use the same progression in either faction. Summoned Spiderlings stay at their summoner's level with only Lurk and Web.

## Party equipment

Each owned [piece](ui/GEAR.md) belongs to the party. Its wearer reserves
one copy. Death or departure frees that copy. Armor follows the starting
class. Accessories fit Fighter and Guard, Scout and Monk, or Mage and Acolyte.
Two accessories must differ in kind. Weapon fit follows the current class.
Selecting plain gear releases the piece. A promotion or loadout changing the
weapon type takes the best available copy of the new type. Loadouts remember
weapon type, ordinary or elemental armor, accessory kinds and the two items.
They request the highest free grade, counting the member’s own pieces as free.
Locks belong to slots and affect only [Optimize](ui/GEAR.md#optimize).

Optimize preserves weapon type, elemental armor and locked slots. It chooses
accessories for current training. It works through the last line-up, then the
rest of camp, repeating until there are no upgrades. Prepare uses the chosen
members in display order. With explicit permission the line-up can also use
unlocked ordinary gear from reserves. In a party preview, reserves then choose
from the free stock. When optimizing one member, only reserves who gave up
a piece can take replacements.
Show the net changes before applying them. Keep one temporary Undo.

## Gold and trade

Save 1.19 keeps one party balance in `gold`, from zero to 9,999,999.
Apply the change alongside XP and the record. Older saves receive the
value of recorded victories once, including successful quests and road
fights with known levels and difficulties. Skip unpriced records. Later
changes to prices and rewards leave stored balances alone.

Use `data/trade.json` and the difficulty rewards in `data/progression.json`.
At level L an even win pays 150 + 15 × L. Multiply by the difficulty's
base XP divided by 100 and round halves up. Story victories and Bounties
pay this amount. Other quests and road fights pay half, again rounding
halves up. Use the original fight or offer level. Enemy shifts and XP
choices have no effect on the purse.

Defeats give nothing. Only a failed Standard quest or road fight that
stands costs gold. Multiply half the balance by the number of party
members down or dead divided by the offer size, then round down. Count
Downed and Killed in accepted accounts. Retrying and a played Standard
loss rolled back for the hero cost nothing.

[Trade](ui/TRADE_SCREEN.md) opens permanently on visiting a market town
or after the first recorded story battle in stories without places.
Buying adds items to the stash. Selling pays half price rounded down
per free item. Neither action takes a day or changes gear.

## Places and travel

Save 1.19 keeps the party's `place`, discovered IDs in `known`, destinations
in `visited`, permanent map cells in `map` and journeys in `trips`. Leave
these fields out in a story without places. For earlier saves use the current
scene's place. Recover discoveries from the starting places and scenes
entered along the saved route. Mark the start and current places visited.
Repair unknown references and fill missing cells without moving saved pins.
Lay out new places by distance and file order, preferring the indicated
direction and short links. See the [map screen](ui/MAP_SCREEN.md).

A trip records departure `day`, duration `days` and destination `to`.
Take the fewest links, then prefer the most familiar route, then file
order. Reveal intermediate places and visit the destination. Age unpinned
notices once per day, refilling at arrival. A two-day journey starting on
day 4 reaches its destination on day 6. Every past day belongs to exactly
one trip, one rest or one quest. Travel gives no XP or supplies.

On voluntary travel, hurt members keep their remaining count and get
`behind: true`. They cannot use supplies until present. A second trip
preserves their delay. Rest or a battle missed counts down as usual.
Fighting clears the flag. Keep existing story line-up exceptions.

Decide the destination once, at the exit. Record the choice, battle or
chapter closure immediately. A scene here opens at once. A distant scene
with `carried` takes everyone there on a single trip with `story: true`.
Anyone behind rejoins the party with the same recovery count.

For other distant scenes the story stops without spending a day. Travel
uses the usual map rules. Keep the old chapter, request allowance and
quest board until the player opens the story at the destination. Only then
apply the new scene's party changes, discoveries, notes, gifts, chapter
floor and first visible line. Resolve quests during the wait with the
party that actually went. A death on the way cannot redirect the exit.
Leaving an unfinished scene preserves its place and line until the party returns.

## Camp days and optional quests

The party starts on day 1. The first recorded story battle unlocks the
[quest board](ui/QUESTS_SCREEN.md). The story can wait at a battle card.
The hero may stay home on a quest, and at least one member must go. Rescue
guests must stay standing. Encounters use the existing combat rules, including
wild beasts. Only story fights set the starting and expected levels.

Draw up to five notices, one at a time. At posting, take the lesser of the
quest limit and party count. Average that many strongest members' levels,
round down and check the quest's minimum. Fix the resulting size and level
even if a smaller team goes. Without places draw a lifetime of three to five days.

With places, use the first known kind in each notice's ordered `at` list.
Prefer the least busy matching place, breaking ties by seed. If fewer than
three notices qualify, fill to three from otherwise eligible quests at
known places. A separate stream draws locations and four to seven days
plus the distance at posting. Keep the posted location and remaining time
through travel and reload. Give older offers locations without adding time.

Fill missing Easy then Medium places first when possible. Exclude duplicates
and a second Boss. Prefer at most two of a kind among eligible candidates,
counting Great Hunts as Hunts. Draw unseen quests first, otherwise choose the
one shown longest ago. Replacing the chapter text clears all unpinned notices before
refilling, including at a newly supplied playtest scene.

Returning from a completed or failed quest or resting ends a day. Take down a
completed notice, age the other unpinned notices by one day, remove expired notices and
refill. A failed quest can be attempted again while it remains posted.
Survivors earn story battle XP for their own level against the quest's level
and difficulty. See [results](ui/RESULTS_SCREEN.md) for the loss rules.

Keep one pinned notice in its board place through chapter changes, failed
attempts and rest. Unpinning resumes the remaining days. Success clears the pin.

Hard, Horde, Mini-boss and Boss notices pay one piece only on success.
Fix it at posting using an independent draw from the board seed. Offer
Fine below level 12 and Superior thereafter or for any Boss. Prefer a
lower-grade slot with no adequate free copy. Avoid repeats on the board
while another wanted piece exists. Use the held weapon type and the first
training stat. Attack or Magic calls for Power, Defense or Resistance for
Guard, HP for Vigor and Speed for Swift. For duplicates try Vigor, Guard,
Power then Swift. If every slot is covered, choose a fitting piece.

On a notice and after a victory, Fits includes everyone who can use the
piece. For a weapon, recommend the greatest upgrade among members already
holding that type. If none gains, keep the find in the stash. Changing
weapon type by hand remains available on the unit sheet.

## Story mode and recovery

[Story mode](ui/STORY_MODE.md) starts off per story. Once enabled, it
stays on. Difficulty can change once in Camp, independently of Story mode.
A story battle stays exactly the same when the player comes back to it.
The only exception is an enemy level shift chosen by the player in Story mode.
Apply the shift to each enemy's already clamped rank, then clamp again.
Adjust the opposing level for the suggestion too, clamped to 1–40, without
changing the draws. XP uses the original fight level. Apply None or Double
after the normal rounded award, including any reduction for defeat. Keep
chapter expectations at normal rewards and original levels.

Sending a party uses
the board seed, scene ID or quest ID and day, and independent member draws.
It plays no turns and spends no items. The chances and authored lines live
in `data/telling.json`. Start at the difficulty's chance (Medium for an
indexed battle), add ten percentage points per level of the party mean
above the fight or subtract ten per level below, then subtract ten for each
unfilled place that could be filled. Keep the result between 20% and 98%.

The player can accept or change the suggestion. Only they can choose a
permanent death, even on Easy, and never for the hero. Surviving participants
earn normal XP or half on defeat. Downed and Killed count for the usual
exits. Wounded does not. Defeats stand even on Standard with the hero.

A fought victory on Standard can start a rest for a party member in a story
battle or quest, even with Story mode on. Read the member’s condition from
the [battle summary](BATTLE_SCHEMA.md#2-outbound-battle-summary). For older
summaries and test tools, a final down fate counts as Downed. Guests never
rest. Fought defeats, Easy fights, retries, going back and practice add no
injuries. Sent parties keep the accepted injuries on either outcome and
either difficulty.

Wounded lasts one absence, Downed two.
Every recorded fight and settled quest counts for absent members. Attending
preserves the remaining time and another injury keeps the longer rest.
Leaving removes it. Switching modes leaves rests in place. A day spent
resting advances every recovery and the board once, without XP or supplies.

## Optional road encounters

In a story with places, save 1.19 sets `random_encounters` only when
enabled. Older saves start off. Count days walked on map trips, including
trips with the switch off. Exclude story travel and sending a party.
Draw 3, 4, 5 or 6 days with equal chances on a separate road stream.
Use the board seed alone at first, then the seed and the departure day of
the last encounter. Count from the trip after that encounter, whether
the party stopped or walked on. Its trip contributes no days to the next
interval, even if it took longer than the threshold.

With encounters on, offer one on the first trip that reaches the threshold.
Two long trips in succession can both qualify. If nothing fits, try again
next trip. Prefer a fight first, then alternate fights with help or news.
Use the other group when the preferred group has no eligible encounter.
Within a group prefer the unseen, then the least recent, breaking ties by
the road stream. Keep existing encounters on reload.

The last trip holds the encounter ID, a discovery or fight size and level
when needed, and `stopped` once answered. Moving on without answering
counts as walking past. Record a day's help by lengthening the trip,
aging unpinned notices and bringing those behind one day closer. Soup
clears all injuries. Spend and grant items in the stash, capped at 99.
News reveals an unknown neighbour other than the story destination or
posts an extra notice. Up to six notices can stay until expiry or completion.
Normal refills still stop at five.

Fights and extra notices require a recorded story battle. A fight also
requires someone ready. Use quest strength for up to four members and
check the fight's `from` level when drawing it. The Fire Without Badges
starts at level 4 and pays a Healing Tonic on victory. Road fights give
no gear, even on Hard.
A road fight spends its day through the quest log alone, including the
usual mark before an unentered scene. Apply quest XP, injuries, losses
and rewards without posting or completing a board notice.
