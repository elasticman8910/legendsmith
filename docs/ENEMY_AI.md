# How enemies choose a turn

The Proving Ground uses `scored`. Other battles default to `priority` and retain the original decisions. The switch does not grant skills. Enemies promote only to pure classes. They gain the same passive at level 16 and skill at 19 as the player, alongside their automatic stat steps at 13 and 22.

## One decision at a time

Keep the board's unit order. For the next standing enemy, try staying put and every reachable destination. Try each ordinary attack, legal skill aim or wait there. Also try acting first and then moving wherever the rules still allow. A stance can include a choice of facing. Compare every legal Whirlwind landing, Blink Strike destination and Bull Rush aim and shove side. Compare Focus on a unit lock and on a floor target. Prayer follows its Priest.

These trials use the battle engine's own movement, targeting, combat and turn completion. They include double hits, wards, shields, friendly fire, cooldowns and restrictions such as Challenge. Hidden opponents cannot be singled out and are omitted from target values and positioning. An area attack can still catch them. Only the chosen result becomes the live board. The next enemy sees that board. There is no search through future turns.

### Skipping empty casts

Before scoring, discard a skill that damages or heals nobody, changes no effect and creates or removes no rubble or illusion. Check a countdown using its projected landing on the current board. Turning, starting a cooldown or letting a stance expire does not justify a cast.

A movement skill can still be worth using on an empty line. Compare the distance from the final square to the nearest visible player unit with the best distance from any ordinary move, including staying put. Keep the plan only if it gets strictly closer. This check happens before the random draw, so a tie with waiting cannot spend an empty skill. Waiting itself always remains available.

## Points

The numbers below come from [enemy_ai.json](../data/enemy_ai.json). “Own side” means the acting enemy's team. Percentages are of the affected unit's maximum HP unless indicated otherwise.

| Result | Points |
| --- | ---: |
| HP lost by the player, up to current HP | +1 per HP |
| Player unit downed | +50% |
| Own side loses HP to a hit, including a shield answer | −1.5 per HP |
| Own unit downed | −100% |
| Silence interrupts a channel | +50% |
| Other Silence, Sunder or Hexed | +15% each |
| Helpful effect removed by Hex | +10% each (the other status rate) |
| Challenged player who could attack a teammate of the Guardian | +20% per threatening unit, scaled by setup |
| Pinned, Dazzled, Blinded or another harmful effect | +10% each |
| Chill or Bleed | +5% per new stack |
| HP restored on own side, up to missing HP | +1 per HP |
| Own unit revived | +50% |
| New protection on an ally a player could attack next turn, including self | +10% once per ally |
| HP spent as a cost | −1 per HP |
| Incoming ordinary attacks at the destination | −0.5 per HP up to remaining HP |
| Combined incoming hits would be lethal | −50% extra |
| Countdown impact on the current board | ×0.6 |
| Stealth setup | +0.5 points |
| Recovery setup | +0.25 points |

For Challenge, test each affected player's ordinary attack after movement against the Guardian's teammates before applying the restriction. Count each player once, even if several teammates were in danger. Threats against the Guardian alone earn nothing. Hex earns points for the Resistance cut and separately for each helpful effect it strips.

For Prayer, compare both sides at the projected landing. Add one point per HP restored and the normal status value for each harmful effect removed on the Priest's side. Subtract the same values for the player. Discount the result like other countdowns. The Priest declines a Prayer that helps the player more.

An existing or blocked effect adds nothing. The countdown estimate uses the release preview from the final position. It discounts the projected impact, leaving movement, immediate costs and exposure at full weight. For exposure, take one ordinary attack per visible player unit, using its best reachable damage, including a possible second hit. The attack must be possible through the intervening units and rubble. Count the protection of a stance even when it is part of another action. Setup points favour getting ready on a quiet turn and are small compared with landing a hit.

## Position

Read the unit's kit and stats on the current board. A shield stance makes the unit a front-liner, even if it also has Fortify. Among the remaining units a healer or protector is support. Of the rest, a unit is ranged if its ordinary attack reaches at least two squares or a damaging skill reaches that far while leaving the caster in place. The chooser reads the skill’s area shape and equipped weapon. Whirlwind, Blink Strike, Bull Rush, Pounce, Charge, Ride Through and sword Spellstrike move the user. Their reach does not make a unit ranged, even if a particular cast ends where it started. A place in the upper half of standing teammates by durability makes a front-liner. Durability is maximum HP times one plus the sum of Defense and Resistance divided by 100. Equal durability gets the same rank. Everyone else is a striker.

Use grid distance to the closest visible player. All the following percentages use the **acting unit's** maximum HP.

| Role | Position points |
| --- | --- |
| Front-liner | +2% per square of advance, +3% per adjacent ranged or support teammate |
| Ranged or support | +5% with a front-liner or striker closer to the player |
| Ranged | +3% with an opponent at exactly ordinary attack range |
| Support | +3% with a hurt teammate inside actual Mend reach (three with Blessing) |
| Any role without a damaging result | +1% per square of advance, −5% per square more than two ahead of the leading front-liner |

Retreat reverses the advance term. With no standing front-liner there is no penalty for getting ahead.

## Forming a line

The edge is a safe square next to an exposed one. Check the four neighbours with the same ordinary attacks used for exposure, moving the prospective target off its old square for each check. Use the full exposure estimate even when the team has stopped worrying about incoming damage.

While forming up, a front-liner earns another 5% of its maximum HP for reaching the edge. Other units stay level with or behind the leading front-liner, measured by distance to the nearest visible opponent. If no front-liner stands, the closest striker leads. If everyone is ranged or support, the closest standing unit leads. Board order breaks ties. If a unit already ahead cannot get back in line, it still gets a turn.

Check the line at the end of each enemy phase. The team is formed up if a leader is at the edge or exposed, or nobody could move closer. Recheck each phase so losing contact can clear the flag. Only a completed, formed-up phase without HP lost by a player unit to the enemy counts as quiet. A hit resets the count. Walking up to form the line does not accumulate quiet phases.

## Commitment

Use the number of consecutive quiet phases **already completed** to choose the next phase's row from `engagement` in the weights file.

| Quiet phases | Exposure and lethal penalty | Protection and setup | General advance | Keep behind the line while forming and apply normal overextension penalty |
| --- | ---: | ---: | ---: | --- |
| 0 | ×1 | ×1 | ×1 on turns without damage | Yes |
| 1 | ×0.5 | ×0.5 | ×3 on every turn | No |
| 2 or more | ×0 | ×0 | ×6 on every turn | No |

The advance multiplier applies to the general 1% per square. The front-liner's separate 2% remains. The setup multiplier covers both fixed setup values and all protection points. Healing and actual damage retain their value.

A team can still stall if every way forward looks too risky. Once formed, it uses the following rules before applying the score band.

For these choices a hit includes any damaging play, including starting a countdown with projected damage. A support unit can also commit by healing or reviving a teammate. Prayer qualifies if its projected landing restores HP to a teammate. Hex and Challenge do not count as hits. Only actual enemy damage to the player resets the quiet count.

- At zero quiet phases, a formed unit outside ordinary attack range takes a hit if one is available. Otherwise front-liners and strikers avoid ending farther away without a hit when they can hold their ground. They may retreat below half HP if a healer is standing on their side. The fraction is `retreatBelow` in the weights file. Support and ranged units may back away from threats. Everyone may hit and then step back.
- After one quiet phase, take a hit if possible. Otherwise close as much of the gap as possible. Ranged units can choose any closer square within one move plus ordinary attack range of contact. That lets them keep their distance while advancing.
- At two or more quiet phases, keep this preference for hits, now without the exposure and setup points. The normal score and seeded choice apply within the eligible options throughout.

## Variety and replay

Keep every score within the larger of two points and 10% of the absolute best score. The leading score comes first. Equal scores favour downs, damage, lower remaining target HP and shorter moves, with stable enumeration order for remaining ties.

A single choice needs no random draw. Otherwise a Mulberry32 draw in [0, 1) raised to the sixth power selects a fraction of the way down the band. This favours the best-scoring choices while leaving every entry possible. The power is a data setting. No movement destinations are pruned. Route searches and repeated exposure calculations are reused within the decision.

Start battle draws a 32-bit seed. Try again keeps the seed and restarts at draw zero. Returning to Prepare starts a fresh run. Keep both `enemySeed` and `enemyDraws` with a saved battle board. The board also stores `formedUp`, `quietPhases`, whether a closer move was available and the log offset for the current phase. Replaying the same formation and player actions from the same seed reproduces the choices. The saved lineup is independent of a battle's seed.
