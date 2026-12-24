# Legendsmith: class and specialization design, current decisions

Last updated 23 December 2026. This page is the Lead's record of what has been decided for classes, elements and specializations. It holds only what stands now.

`docs/BALANCE.md` describes what is built. This page describes what is decided. Most of it is not built yet.

**For Codex:** do not build from this page on your own. Build only what a task brief asks for. Do not edit this page; the Lead maintains it.

Each line is marked:

- **[D]** decided by the Director
- **[L]** the Lead's detail, proposed and not objected to; confirm before building
- **[OPEN]** not settled

Nothing on this page is built unless a line says so.

## 1. Words

- **[D]** Pure classes: the six single-stat second classes. The word "specialist" is retired.
- **[D]** Hybrid classes: the fifteen two-stat second classes.
- **[D]** Specialization: a unit's second choice, separate from its class.
- **[D]** A class name must be a person, not a concept.
- **[D]** No other companies' game titles in labels, code or docs. Turn modes are "Team turns" and "Speed order".

## 2. The class tree

- **[D]** Six starting classes: Fighter (ATK), Scout (SPD), Mage (MAG), Guard (DEF), Acolyte (RES), Monk (HP).
- **[D]** Twenty-one second classes from level 10. Promotion is not automatic: it becomes available when stat values are reached and the player chooses when.
- **[D]** Final forms at about level 25: one per pure class, two per hybrid by which stat it leans to. To be designed later.
- **[D]** A hybrid always includes its starting class's own stat.

| # | Stats | Class |
|---|---|---|
| 1 | ATK ATK | Slayer (built) |
| 2 | SPD SPD | Assassin (built) |
| 3 | MAG MAG | Archmage (built) |
| 4 | DEF DEF | Guardian (built) |
| 5 | RES RES | Priest (built) |
| 6 | HP HP | Juggernaut (built) |
| 7 | ATK SPD | Ranger |
| 8 | ATK MAG | Battlemage |
| 9 | ATK DEF | Knight |
| 10 | ATK RES | Templar |
| 11 | ATK HP | Berserker |
| 12 | SPD MAG | Trickster |
| 13 | SPD DEF | Outrider |
| 14 | SPD RES | Chronomancer |
| 15 | SPD HP | Beastmaster |
| 16 | MAG DEF | Runeknight |
| 17 | MAG RES | Sage |
| 18 | MAG HP | Summoner (was Invoker until 23 December) |
| 19 | DEF RES | Paladin |
| 20 | DEF HP | Sentinel |
| 21 | RES HP | Warden |

Promotion values **[D]**:

- Pure class, own stat: Attack or Magic 35; Defense, Resistance or Speed 17; HP 165.
- Hybrid, own stat: Attack or Magic 33; Defense, Resistance or Speed 16; HP 155.
- Hybrid, partner stat: Attack or Magic 28; Defense, Resistance or Speed 11; HP 105 (88 for classes that start with 50 HP).

Elementalist is parked as a possible Magic-leaning final form of the Battlemage **[D]**.

## 3. What carries over at promotion

- **[D]** Weapons and spells a unit learned in its starting class carry over.
- **[D]** A hybrid teaches the other stat's weapon but not the other class's starting skill.
- **[D]** Raise Shield and Shield Bash carry over only to units that started as a Guard. Other shield classes use the shield only through their class skills.
- **[D]** Weapons are equipped before battle and cannot change during it. The only exception is the Weaponsmith specialization.
- **[D]** A skill can be used only with the right weapon. Classes that share a weapon simply have different skills.
- **[D]** Weapons: Fighter sword; Guard sword plus an innate shield slot; Scout daggers; Mage staff; Acolyte staff; Monk bare fists. The Ranger teaches the bow. The Outrider teaches the lance. Stealth and Backstab need daggers.
- **[D]** Staff attacks reach 2 and can hit twice with enough Speed. Only ordinary attacks get a second hit, not spells.
- **Built (PR #66):** Slayer carries sword (Sweep), axe (Sunder) or lance (no skill). A newly promoted Slayer starts on the axe.
- **[D] Lance:** reaches 2 squares in a straight line only, never diagonally; hits both squares; hurts allies in the line. Built for the Slayer.
- **[D]** Lance thrusts do half again as much damage to a mounted unit. Not built.

## 4. The tree template for second classes

**[D]** A step every 3 levels from 10 to 25:

| Level | Step |
|---|---|
| 10 | Signature skill, given at promotion |
| 13 | Stat step |
| 16 | Passive |
| 19 | Second skill |
| 22 | Stat step |
| 25 | Final form |

- **[L]** One stat step is worth three levels of normal growth in the chosen stat, which is 20% of its level-1 value: Attack or Magic about +4, Defense, Resistance or Speed about +2, HP +12 to +18. Set by the Lead; the Director has not objected.
- **[D]** A pure class adds to its one stat. A hybrid chooses which of its two stats, and that is how it leans toward a final form.
- **[L]** Build step 10 for every class first and play it. Steps 16 and 19 are written down but provisional until played.

## 5. The shield group, complete

### Knight (ATK DEF; from Fighter or Guard)

- **[D] Level 10, Guarded Strike.** A full-strength strike, after which the Knight's shield is raised toward the target. Cooldown 1. It is the one class that attacks and guards in the same turn.
- **[D] Level 16, Retaliate.** +25% damage against any unit that attacked it since its last turn.
- **[D] Level 19, Shieldbreaker.** A strike that ignores the target's protection (Raise Shield, Fortify, Aegis, Hold the Line) and then removes that form from the target so other units can strike it. Cooldown 2.

### Sentinel (DEF HP; from Guard or Monk)

- **[D] Level 10, Confront.** Any enemy unit that steps onto a square beside the Sentinel must stop there. It stops hidden units. It gives no damage reduction. It is chosen at the end of the turn like the other guard choices and still chooses a facing.
- **[D] Level 16, Hold Fast.** Once per battle, the first blow that would down it leaves it at 1 HP.
- **[D] Level 19, Pin.** A strike at 75%. The target cannot move on its next turn but can still attack and use skills. Cooldown 2.

### Paladin (DEF RES; from Guard or Acolyte)

- **[D] Level 10, Aegis.** Adds half of the Paladin's Defense and Resistance combined to both the Defense and the Resistance of the Paladin itself and of one chosen adjacent ally, until the Paladin's next turn. **[L]** Cooldown 1.
- **[D] Level 16, Devotion.**
  - The ally beside it with the least health regains a small percentage of its max HP. **[L]** This happens at the end of the Paladin's turn and never targets the Paladin.
  - **[D]** The percentage is based on a percentage of the Paladin's Resistance. Small numbers are fine. **[OPEN]** The exact fraction; the Lead proposes half of Resistance, read as a percent (Resistance 16 gives 8%).
  - **[D]** If the Paladin stays beside a downed unit for a whole turn, the turn after that unit was downed, the unit revives at that same percentage of HP and gets 1 downed count back.
  - **[L]** Timing: the Paladin ends its turn beside the downed ally; if it is still beside it when its next turn begins, the ally revives. Pushing or downing the Paladin stops it. The count never goes above 3.
- **[D] Level 19, Judgment Strike.** Base power is Defense plus Resistance. A store fills one for one with damage the Paladin prevented and HP it healed, for itself or others (Aegis, Raise Shield, Mend, Devotion). The store is capped at Defense plus Resistance and emptied when the strike is used. Physical with a sword, magic with a staff. **[L]** Cooldown 1.

### Runeknight (MAG DEF; from Mage or Guard)

- **[D] Level 10, Elemental Shield.** A skill with cooldown 1, so a Guard-born Runeknight can cast it and still end the turn with Raise Shield. It starts on the Fire rune.
  - **[D]** If a melee unit attacks the Runeknight, that unit takes magic damage back.
  - **[D]** If a ranged unit attacks, physical or magic, the attack is nullified.
  - **[D]** Either way the shield is used up after one hit. A double strike dispels it on the first hit and the second lands.
  - **[D]** If it has not been dispelled by the Runeknight's next turn, it adds Fire damage on top of the Runeknight's next attack or skill. The amount is the same damage it would have returned: the Runeknight's Magic against the target's Resistance.
  - **[L]** It works from every side. The Runeknight still takes a melee hit in full. An area spell is nullified for the Runeknight only.
- **[D] Level 16, Rune Mastery.** Runes are a concept, not equipment. Casting Elemental Shield now offers Flame Shield, Ice Shield or Lightning Shield, and the one raised sets the active rune. On a turn where the shield is not cast, the rune can be changed, or set to none, when the turn ends. **[D]** That choice sits on the existing Wait card as a row with the current rune highlighted, so nothing extra is tapped when it is not changed.

| Rune | Always on | When the shield is struck |
|---|---|---|
| Fire | Adds 25% of Magic to Defense | A melee attacker takes Fire damage |
| Ice | Its movement cannot be disabled | The attacker is Chilled |
| Lightning | Its actions cannot be cancelled | The attacker is Dazzled, only when a ranged attack or a spell removed the shield; melee attackers are unaffected |

  - **[L]** Rune effects begin with this passive. Ice blocks Chilled and Pin. Lightning blocks Silence and Convince. Ice and Lightning return the effect without damage. A Sentinel's Confront still stops an Ice Runeknight.
- **[D] Level 19, Stone Wall.** The Earth spell (section 6). It needs obstacles on the board.

### Superseded, do not build

Rune Strike; Runed Armor as a separate passive; Warded; Flame Shield as an end-of-turn choice; runes equipped before battle; Aegis as a flat half; Devotion as "Aegis also covers the Paladin"; every shield class getting Raise Shield.

## 5b. The magic group, in progress

### Trickster (SPD MAG; from Scout or Mage): FINAL, 23 December

- **[D] Level 10, Ice Illusion.** Casting it leaves an ice illusion on the Trickster's current square. The Trickster may then spend the rest of its Move and pass through units. After that the only action left is a normal attack. Cooldown 1.
  - **[D]** The illusion lasts 1 turn: it ends when the Trickster's next turn begins.
  - **[D]** A Trickster standing on an ice illusion gets ice attacks on its weapon.
  - **[D]** An enemy that walks through the illusion gains a chill stack.
  - **[D]** Enemies can attack an illusion to dispel it, or walk around it. The computer weighs walking through it, attacking it with another unit, or going around. **[D]** Any hit dispels it, including area skills such as Sweep or Flame Cross, and it does not block a square.
- **[D] Level 16, Chill Step (passive).** When the Trickster moves through a unit or units, it puts a chill stack on them; going to a square and back counts as two passes. There is no per-turn limit (Move is the limit: about two passes with Move 5). It works with every way of passing through units: Ice Illusion, and the Scout-born Trickster's Stealth, which already lets a unit walk through enemies on the turn it comes out of hiding (built). **[D]** Only enemies are chilled, not allies or downed units passed on the way.
- **[D] Level 19, Frost Shards.** The Ice spell (section 6 shape), not instant: it lands after a few turns, sooner with Speed. Whoever is hit is Chilled until after it completes its turn. **[L]** Same countdown as Firestorm (4, 3 or 2 enemy unit turns by Speed lead); modest damage.
- **[D] Iced weapons.** An iced attack counts as an Ice elemental attack. Both hits of a double attack are iced.
  - Daggers: the hit is a physical attack and a magic attack, each calculated separately (Attack against Defense, Magic against Resistance). **Iced daggers do not add chill stacks.** An ordinary dagger attack is physical only.
  - Staff: its magic attack also applies chill stacks, one per hit.
  - Dropped: damage scaled by how deeply frozen the target is.
- **[D] By origin.** Scout-born: Stealth applies Chill Step, and it keeps Backstab. Mage-born: Flame Cross lets it Melt the stacks it built.
- **[D] Stealth.** Ice Illusion does not put the caster into Stealth. When a Scout-born Trickster attacks coming out of Stealth, the Stealth bonus applies, including to the magic damage.
- **Accepted consequence (Director, after the Lead raised it twice):** there is no limit on how fast stacks are added. With daggers a lone Trickster reaches Frostbound in a turn (two passes). With a staff it can reach Frozen alone (two passes, then a double iced hit), about every other turn because of the cooldown. Watch it in play.
- **[L]** Build the ice ladder and Melt first, then the Trickster.

### Battlemage (ATK MAG; from Fighter or Mage): FINAL, 23 December

- **[D] Level 10, Spellstrike.** Range 4, in a straight line or a diagonal. The caster hits everything in its path with Fire damage. Allies in the path are hit too.
  - **Sword:** the Battlemage travels to the target and the player chooses a free spot adjacent to the target to end up in. If the target has no adjacent spot available, it cannot be cast with a sword. It also lands a physical weapon hit on the target, calculated separately from the Fire. After charging it can no longer move that turn. Hold the Line and Confront stop the charge.
  - **Staff:** it simply hits along the line, range 4, and can target ground.
  - **[L]** Cooldown 1. The target takes both the Fire and the weapon hit. Being Fire, it triggers Melt on chilled units and Blinded on Dazzled units.
  - **Balance note:** the Director allowed the weapon hit "if it's not too OP". Lead's figures: on the target it does about 41 at level 10 against an ordinary Fighter hit of 26 (1.6 times), and about 105 against 72 at level 40 (1.5 times), which is the same league as Body Slam at level 40 and above it at level 10. Judged acceptable because of the cooldown, friendly fire, landing among the enemy with no Move left, and the counters. If it proves too strong, drop the weapon hit to 75%.
- **[D] Level 16, Arcane Edge.** After a spell, its next weapon hit is 25% stronger; after a weapon hit, its next spell is.
- **[D] Level 19, Lightning Bolt.** The Lightning spell: a line of 3 running away from the caster. Dazzles.
- Replaced, do not build: Spellstrike as a physical hit plus a Lightning hit on one target.

### Sage (MAG RES; from Mage or Acolyte): FINAL, 23 December

Identity **[D]**: a mage as well as a support unit. Everything it does removes things.

- **[D] Level 10, Dispel.** Removes harmful effects from an ally or helpful ones from an enemy. It can also target the ground, to remove what Earth has raised or something conjured such as an ice illusion. **[L]** Range 3, cooldown 1.
- **[D] Level 16, Purify (passive).** Dispelling also heals, and healing also dispels. This applies to items the Sage uses too: a healing item also clears harmful effects, and a dispelling item also heals. It stays at these two clauses; the fire rule belongs to Cleansing Fire, not the passive. **[D]** It is called **Purify**. **[L]** The heal from a dispel is half the Sage's Magic and goes to allies only.
- **[D] Level 19, Cleansing Fire.** Targets the ground or a unit. A slow channel, like Firestorm. When it lands it deals Fire damage to enemies in a square with the target at its centre and dispels whatever is in that area. **Allies in the area are not burned; they are cleansed instead** (and, with the passive, healed). Cooldown 2. **[L]** Range 4; the square is 3 by 3; same countdown as Firestorm, under the new countdown rule. A Mage-born Sage's Flame Cross keeps ordinary friendly fire.
- **[D] What Dispel removes from an enemy.** Helpful effects: Fortify, Aegis, Sanctuary, Elemental Shield, a Drillmaster's Share, and Stealth. Dispel is the answer to Stealth. Hidden units are a concept only: a unit in Stealth is still shown to the player, it just cannot be targeted, so a Dispel aimed at its square reveals it.
- **[D]** Dispel does not cancel a countdown spell in progress; that stays with Silence.
- **[L]** Dispel does not remove physical stances such as Raise Shield and Hold the Line; those belong to the Knight's Shieldbreaker. Not answered by the Director.
- Replaced, do not build: Clear Sight; Renewal.

### Summoner (MAG HP; from Mage or Monk): FINAL, 23 December

Class 18 was the Invoker. The Director changed it because a countdown caster was too close to the Archmage.

- **[D] Summon.** Each summon costs 50% of the Summoner's max HP and brings out a creature. The creature can use the elements.
- **[D]** If the Summoner dies from the summon, because it cannot pay the full cost, it becomes the creature itself, at whatever HP it had left.
- **[D]** At most 2 creatures on the board at a time.
- **[L]** A creature has exactly the HP that was paid for it, and casts with the Summoner's Magic. So the HP spread across the Summoner and its creatures never exceeds its max HP unless it is healed.
- **[D] Actions.** Each summon can move and act. It all counts as the Summoner's turn, so the Summoner and its summons act one after another as a single turn. (The Lead recommended one shared action; the Director decided each acts, with the limits below.)
- **[D] Cost of skills.** A summon's basic attack costs nothing. Any skill a summon uses costs the Summoner HP.
- **[D] Leash: 3 squares.** A summon cannot move more than 3 from the Summoner. If the Summoner itself moves out of the leash, that summon dies by the time the Summoner's turn ends.
- **[D] When the Summoner falls.** If the Summoner dies, its summons disappear. If a Summoner that has become a creature dies, the Summoner is downed and all its other creatures disappear. If the Summoner is silenced while creatures are out, the creatures still live.
- **[D] Elements.** The Summoner picks which element it summons: Fire, Ice, Lightning or Earth. It cannot summon a creature that is already on the board, so two summons are always different elements.
- **[D] Basic attack.** It hits with the summon's element only, with no status, and its damage is based on the Summoner's Magic. (This replaces "with its effects"; the Director agreed after the Lead's concern about free statuses.) Being elemental, it still triggers interactions: Fire Melts, Lightning Conducts, Ice prolongs Dazzled. **[L]** Staff reach.
- **[D] Skill costs.** The HP a summon's skill costs the Summoner depends on the skill's strength. A second set of summon skills unlocks at level 19.
- **[D] Level 10 skills, one per summon, each costing the Summoner 10% of max HP:**

| Summon | Skill |
|---|---|
| Fire | The cross, with the summon standing in the middle: it damages the four adjacent squares |
| Ice | The point with two squares behind. Chills. |
| Lightning | The line of 3. Dazzles. |
| Earth | The row of 3. Damage on units, rubble on empty squares. |

- **[D] Level 19 skills, one per summon, each costing the Summoner 20% of max HP (Detonate included):**

| Summon | Skill | What it does |
|---|---|---|
| Fire | Detonate | It explodes in Fire, 2 squares in each direction with the creature at the centre (the same radius-2 area as Firestorm), and is destroyed. |
| Ice | Frost Nova | A square around the creature, with the creature in the middle (3 by 3). Each enemy in it gains 2 chill stacks. |
| Lightning | Chain Lightning | A straight line of up to 4. Units to the left or right of a unit it hits are hit as well. Each unit hit is Dazzled. |
| Earth | (name open) | A wall on the top, left and right of a rectangle 5 wide and 3 deep in front of it, open toward the summon. An enemy standing where a wall would go is simply damaged and no wall forms on that square. Needs obstacles. |

- **[L]** Friendly fire applies to all of these.
- **[L]** Because it is one turn, the Summoner and its summons count as a single unit turn for countdown spells and are not counted separately for first mover.
- **[D] Level 16, Tether (passive).** At the start of its turn the Summoner regains 5% of max HP for each summon on the board. A Summoner that has become a creature counts as a summon for this.
- **[D] The Summoner in creature form.** It uses that creature's basic attack and skills and pays for skills with its own HP; it cannot use a skill unless it has enough HP. It cannot summon again. If it dies, the Summoner is downed and its other creatures disappear. The Summoner can choose to leave creature form, and is then downed instantly.
- **[D] Dispel does not remove summons.** Summons are creatures, in the same category as the Beastmaster's beasts and wild beasts. Dispel still clears the Earth summon's walls.
- **[D] Confirmed readings:** Detonate uses the same radius-2 area as Firestorm; Frost Nova gives 2 chill stacks to each enemy in its square; Chain Lightning Dazzles every unit it hits.
- **Template:** level 10 Summon, with each summon's level 10 skill; level 16 Tether; level 19 the summons' second skills.
- **Strength note (Lead):** at level 10 a Mage-born Summoner and one summon deal about 46 a turn to one target against a single caster's 26, with both bodies at about 44 HP. With healing and two summons it is three attacks a turn. Kept in check by half health on every body, the leash keeping them inside area attacks, skills costing HP, and losing everything if the Summoner falls. Watch in play.
- For reference, the Monk-born Summoner keeps **Recovery** (built): a stance; entering uses the action and does nothing that turn; it heals 20% of max HP at the start of the next turn spent in it, then 10%, then 5%; attacking or using an ability or item ends it; moving does not.
- Replaced, do not build: everything designed for the Invoker (Invoke, the faster-at-low-HP passive, the cast-on-death trigger, Life Bolt, Wellspring, Transfusion, Unshaken, Hasten, Twin Invocation).

## 6. Elements and effects

- **[D]** Four elements: Fire, Ice, Earth, Lightning. Shapes are set by where the caster is facing. Staff attacks and physical hits have no element.
- **[D]** Matching armor halves that element's damage.

| Element | Shape | Damage | Leaves behind |
|---|---|---|---|
| Fire | Cross | Strongest, and area | Nothing |
| Ice | A point with one square behind it on each side (3) | Modest | Chilled |
| Lightning | A line of 3 running away from the caster | Modest | Dazzled |
| Earth | A row of 3 across the line of cast | Lowest, on occupied squares | Rubble on empty squares: blocks movement and line of sight through one enemy phase |

- **[D]** A single effect takes one thing away for one turn. The one exception is Frozen, which has to be built from three chill stacks (below).

| Effect | Takes away | Source |
|---|---|---|
| Silence | Skills (items still work) | Built |
| Sunder | Half of shown Defense | Built |
| Chilled | Half of Move | Ice; the first chill stack |
| Dazzled | Reach: everything it targets, healing included, is limited to adjacent squares | Lightning |
| Convince | Attacking (ordinary attacks and damaging skills **[L]**) | Recruiter |
| Pin | All movement | Sentinel |

### Element interactions (decided by the Director, 23 December)

| First on the unit | Then | Result |
|---|---|---|
| Chill stacks | Fire | **Melt:** stacks removed, +50% damage per stack |
| Chill stacks | Lightning | **Conduct:** each adjacent unit gains 1 chill stack |
| Dazzled | Fire | **Blinded,** in addition to Dazzled |
| Dazzled | Ice | Dazzled lasts through the unit's next turn |

- **[D] An elemental attack does not always apply its status.** An Ice attack can deal Ice damage without adding chill (iced daggers). The status comes from the skill, not from the element.
- **[D] Dazzled** limits any form of cast or attack to adjacent tiles. A melee unit loses nothing in practice but still holds the status, so a later element can react to it. A Dazzled unit can still be given chill stacks.
- **[D] Blinded** disallows targeted attacks; only area attacks are allowed. Blinded together with Dazzled means the unit can only target adjacent ground, and only if it has an ability that allows that. A Blinded unit can still heal, use items, move and guard. Consequence: a unit with no area ability cannot attack while Blinded.
- **[D] Ice on a Dazzled unit:** any Ice elemental attack keeps it Dazzled for its next turn, whether or not that attack adds chill.
- **[D] Conduct:** when a chilled unit is hit by Lightning, each adjacent unit gains 1 chill stack. Repeated Lightning hits on the same unit can raise the neighbours only up to the number of stacks the target itself holds. So a whole group can be Frozen only if the conducted target is already Frozen and its neighbours already hold 2 stacks. The target keeps its own stacks. Allies beside it are chilled too.
- **[D] Several at once:** Fire on a unit that is both chilled and Dazzled causes Blinded and deals Melt damage.
- **[L]** Stop at these four interactions until they have been played.
- Replaced, do not build: Conduct as damage and Dazzled to neighbours; Ignite as +50% damage; Blinded as "Exposed"; "no chill on a Dazzled unit"; chill weakening by one step as it spreads.

### Countdown spells: Firestorm and Frost Shards (clarified by the Director, 23 December)

- **Built today (PR #64):** the countdown is 4, 3 or 2 by Speed lead and only opposing unit turns count it down. If the enemy has fewer turns than the count, the spell stays pending through the caster's own phase and lands in the following enemy phase. A channelling unit cannot attack; it can move and then waits.
- **[D] The rule to build:** if cast time is still left after the enemy's turn, each of the caster's own side's unit turns counts as a turn too. If the caster's own turn comes and it moves again without taking an action, it casts the spell as its action. So a countdown spell lands by the caster's next turn at the latest.
- **[L]** The same rule applies to enemy casters. This changes the built Firestorm and needs its own task.

### The ice ladder and Melt (decided 23 December)

- **[D]** Chill comes in stacks, up to 3. One stack: **Chilled** (half Move). Two: **Frostbound** (cannot move, can act). Three: **Frozen** (cannot move or act at all).
- **[D]** All stacks are removed after the unit completes its turn. Dispel-type abilities remove all stacks.
- **[D] Melt:** Fire used on a unit with chill stacks removes all of them and deals +50% damage per stack.
- **[D]** No limit on how fast stacks are added. The Lead's proposed per-turn limits were declined.
- Existing counters: the Runeknight's Ice rune (movement cannot be disabled) and Lightning rune (actions cannot be cancelled); the deferred Clear Tonic.

- **[D]** Terrain is a future plan, limited to obstacles and elevation.
- **[D]** Planned combination: put on fire-proof armor, have your own mage target you, walk into the enemy.

## 7. Specializations

Rules **[D]** unless marked:

- Every unit has exactly one. It is picked at the start. Recruits arrive with one.
- Each has its own tree, filled only from battles fought while it is active.
- It can be changed between battles, never during one. Only one is active. Progress in the old one is kept but dormant. The new one starts at the bottom.
- Utility only, no attack skills. No moving or swapping other units: that is reserved for specific classes or story-only abilities.
- The list is complete at eight.
- **[L]** An out-of-battle benefit counts only for battles the unit fought in. Two of the same do not stack.

### The four crafts

- **[D]** Each carries 2 extra of its own kind. A swap in battle takes the unit's action.
- **[D]** Crafting is close to automatic: a crafter set to keep crafting does so while materials and gold are available. Time is counted in battles won. **[L]** Only wins count; no real-time timers; every crafter makes something after a win but only fielded crafters advance their tree.
- **[D]** A won battle gives gold and materials. Specific materials come from specific enemy units, and beasts will exist as enemies.

| Craft | Out of battle | In battle |
|---|---|---|
| Alchemist | Crafts stronger items | Holds more items and can throw them |
| Weaponsmith | Crafts weapons | Can swap weapons mid-fight |
| Armorer | Crafts armor | Can swap armor; a skill prevents armor breaking or cures it |
| Artificer | Crafts artifacts (the accessory slot) | Carries 2 extra; can swap one or consume it for an effect that turn. A consumed artifact is gone for good. |

### The four camp roles

**Stablemaster [D]**

- Out of battle: tames mounts and replaces lost ones.
- Only Stablemasters can ride, plus Outriders by class.
- Mounted: +1 Move, and it can attack from horseback.
- Spells, healing included, and stances make it dismount. Weapon moves do not.
- Stays mounted: ordinary attack, Sweep, Sunder, lance thrust, thrown daggers, Shield Bash, Raise Shield, items, Wait, Convince, Parley, Share, Resupply.
- Dismounts: Flame Cross, Firestorm, Mend, Sanctuary, Recovery, Hold the Line, Fortify, Body Slam, Stealth.
- Remounting: stepping onto the horse's square costs one move; mounting consumes the unit's action; it keeps the Move it had left plus the mount's +1. **[L]** Same for Outriders.
- Counters: lances do half again as much damage to a mounted unit; Shield Bash pushes the rider and leaves the horse, so the rider is dismounted.

**Drillmaster [D]**

- Out of battle: a limited number of units are placed under it, and it trains them only up to its own level.
- In battle: Share, an action on a chosen ally at range 1. It lends part of its trained stat and loses what it lends. It lasts until the battle ends. Shares from more than one Drillmaster do not stack on a unit.
- Amount by the Drillmaster's level: 3, 5, 8, 10, 13 points at levels 1, 10, 20, 30, 40. HP counts tenfold.

**Recruiter [D]**

- Out of battle: finds more recruits, and better ones.
- Convince: an enemy below half HP cannot attack on its next turn.
- Parley: an enemy beside it at a quarter HP or less leaves the fight and may be recruitable later. **[L]** Not on bosses or story characters. Convince comes first in its tree, then Parley.

**Merchant [D]**

- Out of battle: more gold from battles it fights in, better shop prices, less gold lost on defeat.
- Resupply: refills one used item slot on itself or a neighbour, for the item's price.

Kept in mind, not decided: scouting the enemy before a fight (could join the Recruiter's tree); an engineer once terrain exists.

## 8. Companions and horses

**[D] Creatures** are a category of unit: the Summoner's summons, the Beastmaster's beasts, and wild beasts met as enemies. Dispel does not remove a creature.

**[D]**

1. Mounted is one piece and attacks hit the rider. The horse can be attacked only once the rider is off.
2. To dismount, the rider moves out of the square and the horse stays. If dismounting after a move, the player picks the square along the path where the horse stopped.
3. Reaching the horse lets the rider remount (section 7 for the cost).
4. If the horse dies, the rider fights on foot, keeps every weapon, and loses only the charge skills.
5. A horse does not act or count toward winning, losing or the downed rule. A Beastmaster may be able to do more with its companion.
6. The enemy attacks a horse when it judges that the best action.
7. A horse can be revived like a unit. Downed and not revived, it is dead. A stable could make replacing one easy.

- **[D]** Outrider: mounted with every weapon (lance and shield, sword and shield, or thrown daggers). It leaves the horse only to use Stealth. A dismounted lance user keeps the lance.
- **[D]** A Beastmaster can also choose a horse.
- **[L]** Build Outrider and Beastmaster last among the hybrids, on one companion system, with its own mockup.

## 9. Items

- **Built (PR #68):** each unit has 2 item slots; The Proving Ground has a stash of 2 Smelling Salts and 4 Healing Tonics; Healing Tonic restores 30% of max HP; enemies carry nothing.
- **[D]** Items are held by units, not a shared bag. Using one takes the action and works while silenced.
- Deferred, part 2: Clear Tonic, Swift Tonic, Fire Flask, Smoke Bomb.

## 10. Decided against

- **[D]** Mana and AP: skipped for now. No seventh stat.
- **[D]** No single-cast effect that takes a whole turn (no Paralyse). Frozen exists only as the third chill stack (section 6); this replaces the earlier "no Freeze" ruling.
- **[D]** No mounted spellcasting.

## 11. What each piece waits for

| Piece | Waits for |
|---|---|
| Any hybrid class | Hybrid promotions (several promotions per unit, two-stat requirements) |
| Knight, Sentinel step 10 | Hybrid promotions only. First build. |
| Paladin, Runeknight step 10 | Hybrid promotions |
| Stat steps, passives, second skills (13 to 22) | Tree steps by level |
| Chilled, Frostbound, Frozen, Dazzled, Blinded, Pin, Convince | A general status system with stacks and Dispel |
| Melt, Conduct and the other interactions | Element tags on skills and attacks, and the status system |
| Frost Shards, Cleansing Fire | The new countdown rule |
| Ice Illusion, Stone Wall, the Earth summon's wall | Things on the board that are not units (illusions, rubble) |
| Summoner | Creatures: extra bodies, the leash, one turn for several bodies |
| Element armor | Armor slot |
| Specializations | Gold, XP, recruiting, mounts, armor, artifacts |
| Outrider, Beastmaster, Stablemaster | Companion system |
| Ranger | Bow |

Suggested build order **[L]**: hybrid promotions with Knight and Sentinel; then Paladin and Runeknight; then statuses, elements and the countdown rule with the Battlemage; then board objects with the Trickster and Sage; then creatures with the Summoner.
