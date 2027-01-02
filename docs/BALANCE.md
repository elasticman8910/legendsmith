# Balance, classes and growth

**Status: the design reference for the class system.** It records decisions agreed between the Director and the Lead from 17 to 20 December 2026. Parts are built and parts are not. The section "Build status" near the end says which. `docs/DESIGN.md` and `docs/BATTLE_SCHEMA.md` describe the game as built and win over this file wherever they differ.

**For coding agents:** do not implement anything from this file unless a task brief names the section to build. Items marked open, proposed or "Lead's reading" are not settled.

It replaces the earlier growth plan (class growth tables, a training point every fourth level, a 4-turn pace).

## Core numbers

- **Growth:** every stat gains one fifteenth of its level 1 value per level, worked out from the level 1 value (no compounding). Level 20 is about 2.3 times level 1, level 40 is 3.6 times. Move and Range never grow.
- **Baseline:** two equal, untrained units defeat each other in 6 turns.
- **Shared body at level 1:** 60 HP, 16 Attack, 16 Magic, 6 Defense, 6 Resistance, 6 Speed. The gap (Attack minus Defense) is 10.
- **Damage:** Attack minus Defense, or Magic minus Resistance, with a floor of a quarter of the attacking stat.
- **Balance math ignores who moves first.**

## The point budget (corrected)

The balance was built for one allocation of 6 points (60% of the gap). That is the whole budget for a unit at level 1. Giving 6 class points plus 6 training points would double it and break the mirrors.

- **Class:** 3 points in the main stat. They are part of the level 1 stat line and grow with the unit.
- **Training (focus):** 3 points at level 1, then one more every five levels (5, 10, 15 and so on), for 11 at level 40.
- **Pure class:** training in the class's own main stat, 6 in one stat. This is the "full" build the mirrors were made for.
- **Hybrid:** training in another stat, 3 and 3. These are the "half and half" builds from the tests.
- Full HP investment (all 6 points) doubles HP. Half adds 50%.
- Focus can be changed at any time. Only points earned afterwards follow the new focus.
- Three modes, chosen at story start and locked: Automatic, Hybrid, Full allocation. All give the same points. Full allocation has no cap and carries a warning that it can unbalance the game and allows the most inventive builds.

## Speed

- Second hit on basic attacks, melee and ranged. Strength is the Speed ratio minus 1: none at equal Speed, full at twice the target's Speed. Scaling is even.
- A unit only gets the full second hit against an ordinary target when fully specialized in Speed (12 Speed at level 1). A Scout that trains something else has 9 Speed and a 50% second hit.
- The second hit has no damage floor, so Defense blocks it.
- Spells get no second hit. For casters, Speed means cast speed.
- Cast speed (designed earlier, needs restating for the ratio rule): a channel lands after a set number of the other side's unit moves, fewer with a Speed advantage over the average of enemies still standing, down to 1, and to 0 only with a large extra advantage. Each spell lists its normal and fastest count.

## The mirrors between full builds

| Matchup | Result |
|---|---|
| Attack vs Defense, Magic vs Resistance | Even |
| Speed vs HP | Even |
| Speed over Attack | 1.25 |
| Defense over Speed | 1.25 |
| HP over Attack or Magic | 1.25 |
| Defense over HP (physical), Resistance over HP (magic) | 1.25 |

These hold for units with the standard 60 HP. The Scout line now has 50 HP by the Director's choice, which lowers its duel results (about even with a Fighter, behind a Monk and a Guard). Stealth is what makes up for it.

Defense does nothing against magic and Resistance does nothing against physical. HP is the best all-round defense.

## The six starter classes

Each is the shared body with 3 class points in its main stat.

| Starter | Main stat at level 1 | With matching training | HP | Starting Move after equipment | Weapon |
|---|---|---|---|---|---|
| Fighter | 19 Attack | 22 | 60 | 4 or 3 | Sword or Bow |
| Mage | 19 Magic | 22 | 50 | 3 | Staff (basic attack 2) |
| Guard | 9 Defense | 12 | 60 | 3 | Sword |
| Acolyte | 9 Resistance | 12 | 50 | 3 | Staff |
| Scout | 9 Speed | 12 | 50 | 5 or 3 | Daggers or Bow |
| Monk | 90 HP | 120 | 90 | 3 | Fists |

- Names: Acolyte and Monk are agreed. Fighter, Guard and Scout are placeholders.
- **The Hero is not a class.** The player chooses the protagonist's class at the start of a story, with a first focus and the growth mode.
- **The Speed line is high risk, high reward:** 50 HP. This also brings the HP and Speed hybrid (a Scout who trains HP) down to 75 HP.
- The percentages stay as they are. Hybrids are the more efficient stat lines. Pure classes get unique roles instead of a numbers fix.

## Cooldowns

- **Convention:** the number is how many turns the skill is unavailable after use. Cooldown 0 means usable again next turn. Cooldown 1 means unavailable for 1 turn, so usable every other turn.
- A cooldown only locks that skill. The unit still takes its turn.
- Built in PR #41 (merged 19 December): the engine and the skills registry (version 1.4) store this number.
- Existing skills in the new wording: Flame Cross 1, Firestorm 2, Silencing Shot 2.
- No fixed-number skills. Everything is a fraction of a stat, because of percentage growth.

## Stacking (agreed 18 December)

- **The same ability from two units does not stack.** An ally covered by both gets the higher value. (Director's rule.)
- Take the highest single bonus per stat from Fortify, Sanctuary and Aegis. Sunder halves Defense after that bonus. None of those bonuses increases the strength of a later cast.

## Facing (new, for every unit)

There is no facing menu for ordinary actions. Facing follows what the unit does.

| Situation | Facing |
|---|---|
| Start of battle | Toward the nearest opposing unit |
| After moving | The direction of the last step. The player can choose the route to control it. |
| After an attack or targeted skill, target further along one axis | Along that axis, toward the target |
| After an attack or targeted skill, target exactly diagonal | Keeps its current axis (vertical or horizontal), turned toward the target |
| Does nothing | Unchanged |
| Raise Shield, Hold the Line or Confront | **The player picks the direction.** Tap the button, then one of four arrows around the unit. The current facing is highlighted as the default. |

- A unit has a front (the square ahead and the two front diagonals), two sides, and a rear (the square behind and the two rear diagonals).
- The direction of an attack is the last square it passes through before reaching the target. A shot travels square by square, as the game already traces it, and units in the path take the hit first.
- The Guard line are the only units that choose a facing directly. The chosen direction stays as the unit's facing until it next moves or attacks.
- Route choice on a phone needs a mockup. The Lead's suggestion: the game picks the shortest route and shows an arrow for the resulting facing, and the player can tap the square they want to arrive from.

## End-of-turn choices (agreed 18 December)

Some classes get an extra button beside Wait. These are not abilities and have no cooldown. A unit that attacked this turn cannot use them. Each one asks for a direction.

| Choice | Who | Effect | What the direction sets |
|---|---|---|---|
| Wait | Everyone | Nothing | – |
| Raise Shield | Guard, Guardian, and any unit that started as a Guard | Physical attacks arriving through the front three squares do half damage, melee or ranged. Magic is not reduced. The unit cannot be pushed or displaced. Lasts until its next turn. | The shielded front |
| Hold the Line | Guardian | Everything Raise Shield does. Also, enemy movement ends on the square in front of the Guardian and the two squares directly beside it. Enemies can land there but cannot carry on past. Attacks from the sides are not reduced. | The shielded front and the held squares |
| Confront | Sentinel | Opponents stop on entering any of the four adjacent squares, even after Stealth. They can still act. No damage reduction. Lasts until the next own phase. | Facing only. All four squares are held whichever way it faces. |

- Hold the Line is a separate choice and does not replace Raise Shield, so a Guardian can guard its front and still let enemies slip past when that suits the plan.
- An item or non-attacking skill spends the action but leaves ready Wait stances available to either side, including after moving. Silence, channeling and action restrictions still block them. An ordinary attack or damaging skill closes them even on a miss. Guarded Strike raises its own shield.
- "Next to" means the four squares that share an edge, since movement is four-directional.
- Lead's readings, put to the Director twice and not objected to: Hold the Line stops stealthed units as Confront does. Confront is chosen at the end of the turn in place of Wait and is unavailable after attacking, like the others.

## Starting skills (all agreed)

| Class | Skill | What it does | Cooldown |
|---|---|---|---|
| Fighter | Sweep | Hits the 3 squares across the Fighter's front for 75% of a normal hit each, worked out after armor. Allies in the line are hit too. | 1 |
| Mage | Flame Cross | Instant Fire on a cross of five squares with a staff, four without one. Clip to the board. | 1 |
| Guard | Shield Bash | Hits an adjacent enemy for half a normal hit (worked out after armor) and pushes it 1 square directly away. If a unit or the map edge is behind the target, it takes the damage and stays put. Units with Raise Shield or Hold the Line up cannot be pushed. It is an attack, so the Guard cannot raise its shield that turn. | 1 |
| Acolyte | Mend | Heals one ally at range 1 for the Acolyte's Magic. | 1 |
| Scout | Stealth | Entering uses the action. While stealthed the Scout cannot be targeted, but area attacks still hit it. It lasts one turn. On its next turn the Scout can move through units (stopping only on an empty square) and its next attack deals 50% extra damage on each hit. Shown as a translucent unit with a stealth status icon. | Stance |
| Monk | Recovery | A stance. Entering uses the action and does nothing that turn. Heals a share of maximum HP at the start of each later turn spent in it, and the share halves each turn: 20%, then 10%, then 5% (18, 9, 5 for a 90 HP Monk; 24, 12, 6 at 120 HP). The full 20% returns only after a turn spent out of the stance. Attacking or using an ability or item ends it. Moving does not. Choosing Recovery again while in it does not reset the heal. The heal comes at the start of the turn, so the unit can attack that same turn and re-enter on the next. | Stance |

- The Guard also has Raise Shield as an end-of-turn choice (above).
- Monk identity: leave it alone and it recovers, so don't leave it alone. It has level Attack and Magic. The fading heal was the Director's fix for a stall: at a flat 20% one ordinary attacker (10 a turn) could never kill a Monk sitting in the stance. Played well, Recovery now averages about 10% of maximum HP a turn.
- Sweep at 75% beats a normal attack against two targets. The Lead flagged it as something to watch.

## Promotion

- **First promotion from level 10.** In The Proving Ground the player can choose any one promotion whose level and shown stats are met, or wait. Undo before choosing another. Enemies default to their pure promotion. Choosing a different class trains its two required stats automatically.
- **Promoted growth in The Proving Ground.** After qualifying without tree bonuses, a promoted unit receives each reached step. At 13 and 22 start with 20% of the starting class's level-one stat each time, keeping fractions until final rounding. Pure promotions, including enemies, gain their main stat. Hybrids pick either qualifying stat independently each time and default to their starting class's main stat.
- **Hybrid choices.** Compare the two increases in points, counting 5 HP as one point. Raise the smaller option to at least half the larger one. Round up only to a whole sixtieth of a stat point if necessary. For a Fighter-born Knight the options are 3.8 Attack and 1.9 Defense. A Monk-born Sentinel gets 18 HP or 1.8 Defense. Pure classes use the original 20% unchanged.
- **Knight.** At 16 Retaliate adds 25 percentage points on all hits against each unit that struck the Knight since its last turn ended, including stopped hits. At 19 Shieldbreaker makes a single adjacent sword strike ignoring and then removing Raise Shield, Guarded Strike's shield, Hold the Line, Confront, Fortify and Aegis. Elemental Shield still reacts.
- **Sentinel.** At 16 Hold Fast survives the first lethal hit of the battle at 1 HP, even from an ally or reflected damage. The next blow can finish it. At 19 Pin deals 75% of an adjacent physical strike and blocks voluntary movement through the victim's next turn. Dispel clears Pin. Pushes and stationary actions still work.
- Shieldbreaker and Pin have cooldown 2.
- **Paladin.** At 16 Devotion heals an adjacent wounded ally and can also watch over an adjacent downed ally when the Paladin finishes. Use half the Paladin's own Resistance as a percentage of each target's maximum HP. Round the resulting HP half up with a minimum of 1. The heal goes to the lowest HP share, then the lowest current HP. Vigil goes to the lowest down count. Break remaining ties up, down, left, right. A surviving vigil revives at the next own phase start and restores one down count up to 3. The count still ticks. Separation, an earlier revival or the Paladin falling breaks the vigil.
- At 19 Judgment Strike spends the entire store as power for one non-elemental magic hit against Resistance. It needs at least 1 stored. Sword contact is melee at range 1 and staff contact is ranged at range 2. Cooldown 1. Against Resistance 14, stores of 41, 62 and 83 deal 27, 48 and 69.
- Each HP restored by Mend or Devotion (including a vigil revival) adds one to the store. Items give no credit. Each point of damage prevented by the Paladin's own Raise Shield or its Aegis on either covered unit also adds one. Compare each protection separately with the same hit without it.
- Cap each gain at current Defense plus Resistance, including the best active bonus per stat and Sunder. A level-20 Guard-born Paladin with 25 Defense and 16 Resistance can store 41, or 83 while its +21 Aegis applies. Keep everything already stored when the cap drops. Only using Judgment Strike (even if stopped) or falling empties it.
- **Battlemage, level 16.** Arcane Edge alternates spells and weapon hits. Sword or staff attacks and Sweep prime the next spell. Lightning Bolt, Flame Cross and Spellstrike Fire prime the next weapon hit. Sword Spellstrike does both. Read both marks before the action and set new ones only after it resolves, even if stopped. A mark adds 25 percentage points to every hit of that kind, including friendly fire, and waits until used or the caster falls.
- **Battlemage, level 19.** Lightning Bolt sends Lightning through three squares in one cardinal direction with either weapon. Cooldown 1. It uses the spell mark of Arcane Edge.
- **Trickster, level 16.** Chill Step adds one chill per pass through a standing enemy, including a hidden one. After Ice Illusion or on emerging from Stealth, a drawn route spends Move on every step, including the return path. Two passes through one enemy can leave it Frostbound. Held squares still stop movement.
- **Trickster, level 19.** Frost Shards uses the Archmage's countdown and has cooldown 2. Aim at a unit or tile within 4 with a staff or an orthogonal neighbour otherwise. The centre and two diagonals beyond it take 75% of a normal magic hit and gain one chill each, including allies. The direction stays fixed at cast time.
- **Sage.** Purify at 16 links healing and dispelling. Cleansing Fire at 19 burns enemies and cleanses allies.
- **Summoner.** Tether at 16 heals the owner. At 19 Fire learns Detonate, Ice learns Frost Nova, Lightning learns Chain Lightning and Earth learns Bastion.
- **Runeknight.** Rune Mastery at 16 and Stone Wall at 19.
- **Templar.** Spell Ward at 16 and Condemn at 19.
- **Berserker.** Bloodrage at 16 and Bloodthirst at 19.
- **Warden.** Wellspring at 16 and Sacrifice at 19.
- **Chronomancer.** Quickening at 16 and Time Slip at 19.
- **Ranger.** Steady Aim at 16 and Piercing Shot at 19.
- Level 25 stays locked.
- **Hybrids cross over.** A pair of stats gives the same promoted class whichever starter the unit began as (15 possible pairs). A unit keeps the skills from its starter tree and gains the promoted class's tree. Hybrids are balanced classes with modest abilities.
- The Director wants to design all of the promoted classes.

### Pure tree steps for Slayer, Assassin and Juggernaut

These steps apply in The Proving Ground. Both sides gain the promotion skill at 10, automatic stat increases at 13 and 22, the passive at 16 and the second skill at 19. All three active skills have cooldown 2 and commit on confirmation.

| Class | 16 | 19 |
|---|---|---|
| Slayer | **Executioner** adds 25% against enemies strictly below half HP. Check again on each hit, including a follow-up and each enemy in a skill. | **Whirlwind** jumps up to two squares or stays put. Sword strikes eight neighbours at 75%, axe strikes four orthogonal neighbours at 100%, lance adds the four two-square cardinal targets to the sword shape at 50%. Each unit takes one physical hit, allies included. No Sunder or mounted bonus. Each covered rubble square loses one stack. |
| Assassin | **Vanish** gives ordinary Stealth immediately on downing an enemy, once per turn, without touching the Stealth cooldown. Dispel and Keen Eyes can reveal it. | **Blink Strike** targets an enemy within two. Appear on a free orthogonal neighbour facing the target. The rear square needs a cast from one square away. Use the normal attack including Backstab, Stealth and Speed. A kill can trigger Vanish. |
| Juggernaut | **Composure** restores 10% of maximum HP, rounded half up and capped, at the start of a turn after taking no attack or skill damage since the previous start. Friendly fire and shield answers count. Bleed ticks first and HP costs also leave Composure available. Healing clears Bleed. | **Bull Rush** spends movement and action and ends Recovery. Aim one to three squares straight ahead. Read HP once and use Body Slam rounding and minimum damage with 10% HP for each side shove and 25% for the final push. Each collision hits once, allies included. |

Whirlwind and Blink Strike preserve any unused move and jump over obstacles and held squares. Whirlwind can spin in place even when movement is disabled. Bull Rush stops before rubble, a downed unit, a held square or a unit it cannot clear. A blocked side shove still deals its hit and prevents the finish. The finish uses Shield Bash push rules.

### Pure tree steps for Archmage, Guardian and Priest

In The Proving Ground these three classes also gain their passive at 16 and an action with cooldown 2 at 19. This applies to both sides.

- **Archmage.** Focus counts standing units at impact. For square targets, each enemy adds 10% after Resistance to every Flame Cross or Firestorm hit, including friendly fire. A Firestorm following a unit deals double damage if that unit is the only one hit, otherwise it gets no bonus. Creatures, beasts and free horses count. Illusions and rubble do not. Hex strips an enemy's helpful effects within four squares and halves Resistance until the Archmage's next turn, rounding half up. Spell Ward blocks the reduction only.
- **Guardian.** Stalwart blocks pushes, shoves and throws while allowing the hit, and halves follow-up damage rounded half up. A blocked side shove ends Bull Rush. Challenge affects enemies within two squares at cast time. Until the Guardian's next turn or its fall, those enemies may attack only the Guardian or start damaging areas that include it. Movement, waiting, healing and support remain available.
- **Priest.** Blessing extends Mend to three squares, even across units and rubble. Prayer always starts at four. When it lands, every standing unit within two squares of the Priest, enemies included, recovers up to the Priest's Magic in HP and loses all harmful effects. Prayer can cleanse a full-health unit but cannot revive one.

### The six pure classes

| From | Becomes | Gains | Status |
|---|---|---|---|
| Fighter | Slayer | Can equip a sword, axe or lance. Abilities follow the weapon. Sword: Sweep. Axe: **Sunder**, a strike that cuts the target's Defense by 50% until the start of the Slayer's next turn, cooldown 1. The cut helps allies who attack after the Slayer and not the Slayer's own next hit, which keeps Attack against Defense even in a duel. | Agreed |
| Guard | Guardian | (1) **Hold the Line** as a third end-of-turn choice (above). (2) **Fortify** takes the Guardian's action. For the whole turn the Guardian and its adjacent allies gain Defense equal to 50% of the Guardian's current Defense. It adds to each unit's own Defense. Magic is unaffected. Cooldown 1. The Guardian can still end the turn with Raise Shield or Hold the Line. Two Guardians do not stack. | Agreed |
| Scout | Assassin | **Backstab**, a passive: an attack arriving through one of the target's three rear squares deals 50% extra damage. It adds to the stealth bonus and does not multiply, so a stealth strike from behind is +100%. | Agreed |
| Mage | Archmage | **Firestorm**: takes the action and marks an area with a countdown. The count starts at 4, 3 or 2 depending on Speed. It starts ticking after the casting phase. Each opposing unit that finishes takes one off, then the caster’s side does the same. Firestorm lands at zero or when the caster ends its next turn, whichever comes first. Hits every square within 2 of the centre (13 squares) for 150% of a normal magic hit, worked out after Resistance. Can be aimed at a square or at a unit, and one aimed at a unit follows it. Friendly fire applies. Cooldown 2. Silence interrupts it. With few enemies left, ending the caster’s turn first brings the spell down immediately. | Agreed |
| Acolyte | Priest | **Sanctuary**, the mirror of Fortify: takes the Priest's action. For the whole turn the Priest and its adjacent allies gain Resistance equal to 50% of the Priest's current Resistance. Physical attacks are unaffected. Cooldown 1. No silence immunity. Casting it means not casting Mend that turn. | Agreed |
| Monk | Juggernaut | **Body Slam**: an adjacent physical attack whose strength is 20% of the Juggernaut's current HP, reduced by the target's Defense like any other hit. Cooldown 1. At full health (120 HP, value 24) it deals 18 to a 6-Defense unit and 12 to a 12-Defense Guardian. Below 80 HP it is weaker than a normal attack. Iron stance was dropped as too passive. | Agreed |

Numbers at level 1 values:

- **Fortify** (12 Defense, bonus +6): an ordinary 16-Attack unit deals 4 to a protected 6-Defense ally in place of 10. A 22-Attack Fighter deals 10 in place of 16.
- **Axe strike** against a Guardian with 12 Defense (cut to 6): a 22-Attack Slayer's hit goes from 10 to 16, and a Speed-trained Scout's two hits go from 8 to 20. Against an ordinary 6-Defense unit: 16 to 19, and 20 to 26.
- The Lead's reading, not confirmed: the axe strike itself deals a normal hit, and the cut applies to hits that come after it.

Rejected along the way: a push on the axe (it moved to Shield Bash), and two earlier Guardian abilities (redirecting hits to the Guardian, then lending its Defense in place of the ally's own).

### Hybrids designed so far

| Pair | Name | Gains | Status |
|---|---|---|---|
| Attack + Defense | Knight | **Guarded Strike** makes one adjacent sword hit, then raises a shield toward the target and ends the turn. Cooldown 1. | Level 10. Fighter needs Attack 33 and Defense 11. Guard needs Defense 16 and Attack 28. |
| HP + Defense | Sentinel | **Confront** is a Wait choice. Opponents starting beside the Sentinel may leave. Pushes do not trigger it. | Level 10. Guard needs Defense 16 and HP 105. Monk needs HP 155 and Defense 11. |
| Defense + Resistance | Paladin | **Aegis** protects the caster and optionally one adjacent ally. | Level 10. Guard needs Defense 16 and Resistance 11. Acolyte needs Resistance 16 and Defense 11. |
| Magic + Defense | Runeknight | **Elemental Shield** answers the first applicable hit from any direction. | Level 10. Mage needs Magic 33 and Defense 11. Guard needs Defense 16 and Magic 28. |
| Attack + Magic | Battlemage | **Spellstrike** hits a line with Fire. A sword adds a charge and one physical hit. | Level 10. Fighter needs Attack 33 and Magic 28. Mage needs Magic 33 and Attack 28. |
| Speed + Magic | Trickster | **Ice Illusion** leaves a decoy and ices the next ordinary attack. | Level 10. Scout needs Speed 16 and Magic 28. Mage needs Magic 33 and Speed 11. |
| Magic + Resistance | Sage | **Dispel** clears harmful effects on allies, helpful effects on enemies and ice illusions. | Level 10. Mage needs Magic 33 and Resistance 11. Acolyte needs Resistance 16 and Magic 28. |
| Attack + Resistance | Templar | **Smite** strikes along a direction and Silences. | Level 10. Fighter needs Attack 33 and Resistance 11. Acolyte needs Resistance 16 and Attack 28. |
| Resistance + HP | Warden | **Lifelink** shares damage with one ally. | Level 10. Acolyte needs Resistance 16 and HP 88. Monk needs HP 155 and Resistance 11. |
| Speed + HP | Beastmaster | **Companion** brings a Wolf, Boar, Bear, Hawk, Spider or rideable Horse that shares its skills. | Level 10. Scout needs Speed 16 and HP 88. Monk needs HP 155 and Speed 11. |
| Speed + Defense | Outrider | **Charge** depends on the equipped set. | Level 10. Scout needs Speed 16 and Defense 11. Guard needs Defense 16 and Speed 11. |
| Attack + Speed | Ranger | **Charged Shot** requires a bow. | Level 10. Fighter needs Attack 33 and Speed 11. Scout needs Speed 16 and Attack 28. |
| Speed + Resistance | Chronomancer | **Haste** grants a quarter of the caster’s Speed. | Level 10. Scout needs Speed 16 and Resistance 11. Acolyte needs Resistance 16 and Speed 11. |
| Attack + HP | Berserker | **Reckless Strike** spends HP for extra damage and a possible second action. | Level 10. Fighter needs Attack 33 and HP 105. Monk needs HP 155 and Attack 28. |
| Magic + HP | Summoner | **Summon** spends half maximum HP to bind a Fire, Ice, Lightning or Earth creature. | Level 10. Mage needs Magic 33 and HP 88. Monk needs HP 155 and Magic 28. |

Variants follow the same requirements. The two-stat focus for a pair meets both thresholds at level 10. Promotion itself keeps growth and starting skills but sets the weapon list and base Move. Reached stat steps apply separately. A Fighter learns Sweep and Volley, a Monk keeps Recovery, an Acolyte keeps Mend, a Mage keeps Flame Cross and only a Guard keeps Shield Bash and the Raise Shield choice. Expiring a shield or Confront never skips Recovery or a Stealth reveal.

Aegis and Elemental Shield use the action with cooldown 1. A Guard starter may still finish with Raise Shield.

- Aegis grants both Defense and Resistance until the caster’s next turn. Use half the sum of the caster’s own Defense and Resistance, rounded halves up. At level 10, 16 and 11 give +14 to each.

### Beastmaster

A Scout chooses daggers or bow and keeps Stealth. A Monk keeps fists and Recovery. Both choose Speed or HP separately at levels 13 and 22. The Horse starts under its rider. Other beasts start beside their owner. Each can move and act once in their shared turn. The pair contributes just the owner's Speed for initiative and one turn for countdowns. There is no leash or HP cost.

| Beast | HP | Attack | Defense | Magic | Resistance | Speed | Move | Range |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Wolf | 40 | 17 | 5 | 0 | 5 | 9 | 5 | 1 |
| Boar | 70 | 18 | 7 | 0 | 4 | 6 | 4 | 1 |
| Spider | 45 | 15 | 5 | 0 | 5 | 8 | 4 | 1 |
| Bear | 90 | 19 | 8 | 0 | 5 | 4 | 3 | 1 |
| Hawk | 30 | 12 | 4 | 0 | 6 | 10 | 6 | 1 |
| Horse | 30 | 14 | 6 | 0 | 6 | 8 | 5 | 1 |

Wild encounters use the same stats and skills for every kind except Horse. Wild enemies each have their own turn and count for victory. Apply the difficulty level adjustment first, grow the stats, then multiply a leader’s HP by 1.5 and round halves up. Tamer applies. The remaining rules in this section describe companions.

These are level-1 stats. Each growing stat gains 1/15 of its starting value per level without focus. Fighting beasts use physical attacks with Speed-based second hits. Enemies target them normally. They can take friendly fire, receive healing and statuses, go down, revive or die. They cost no party or formation slot and do not affect victory, defeat or gold loss.

A standing fighting beast shares every unlocked skill with its owner. Each keeps separate cooldowns and guard state. A fall suspends the owner's borrowed skills until revival.

- **Wolf.** Rend adds one Bleed stack per damaging ordinary hit, up to three. The Wolf always applies Rend. Its owner needs daggers or fists for Bleed. Pounce spends the action to jump over an adjacent unit or rubble to a free square in a straight line. Ignore held squares. Strike one adjacent enemy from the landing square for +25% once. Cooldown 1. A normal move remains available if unused.
- **Boar.** At half HP or less, Fury adds 30% to the holder’s damage, additive with other bonuses. Gore spends move and action, stops before the first enemy within three straight squares and hits once at ordinary strength. It pushes a surviving target one square if legal. Charge’s path, movement limits and blocked push apply. Cooldown 2.
- **Spider.** Lurk starts both holders in Stealth, subject to the normal reveal rules including Keen Eyes. Web spends the action to pin one visible enemy within three through its next turn without damage. Ice rune and Spell Ward can block it. Cooldown 2.
- **Bear.** Thick Hide halves the first damaging hit of an attack or skill each round, rounding halves up. It refreshes at the start of the holder's side's turn. Bleed and HP costs leave it intact. Maul uses Pin's 75% strike, movement restriction through the target's next turn, counters and cooldown 2.
- **Hawk.** Only the Hawk flies. Units, rubble, held squares and illusions do not interrupt flight. It needs a free landing square and still obeys movement statuses. Keen Eyes ends enemy Stealth within three squares of either holder during movement, on hiding and at either phase start. Dive deals one ordinary physical hit within three squares over obstacles, using the holder's stats. It spends the action and leaves movement available. Cooldown 1.
- **Horse.** Start mounted. Fleet gives the Horse Move 6 and adds 1 Move to the Beastmaster on foot before chill. The mounted bonus replaces Fleet while riding. Kick delivers one ordinary physical hit to an adjacent enemy and applies the Shield Bash push, including throwing a rider off on a successful push. It spends the action, keeps a rider mounted and has cooldown 1 for each holder independently.

The level-13 and level-22 steps use the rank before a Story mode shift.

| Kind | 13 | 22 |
| --- | --- | --- |
| Wolf | Pack Tactics adds 20% to hits beside a standing ally with the same skill. One neighbour is enough, including the owner. | Howl grants the other allied beasts and Beastmasters within two squares Haste equal to a quarter of the user's exact Speed until its next turn. Cooldown 3. |
| Boar | Thick Skull blocks pins and pushes. | Rampage extends Gore through the first target like a lance. A second enemy directly behind takes a half-strength hit before the push. Dazzled limits the line. |
| Hawk | Harry adds Silence to Dive through the target's next turn, subject to Spell Ward and the Lightning rune. | Stoop extends Dive to five squares with 25% extra damage from four or five. |
| Spider | Venom renews Weakened through the victim's next turn. Hits and damaging skills deal 20% less. Normal harmful-effect removal and ward rules apply. | Brood once per holder places up to two Spiderlings on free neighbours in normal summon order. Each has 40% of summoner max HP and Attack rounded to whole points, other Spider stats at its level, Lurk and Web. |
| Bear | Roar uses Challenge within two squares with cooldown 3. | Unstoppable uses Hold Fast once per holder. |

The enemy prefers a useful Howl with at least one recipient, Brood with room and an opponent within four, or Roar with at least two foes or one threatening a lower-HP ally in ordinary attack range.

A free Beastmaster's Horse moves and acts in its owner's group and has ordinary target priority. A ride spends only the rider's movement. After dismounting and separating, the Horse can still use its own remaining move and action. It can be mounted after acting. Mount costs the Beastmaster's action. A standing Horse shares Fleet and Kick even while ridden. Both skills return on revival. Only a Beastmaster who chose Horse can ride.

At level 16 **Tamer** adds 50% to the Beastmaster's damage against beasts, summoned creatures, Summoners in creature form and riderless horses. This adds to other damage bonuses. The companion gets no bonus.

At level 19 **Lifeshare** spends 20% of the owner's maximum HP rounded up. The owner must have more HP than the cost. Heal the owner's injured beast within three squares by the amount paid, capped at maximum HP, or revive it for that amount. Healing clears Bleed. Horses qualify too. Dead and full-HP beasts are ineligible. Cooldown 2.

### Outrider

The Outrider starts mounted. Both origins start with a sword and shield and can switch to a lance and shield. Move is 4 on foot and 5 mounted. Scout retains Stealth. Only Guard has Shield Bash and Raise Shield, which require a shield. Speed and Defense use the usual hybrid choices at 13 and 22.

**Horse.** All horses grow from the same level-1 Horse row above, including their own Speed for second hits. Ownership fixes the horse's role even when someone else mounts it. An Outrider's horse uses Speed only to defend against second hits. It has no turn, attack, skills or inventory. It contributes nothing to party limits, opening order, countdowns, outcomes or defeat costs. A free horse blocks enemy movement and lets allies pass. Both sides can hit it, and it can receive healing and statuses. Enemies attack an Outrider's horse only when no other player unit is in reach. A downed horse can be revived. Its death leaves its owner on foot for the rest of battle.

**Riding.** Add 1 Move before chill and movement stops. Mounted daggers reach 2 instead of 1. A lance thrust gets +50% against a mounted target. Attacks, Charge, Ride Through, Kick, Shield Bash, Raise Shield, items and Wait keep the rider mounted. Stealth, spells and other stances dismount in place. While the two share a tile, only the rider can be hit, even while downed. A successful push separates them and leaves the horse behind. A blocked push leaves them mounted.

Before acting, dismount for free in place or leave the horse on a free square of the ridden route. The whole path must fit mounted Move and the suffix must fit foot Move. The rider can finish a foot move on a free allied horse, including a different rider’s horse. Mounting adds 1 to the movement budget, with all steps already taken still deducted. It spends the action unless the rider has Horsemanship.

**Horsemanship** at level 16 makes Mount free too. After Stealth, a rider still on the horse’s square with an open turn can remount. This leaves Stealth’s action spent.

**Charge** spends the action and remaining move, with cooldown 1 and no Undo. Pick a straight direction with a standing enemy within remaining mounted Move plus 1, or within 2 on foot. Every intervening square must be free, unheld by enemies and clear of rubble. Stop just before the first enemy and strike once at +50%. There are no Speed follow-ups.

- A lance strikes the next unit immediately behind for the same multiplier, even an ally.
- A sword pushes the surviving target one square by Shield Bash rules.

Blinded allows directional Charge. Dazzled shortens the line to one square. Each hit is physical. Ice Shield answers each physical hit on its bearer, Flame Shield answers nearby hits and Lightning Shield answers distant hits. Judge the main strike and lance follow-through from the stop.

**Ride Through** at level 19 spends the action and remaining move, with cooldown 2 and no Undo. Pick a free square in a straight line beyond at least one standing enemy. Stay within remaining Move and, on foot, within 2 squares. Allies can be crossed safely. Downed units and rubble block the path. A held square can be the stop, but the rider cannot pass it. Enemy illusions apply chill along the route and can shorten it.

Each enemy crossed takes one physical hit at 75%, in travel order, with no Speed follow-up, push, extra lance target or thrown dagger. From the preceding square each strike is near, so Flame and Ice Shields answer and Lightning Shield stays up. A lethal answer leaves the rider on the last free square reached, starting with the departure square. Blinded permits the square aim. Dazzled limits it to an adjacent square, too short to cross an enemy and stop.

### Ranger

Both origins use only the bow, with Move 3. A Fighter keeps Volley and a Scout keeps Stealth. Volley is available to bow Fighters from level 1. It hits the five-square cross within range 4 at 50%, including allies, once each. It chips rubble and has cooldown 2.

**Charged Shot** locks a unit or square within five. At release the first standing unit on the path takes +25%, including a Speed follow-up if earned. Rubble stops the arrow and loses a stack. A lock beyond five is lost. The countdown, vulnerability, Silence interruption and cooldown 1 still apply.

**Steady Aim** at 16 adds 25%, then 50%, then 75% to every hit of ordinary attacks, Volley, Charged Shot and Piercing Shot on consecutive stationary attack turns. Add other bonuses, including Stealth. Moving before the attack gives zero that turn. Moving even after attacking or skipping the attack restarts at 25% next turn. Pushes do not count. Undo restores aim and falling clears it. A charge scores the cast turn and locks its bonus. Waiting for release without moving holds the chain.

**Piercing Shot** at 19 has range 4 and cooldown 2. Before each ordinary hit, including a Speed follow-up, cut Defense by 25% of its full value, up to 50%. Apply bonuses first, then the larger of Sunder and Pierced. The quarter minimum remains. A ward can block a cut. This cleansable harmful effect benefits allies until the Ranger’s next side turn.

The sword and dagger forms of Charged Shot and Volley, Open Wound and thrown-dagger Charge were built through main commit `57cea64` and set aside for a later Assassin branch.

**Bleed** persists up to three stacks. At phase start, before regeneration, lose 5% of max HP rounded up separately per stack. Hold Fast can save the unit from this loss. Hit reactions, mitigation and Lifelink do not apply. Any restored HP, revival or harmful-effect cleanse clears all stacks. Spell Ward blocks one application, runes allow it and Condemn counts each stack.

### Warden

**Lifelink** links one other standing ally within two squares until the Warden’s next phase. The Warden takes half of each hit on that ally, rounded down after protection, and the ally takes the rest. This includes friendly damage. The share bypasses the Warden’s protection and triggers no hit effects. Direct attacks and skills on the Warden restore half its actual HP loss to the ally, rounded down. Shared damage and HP costs never generate this heal. Falling breaks the link immediately. A new link replaces a previous link on either endpoint in the same role. Dispel can clear it from the recipient. Cooldown 1.

**Wellspring** at 16 heals a standing Warden at phase start. Half its current Resistance, including protection about to expire, is the percentage of maximum HP restored. Round HP half up, with a minimum of one and a ceiling of full HP.

**Sacrifice** at 19 spends 20% of maximum HP rounded up, leaving at least one HP. Each standing ally one square up, down, left or right heals that much up to full. The Warden and those allies lose all harmful effects. It works even when the Warden is alone. Cooldown 2.

### Chronomancer

Both origins carry a staff and have Move 4.

**Haste** gives another standing ally within two squares a quarter of the caster’s current exact Speed until the Chronomancer’s next turn. Only the largest bonus applies. Use it for both sides of a second-hit comparison and when starting countdowns. Dispel can remove it. Cooldown 1.

**Quickening** at 16 gives every other standing ally orthogonally adjacent at phase start one extra Move that phase. Check the opening formation too. Do not stack it. Apply it after gear and before chill. Pin and immobilising chill still prevent movement.

**Time Slip** at 19 reduces each running cooldown on another standing ally within three squares by one. A value of one or less becomes ready immediately. Release any pending unit-counted spell on that ally through the usual landing rules, including friendly damage. The target must have a cooldown or a pending countdown. Cooldown 2. These four active skills each commit the unit’s action.

### Templar

Either origin can choose sword (Move 4) or staff (Move 3). At level 10, Smite takes the action with cooldown 2. Pick a direction. A straight line covers two squares and a diagonal covers one. Sword hits each standing unit in order for one physical strike and removes one stack at the first rubble. Staff hits only the first standing unit for one magic strike and stops at rubble without breaking it. Allies count. Each surviving target is Silenced through its next turn, interrupting a channel unless protected. Dazzled reduces either line to one orthogonal square. Blinded still allows direction selection. Flame answers nearby hits including diagonals, Lightning answers the second square, and Ice answers only the sword.

At 16, Spell Ward starts ready and refills at the start of each friendly phase. The first damaging magic skill deals half damage, rounded half up, or the first harmful effect is blocked. A spell carrying both spends one ward for both protections. Friendly sources count. Ordinary magic attacks bypass the damage reduction, but an attached harmful effect can spend the ward. Existing effects remain.

At 19, Condemn uses the equipped weapon’s damage type and range. Each harmful effect adds 50% to the hit after defenses, up to three effects. Each chill stack counts separately. The effects remain. Cooldown 2. Neither strike gains a Speed follow-up.

### Berserker

A Fighter keeps sword and Sweep with Move 4. A Monk keeps fists and Recovery with Move 4. At 10, Reckless Strike hits one adjacent enemy once at +50% damage and costs 25% of max HP rounded up. The strike lands even if the cost downs its user. Payment bypasses damage reactions. Downing an enemy while surviving restores full Move and permits just one more Reckless Strike at 50% max HP rounded up, or Wait. No third strike and no cooldown.

At 16, Bloodrage adds one point of damage percentage per whole percent of max HP missing, capped at +50%. Check HP before each strike’s payment. The increase adds to other bonuses, so a half-health Reckless Strike deals double damage. It also applies to ordinary hits, Sweep and Bloodthirst.

At 19, Bloodthirst makes one ordinary adjacent strike and restores half the HP actually taken, rounded down and capped at maximum HP. This is self-recovery and gives no healing credit. Cooldown 2. All four active skills of these two classes commit on confirmation.

### Runeknight

Both origins carry a shield and choose Sword (Move 3) or Staff (Move 2). At level 10 Elemental Shield raises Flame. At 16 Rune Mastery adds Ice and Lightning. Each shield covers all sides until the first hit it answers or the start of the next friendly phase. The eight surrounding squares are near, including diagonals. Judge distance at impact from the attacking body. Use the caster’s position at release for countdowns and the creature’s position for its attacks. Spellstrike uses the charge origin for Fire and the landing square for the sword.

| Shield | Answers | Additional effect |
| --- | --- | --- |
| Flame | Any near hit | Fire can Melt and Blind |
| Ice | Physical hits at any distance | One chill stack and the usual Ice extension of Dazzled |
| Lightning | Any far hit | Dazzles and can Conduct |

The incoming hit lands. An answer spends the shield and deals one ordinary magic hit of its element back to the attacker, even if the defender falls. A return cannot trigger another answer. Immunity to the return still spends the shield. Shield chill and Dazzled apply immediately and last through the first turn the attacker begins afterwards.

Open hits, immune incoming hits and non-damaging effects leave the shield up. Each strike of a double is separate. Iced daggers and imbued swords count as one physical hit per strike. Judgment Strike is magic on either weapon. While raised, a shield halves matching elemental damage, including on the answering hit, rounded half up with a minimum of 1. On a physical weapon only the matching added part is halved. Raise Shield remains independent.

An unused shield imbues the next ordinary attack. A new imbue replaces the old one. Skills never benefit or spend it. Swords add a full magic hit per strike, scaling a second addition by Speed. Staff hits take the element directly. Either weapon’s elemental part adds 50 percentage points for Fire, one chill per Ice hit or Dazzled for Lightning. Against elemental immunity the sword’s physical damage still lands. Iced daggers continue to add no chill.

Rune Mastery starts on Fire. Fire adds a quarter of Magic to Defense, rounded half up before defensive bonuses and Sunder. Ice blocks new movement disables (all chill levels and Pin). Lightning blocks new action disables (Silence and Blind). Dazzled can land on either. Neither stops Hold the Line or Confront. None grants nothing. Switching never cures an existing effect. Casting sets the matching rune. Otherwise the unit can choose one when finishing its turn.

### Summoner

The owner can have up to two creatures, each of a different element. Creature form uses one place. Each costs an action and half maximum HP, rounded half up, and must leave at least 1 HP. No cooldown. A level 10 Mage with Magic and HP focus pays 44 of 88 HP. A Monk pays 79 of 158. The new body starts at that price in HP and can move and attack immediately. Against Resistance 10 the two examples deal 23 and 18 damage respectively.

Creatures copy the owner’s own Defense and Resistance before temporary bonuses or cuts, plus Speed and equipped Move. Effects applied to a creature afterwards work normally. Their single-target ranged attacks use the owner’s current Magic at range 2, with ordinary second hits. Fire Melts, Ice adds no stacks, Lightning Conducts without applying Dazzled and Earth adds no status or rubble on ordinary attacks. They can be healed. Each can move and take one action within the shared turn. The group counts once for countdown spells. A creature must finish its move within three steps of its owner. Check for separation only at group completion, allowing time to recover after a push or a Summoner move.

A creature can spend its action on a spell with no cooldown. For Flare, Ice Spike, Arc and Rockfall the owner pays 10% of maximum HP, rounded half up, and must have more than that amount. Payment happens before friendly fire. The creature uses its own ability to act and the owner’s current Magic. All four spells hit allies, skip the caster and count as magic from the acting body.

- Flare hits the four orthogonal neighbours for full magic damage and Melts chill.
- Arc uses the same Lightning line as Lightning Bolt.
- Rockfall deals half magic damage across the row of three immediately ahead and builds rubble on empty tiles. The Summoner owns the rubble.
- Ice Spike hits one square ahead and both squares one step farther and one to either side. It deals 75% of each normal magic hit, rounded half up. Each landed hit adds one chill stack unless the target resists chill.

At level 16, Tether restores 5% of maximum HP for each living bound creature, including the owner’s own creature form. At the start of the owner’s phase, count them together, round half up once and cap at maximum HP before Recovery heals. Silence has no effect. A downed owner receives nothing.

At level 19 each creature and its matching form gain a second spell. These use the same action and payment rules at 20% of the owner's maximum HP.

- Detonate immediately deals a full Fire magic hit to every other standing unit within two orthogonal steps, including allies and the owner. Melt applies. Then the caster vanishes, freeing its slot. A caster in creature form goes down and loses its companion.
- Chain Lightning travels up to four squares in one cardinal direction, or one square while Dazzled. Resolve each standing unit on the line from nearest to farthest, then its occupied left and right neighbours before continuing. Each unit takes one 75% Lightning hit, including allies and the owner. Each damaged unit becomes Dazzled. Conduct follows strike order.
- Frost Nova adds two chill stacks to every standing enemy on the eight surrounding tiles, capped at three. It deals no damage and leaves allies alone.
- Bastion draws three sides of a 5-by-3 rectangle directly ahead. The five far squares and two more on each side form the wall. The six squares inside stay open toward the caster. Drop off-board squares and require at least one wall square. Each standing unit on the wall, friend or foe, takes half a magic hit from the Summoner, rounded half up. Earth creatures and Earth forms are immune. Downed squares stay untouched. Empty squares lose any illusion and gain one stack of rubble owned by the Summoner, up to three stacks.

At or below the summon price, the Summoner can spend its action to take an unused element’s form for free, even if surrounded. This occupies one of the two creature slots. The owner remains a party member with the same HP, stats, statuses, down count and leash. It gains the creature’s attack and spells, paying from its own HP. Allies may heal it. It cannot use items. Dispel leaves the form intact. Leaving voluntarily or reaching zero HP applies normal downed rules and dismisses any companion. Revival restores the original Summoner.

At zero HP, on losing the owner or on failing the leash check, the creature vanishes without a refund. Revival restores only the owner. Creatures have no party slot or gold cost and cannot keep an eliminated side in battle.

### Sage and Dispel

Both origins keep a staff and their starting skill. Dispel spends the action with cooldown 1. Aim at a square up to three steps away, including the caster’s square. It can reveal a hidden enemy. An ally loses Silence, Sunder, Pinned, Dazzled, Blinded and all chill. An enemy loses Fortify, Sanctuary, Aegis, Elemental Shield, weapon imbue, an iced weapon and Stealth, including its follow-up benefits. Remove any ice illusion there as well, regardless of side or occupancy.

At 16, Purify lets Dispel restore half the Sage’s Magic to another standing ally, rounded half up and capped at maximum HP. A hurt ally can be targeted even without an effect to remove. The Sage can clear its own square without healing itself. Mend and healing items also remove harmful effects from the recipient, including a Sage using an item on itself. Revival is unchanged.

At 19, Cleansing Fire uses Firestorm’s unit countdown and targeting, with cooldown 2. Aim within four steps with a staff or at an adjacent tile without one. In the 3 by 3 square centred on the aim, each standing enemy takes a normal Fire magic hit before losing helpful effects. Melt and Elemental Shield apply first. Each standing ally including the caster loses harmful effects. Purify heals the other allies. Remove either side’s ice illusions and skip downed units. Flame Cross retains friendly fire.

Dispel has no impact damage or retaliation. It leaves stances, channels, cooldowns, down counts and base stats alone. A freed ally can immediately use whatever movement and actions it had left.

### Trickster, chill and Melt

A Scout starts with daggers and keeps Stealth with either weapon. Its first attack after hiding gets the usual bonus even with an iced staff. A Mage starts with a staff and keeps Flame Cross with either weapon. Either can switch weapons on Prepare.

Ice Illusion has cooldown 1. Cast it before spending the action, even after walking. It leaves a visible floor mark. The Trickster can use its remaining Move once, passing through opponents but respecting Hold the Line and Confront, and make one ordinary attack in either order. The mark expires on a hit to the square, the caster falling or the start of its next turn. Opponents walking in gain a stack and can always stop there if vacant. Further steps must fit within the reduced allowance for the whole path.

An allied Trickster on the mark ices its next ordinary attack until the start of its next turn. Iced daggers add half a normal magic hit to the first strike, including the quarter floor before halving. On the second strike, multiply Magic minus Resistance by the exact Speed strength, round halves up with no minimum, then halve. Round halves up again on both strikes and omit any zero magic part. Apply Stealth after rounding. Raise Shield halves only the physical part. At level 10 against Defense 17 and Resistance 10, 9 physical + 9 magic followed by 6 physical + 6 magic totals 30. Against Defense 10 the same attack deals 16 + 9 then 10 + 6 for 41. An iced staff adds one chill per landed hit. Elemental shields judge daggers as physical and a staff as magic.

| Stacks | Status | Limit | Fire damage |
|---|---|---|---|
| 1 | Chilled | Half Move rounded down, minimum 1 | 150% |
| 2 | Frostbound | Cannot move | 200% |
| 3 | Frozen | Cannot move or act | 250% |

Stacks cap at three. They clear on falling or completing the unit's turn. Skipped turns count at phase end, including for pending spells. Melt consumes all stacks on the first Fire hit that lands, including friendly fire, a weapon imbue or Elemental Shield retaliation. A stopped hit leaves them intact.

## Weapons

Fighters choose sword or bow and Scouts choose daggers or bow from level 1, including variants. Stealth works with a bow. Only Rangers and Scout-born Beastmasters have bows after promotion. Bows reach one target at distance 1–4. Staff reach is two. Swords, axes, daggers on foot and fists reach one.

Monk and Juggernaut have base Move 3. Outrider and Chronomancer have 5. All other classes have 4. Daggers add 1. Bow, staff and shield each subtract 1. Apply the mount bonus before chill and movement stops. Both Tricksters move 5 with daggers and 3 with staff. Fist hybrids move 4.

Sweep and Guarded Strike need a sword, Sunder an axe and Backstab daggers. Shield Bash, Raise Shield, Hold the Line and Elemental Shield need a shield. Volley, Charged Shot and Piercing Shot require a bow. With a staff, Flame Cross reaches range 4. Without one, aim at an adjacent orthogonal square. Hit the centre and the squares beyond and beside it, excluding the caster. Friendly fire and ranged spell protection still apply.

A Battlemage starts with the weapon of its original class and can choose a sword or staff on Prepare. Only a Fighter starter knows Sweep and it needs a sword. Only a Mage starter knows Flame Cross and either weapon allows it. The weapon sets the ordinary attack type and reach.

Spellstrike costs one action and has cooldown 1. Count up to four straight or diagonal steps. Each standing unit on the path takes a normal magic hit, including allies. With a staff, choose any such square and stay put. With a sword, aim at a visible enemy, land beside it and strike once if it survives. The charge ends the turn. A held empty square before the target stops the charge and cuts the Fire short unless it is the chosen landing. No sword hit follows a stop. Against Defense 10 and Resistance 10 at level 10 with paired focus, a Fighter starter deals 18 Fire plus 23 physical and a Mage starter deals 23 Fire plus 18 physical.

A Slayer starts with an axe for Sunder and may choose a sword for Sweep or a lance for neither. Aim a lance at a legal visible unit on either of the next two squares in a straight cardinal line. There is no interception. Hit every standing unit there, including hidden units and allies when friendly fire is on. Skip downed units. Apply ordinary physical modifiers and Speed separately per target. First hits land nearest first, then second hits.

## Worn gear

[Gear rules](../data/gear.json) supply all point values, grade bands and
factors. A level 1 weapon or ordinary armor gives 0.75 points for Sturdy,
1.5 for Fine, 2.25 for Superior, 3 for Exquisite and 3.75 for Master.
Multiply the piece's points by `1 + (wearer level − 1) / growthDivisor`.
Combine all contributions before rounding. The weapon grade adds Magic
for a staff and Attack otherwise, including fists. Armor adds Defense and
Resistance equally. Element armor uses the reduced factor in exchange for
halving damage of the chosen element.

Apply the accessory factor first. Power follows the weapon stat, Guard
adds both defenses, Vigor converts points to maximum HP and Swift applies
its further factor to Speed. These additions never satisfy promotion
requirements. They count for Devotion, Wellspring, Judgment, Fortify,
Mend and the Fire rune.

The enemy switch defaults off. When enabled, the band at the original
rank gives enemies, wild beasts, enemy companions and horses a weapon
and non-elemental armor. Power and Vigor keep the prior band's grade
for the first `accessoryLag` levels of the new band, then match the weapon.
In the first band those accessory slots start empty until the lag ends.
Below the first band leave all slots empty. The level shift changes the growth
amount only. It starts from the rank after applying the enemy offset
and clamping, so even the lowest visible rank can move up immediately.

## Weapons and accessories

- **The current class determines weapons and base Move.** Keep a compatible weapon on class change. If it no longer fits, equip the new default. A new Slayer always starts with the axe.
- Equipment is restricted by class.
- **Slingshot:** an accessory a Scout can equip, which grants the slingshot ability. Range 3, half the damage of a normal attack (worked out after armor), no second hit.
- **Bows on the Speed and HP path.** Beastmaster is the one exception, by the Director’s decision. Only the Scout origin can equip one.
- Range is worth one free volley, paid for in HP. Mage and Acolyte have 50 HP.
- A melee unit reaches an archer that shot from range 4 in 3 steps. With equal Move the exchange is even. An archer with 1 more Move than its chaser gets about two shots per hit taken.
- **Standoffs** are solved through class abilities, not battle rules: the Monk's Recovery, the Guard's Raise Shield, and the Scout's Stealth.

## Items

The Proving Ground has two Smelling Salts and four Healing Tonics in a stash. Hand them out on Prepare. Each ally carries up to two single-use items, including duplicates, within the available stock. Enemies carry none. Other battles and the story keep their shared bag.

An ally spends its action to use one of its own items, even when silenced. A Healing Tonic restores 30% of a standing ally’s maximum HP within one square, including self, rounded half up and capped at full HP. Smelling Salts revives a downed ally within one square at 50% HP. A downed unit cannot use its items and keeps unspent copies on revival. No transfers during battle. Retrying restores the Prepare choices.

## Healing

In The Proving Ground choose one to five enemies at the party’s level. Each uses the same six promotion paths, weapons, tree grants and beast choices as its player counterpart. Enemies carry no items. The default five remain Fighter, Guard, Scout, Mage and Monk.

The Proving Ground uses [scored enemy turns](ENEMY_AI.md). Damage, downing, statuses, healing, protection and position compete with friendly fire, costs and exposure. Healing earns a point per HP restored even above half HP. The best candidates share a seeded choice band. Enemies earn their selected class’s steps at 16 and 19. The default five retain their pure classes. See the [class trials](ENEMY_AI.md#class-trials) for the usage counts at levels 10, 20 and 40. Guardians lead the formation even after learning Fortify.

With seed 22 the default five defeat a waiting party on turns 6, 5, 4, 4, 5 and 4 at levels 1, 5, 10, 20, 30 and 40 respectively. The front line aims for safe squares just outside player reach. After one quiet phase in formation, the enemy halves the value of caution and setup and triples the general advance bonus. After two, caution and setup drop to zero and the advance bonus reaches six times its normal value. Front-liners and strikers hold ground between hits unless below half HP with a healer standing. Casters and support may withdraw. Attacking then stepping back is always allowed. After a quiet phase the team must make progress. Hurting a player unit resets the count.

Under the original priority rule, the Priest’s adjacent support check runs first. Otherwise an enemy healer that cannot defeat a unit this turn heals a reachable teammate below half HP, choosing the lowest fraction of maximum HP. It moves first if needed. Healing and Sanctuary each count as one finished enemy turn.

- The Acolyte line are the healers. The core heals sit in the Acolyte's starter skill tree.
- Healing strength is tied to Magic, not Resistance. An Acolyte who trains Magic is the strongest healer.
- Resistance stays purely defensive.

## Battle length

- Target: 5 to 8 minutes for an ordinary battle, 10 to 15 for a set piece.
- **Enemies are equals (Director, 19 December).** Enemies use the same six classes, stat lines, training and growth as player units, so balance can be worked on. The earlier idea of ordinary enemies with about half the HP is dropped.
- **The enemy brings one more unit than the player** in an otherwise even battle, so winning takes good play.
- **The player chooses who to bring from a party,** in standalone battles too. Test party: twelve units, two of each starter class, one trained in its own stat and one trained in another (Fighter: Attack, Speed. Guard: Defense, HP. Scout: Speed, Attack. Mage: Magic, Speed. Acolyte: Resistance, Magic. Monk: HP, Defense).
- An HP training point adds one sixth of the class's base HP (10 for a 60 HP class, 25 for three points on a 50 HP class).
- Build order agreed: (1) the six classes on the new numbers and the second hit, in a new even battle with the second hit switched on by a battle rule, leaving the eight older battles untouched for now; (2) the test party and Prepare on standalone battles; (3) facing, then the starting skills a few at a time. Fights between equals will run longer than the 5 to 8 minute target. Pacing is to be judged in play.
- The Lead's reading: a magic basic attack (Mage, Acolyte) gets no second hit, since Speed means cast speed for casters.

## Still open

1. Final names for Fighter, Guard and Scout.
4. Names, abilities and weapons for the remaining hybrids.
6. Whether the HP and Speed hybrid differs by road (Scout: 75 HP, Move 5. Monk: 90 HP, Move 3).
7. Enemy stat lines and a rebalance of the eight existing battles on the new scale.
8. Cast speed numbers under the ratio rule.
9. Equipment and skill tree bonuses as percentages.
10. Speed order mode.
11. Rewriting `docs/DESIGN.md` sections, the party and progression mockup, and the task briefs as each part is built. Mockups still needed: class choice at story start, the growth and training screens, promotion.

## New engine work these decisions imply

See "Build status" for what is already done.

Percentage growth and the new stat lines, the second hit, cooldown storage, facing for every unit and route choice, attack direction, stances, end-of-turn choices beside Wait with a direction pick, stealth (untargetable state, moving through units, a bonus on the next attack), healing, pushing (Shield Bash), movement-stopping squares (Hold the Line and Confront), temporary stat bonuses and cuts with the no-stacking rule, class choice at story start, focus and promotion, weapons by class, and enemy behaviour that respects facing.

## Evidence and limits

The figures come from one-on-one arithmetic and from the Lead's own simplified simulators (no skills, items or obstacles, simple unit behaviour). Results swung widely with how the simulated units behaved. Directions are reliable. Exact win rates are not. Nothing here has been tested in the real engine.

## Build status (20 December 2026)

Merged into main of the game repo:

| PR | What it added |
|---|---|
| #40 | Party and the Prepare screen for story battles |
| #41 | Cooldown numbers mean turns unavailable |
| #42 | Six classes, magic basic attacks, the Speed second hit, The Proving Ground (4 against 5, rule `second_hit` on for that battle only) |
| #43 | Test party of twelve and Prepare on The Proving Ground, lineup remembered |
| #44 | Rising hit numbers, the x2 marker, Mend, the Guard's pushing Shield Bash |
| #45 | Recovery and Stealth |
| #46 | Facing for every unit and route choice after a move |
| #47 | Sweep and Raise Shield. All six starters now have their abilities. |

Not yet built: levels, XP, training points and growth, promotion classes, Backstab, Hold the Line, Confront, cast speed, enemy choice in the lab battle.

Related files: `docs/ui/reference/battle-classes-mockup.html` and `docs/ui/reference/battle-facing-mockup.html` (both approved).

### Scaled practice battles

All five start at size 4 and are tuned for sizes 3–6. At size 4 the initial party is Fighter, Guard, Scout and Mage. Further slots are Acolyte, Monk, Attack Scout and Speed Mage. Leave some party slots empty to face the same opposition with fewer units. Offset levels stop at 1 and 40. Archers use a bow and follow the Scout to Ranger path.

| Battle | Default level | Enemies at sizes 1 through 8 | Goal | Recorded win at size 4 |
| --- | ---: | --- | --- | --- |
| Bandit Ambush | 5 | 2, 3, 3, 4, 5, 6, 6, 6 | Defeat the hidden leader (+2) | Seed 1, turn 3 |
| Hold the Pass | 5 | 2, 3, 4, 5, 6, 7, 8, 8 | Survive 8 turns | Seed 10, turn 8 |
| Protect the Villager | 5 | 2, 2, 3, 4, 5, 6, 6, 6 | Defeat all and keep the guest standing | Seed 7, turn 8 |
| The Ember Circle | 10 | 2, 3, 4, 5, 6, 7, 7, 7 | Defeat all, including the Sorcerer (+1) | Seed 2, turn 12 |
| Slay the Brute | 10 | 2, 2, 4, 5, 6, 7, 7, 7 | Defeat the Brute (+3) | Seed 6, turn 7 |

Standard is the default. Both modes give enemies three counts. Easy gives allies unlimited time to revive. Standard spends a count on falling and at each own phase end while down. The Villager must remain standing in both. All practice fights start with two Smelling Salts and four Healing Tonics. The first three recorded wins equip the Fighter and Scout with bows. The other two start on pure paths. At default settings the Brute is a level 13 Juggernaut alongside two level 10 Raiders, a Hexer and a Healer. Downing the Brute wins at once.

Fleeing is a story device. Only an encounter cast entry marked `flees` runs below 25% HP. In ready-made battles even a badly hurt bandit stays, and the Bandit Ambush leader must be defeated.

The controllable Villager starts with 45 HP, Attack and Magic 10, Defense, Resistance and Speed 5, Move 3, physical range 1 and Field Dressing. Ordinary growth applies without focus. Guests do not count toward the party limit or prevent a party wipe.

Story encounters share the scaled enemy tables. The lineup limit sets enemy count and an optional story level overrides the default. Guests occupy no party slot. Story supplies come entirely from the save. Bandage, Healing Draught and Healing Tonic restore 15%, 20% and 30% of max HP respectively, rounded half up and capped at full health. The Rearguard, The Burning Ford and The Night Riders remain retired.

## Decisions made while building (19 to 20 December)

- **Recovery fades even at full HP** (Director): entering early is allowed and has its cost.
- **Stealth has cooldown 1.** Shots pass over a hidden unit. It still blocks movement. Taking damage does not reveal it. The movement benefit lasts through the whole revealed phase. The bonus applies to the first ordinary attack only.
- Stealth trades damage for safety: a full-Speed Scout deals 40 over two turns by attacking and 30 by hiding then striking. It becomes a damage tool with Backstab.
- **Sweep is aimed** at one of the four tiles next to the Fighter, which turns to face it.
- **Raise Shield sits behind the Wait button** as a two-button card, then four direction arrows. A double tap still waits at once. A unit that could raise a shield is never waited automatically.
- An attack's direction is the attacker's own tile when it touches the target, including diagonally, otherwise the last tile of the shot path.
- **Route choice happens after the move:** the unit takes the shortest route, then any other side it could have arrived from is offered as a gold-edged tile. Starting facing is toward the nearest opposing unit.
- The Guard's Shield Bash is a new skill (`guard_bash`). The older Knight keeps its flat-damage one.
- Enemy rules so far: a Guard bashes a unit standing next to its caster. A Scout hides when it has nothing to attack. A Monk recovers at half HP or less when it has nothing to attack. A Guard raises its shield when it does not attack.
- In a battle with a party, every enemy name carries "Enemy". Class tokens show letters (FI, GU, SC, MA, AC, MO), with a lower-case training letter for the six variants.

## Observations from play, not yet acted on

- The tested win in The Proving Ground went from turn 13 to turn 15 once the enemy Scout had Stealth. Without abilities the fight ended in a long Guard against Monk exchange.
- Magic looked strong because nobody fielded had Resistance.
- The facing notch is small. To be judged on a real phone.
- A shielded Guard takes 4 a turn from a Scout and 5 from a Fighter through its front, 8 and 10 from the side, and 16 from a Mage anywhere.
- With Sweep in, The Proving Ground is an idle loss on turn 5 and the tested win takes 9 turns.
- The Director has not yet given impressions of how the new numbers feel.

## Earth and rubble

Earth has no status or reaction. Its spells deal 50% of a normal magic hit after Resistance and the floor, rounded half up. An Earth creature or form ignores Earth damage. Its ordinary attack uses full magic at range 2 and can break rubble.

Stone Wall requires a shield and takes the Runeknight’s action at level 19, with cooldown 2. The staff aims within four steps, or only at adjacent squares while Dazzled. The row of three crosses the aim square perpendicular to the larger axis of the cast. A tie gives a horizontal row. With the sword, strike an adjacent unit once for ordinary sword damage plus Earth damage and centre the row one square beyond. The combined hit counts as physical for elemental shields. Blinded blocks the sword form only. Neither uses an imbue.

On the row, clip off-board squares and leave downed bodies alone. Hit all standing units, including friends. Empty squares lose any illusion and gain one rubble stack, up to three. The latest builder owns all stacks. Each start of that side’s phase removes one, even after the owner falls.

- Rubble blocks placement, pushes and all walking. Spellstrike stops before it, including on diagonals. A charge ends on the last free square before the obstruction.
- It blocks straight row and column shots and cuts travelling lines short. Overhead areas, support and side branches still work. A lance hits the first rock and stops.
- An ordinary attack, even a magic one, or a physical skill removes one stack per hit. For ordinary doubles compare the attacker’s exact Speed to the latest owner’s. Dispel and Cleansing Fire remove all stacks on their affected squares. Other magic spells cannot break rubble.
- Enemies route around obstacles. Without a unit to attack, they strike reachable rubble on a shortest orthogonal path to their nearest opponent.

## Lightning and creature immunity

Lightning Bolt, Arc and Chain Lightning are instant ranged spells. They pass through units, hitting friends and foes for 75% of an ordinary magic hit, rounded half up. Each damaged unit becomes Dazzled. Lightning Shield halves the hit and answers only from far away.

- Dazzled restricts aimed attacks, skills and items to orthogonal neighbours. Legal self targets and centred actions remain available. Lines reach one square, Flame Cross uses its short form and other areas retain their shape. Movement and channels already in progress continue normally.
- Dazzled starts at one turn. Repeat applications do not stack. Ice hits set the count to two, even without adding chill. Each completed turn subtracts one.
- Fire damage while Dazzled also causes Blinded unless blocked by the Lightning rune, alongside any Melt. Until the unit finishes its turn it cannot attack or aim damaging skills at units. Tile, direction, support, item and stance choices remain. Ice never extends Blinded. Removing Dazzled clears Blinded. Both are harmful.
- Conduct resolves nearest first for each Lightning hit. A target with N chill keeps its stacks. Each standing orthogonal neighbour of either side below N gains one. Later hits see earlier gains. A blocked or immune hit cannot Conduct.
- Creatures and owners in form ignore their own element. Ice also prevents all new chill, Lightning prevents Dazzled and Blinded. Iced daggers still deal physical damage to Ice creatures. Immunity leaves other targets and illusion removal unchanged.
