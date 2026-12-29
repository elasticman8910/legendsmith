# How enemies choose a turn

The Proving Ground uses `scored`. Other battles default to `priority` and retain the original decisions. The switch does not grant skills. Each starting class has six paths. Enemies default to pure and train the stats required by the chosen path. Both sides use the same promotion, equipment, tree and companion rules. A hybrid can choose each stat step separately at 13 and 22.

## One decision at a time

Resolve an owner and its eligible bodies together in board order. Each standing beast or summoned creature gets a scored decision on the board left by the previous body. The normal group finish checks the leash and counts one turn. A covered horse or a mount with no independent turn cannot act.

The chooser compares legal landings, directions, target units and ground aims. It tries rune and shield elements, summoning squares and elements, entering or leaving creature form, legal horse drops and remounts, and Lifeshare on a hurt or downed companion. It can follow Ice Illusion with a move and attack or a lethal Reckless Strike with another strike.

Keep the board's unit order. For the next standing enemy, try staying put and every reachable destination. Try each ordinary attack, legal skill aim or wait there. Also try acting first and then moving wherever the rules still allow. A stance can include a choice of facing. Compare every legal Whirlwind landing, Blink Strike destination and Bull Rush aim and shove side. Compare Focus on a unit lock and on a floor target. Prayer follows its Priest.

These trials use the battle engine's own movement, targeting, combat and turn completion. They include double hits, wards, shields, friendly fire, cooldowns and restrictions such as Challenge. Hidden opponents cannot be singled out and are omitted from target values and positioning. An area attack can still catch them. Only the chosen result becomes the live board. The next enemy sees that board. There is no search through future turns.

### Skipping empty casts

Before scoring, discard a skill that would have no useful effect. Damage, healing and status changes count. Creating an ice illusion or adding rubble also counts. Removing an illusion or breaking one or more rubble stacks counts only if the other side made the object. A Sage will skip a Flame Cross that would only erase a teammate’s illusion. Ordinary attacks can still break blocking rubble regardless of ownership. Check a countdown using its projected landing on the current board. Turning, starting a cooldown or letting a stance expire does not justify a cast.

A movement skill can still be worth using on an empty line. Compare the distance from the final square to the nearest visible player unit with the best distance from any ordinary move, including staying put. Keep the plan only if it gets strictly closer. This check happens before the random draw, so a tie with waiting cannot spend an empty skill. Waiting itself always remains available.

## Hybrid setup

Apply the current engagement setup multiplier to each entry. These points supplement the ordinary healing, protection and status scores. A threatened unit covered by a new protection still earns 10% of its maximum HP. Costs are charged separately, including the Summoner’s HP payment for a new body. A new body therefore nets about 15% of the caster’s maximum HP at full setup before position and exposure.

| Choice | Added value |
|---|---:|
| Confront | 0.5 |
| Aegis, Lifelink, Sacrifice, Lifeshare | 1 each |
| Elemental Shield, Ice Illusion, Dispel, Time Slip | 2 each |
| Haste | 3 |
| Summon a body | 65% of caster max HP |
| Enter creature form | 5% of caster max HP |

The existing cooldowns and target checks still apply. The chooser rejects a redundant Haste, a Time Slip with nothing to advance and a Sacrifice that would only cost HP. At two quiet phases all setup points fall to zero.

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

## Class trials

Each row follows one enemy alongside a pure Guard and Acolyte against the waiting default party. If the origin duplicates a teammate, the reserve fills the teammate slot with the same pure training. The trial uses default weapons, default stat choices and Wolf. It records the opening role in that team. “Front” means front-liner. The Scout Trickster starts as a striker at 10 and becomes ranged at 20 and 40 with Frost Shards. Other roles were stable across these levels. Changing a weapon or the team’s durability can change a role.

Each number counts uses across seeds 1 and 22 at the indicated level. A dash means that skill was absent. Count casts, including stances, rather than hits or passive triggers. Companion figures cover the tested owner’s other bodies. Summon includes entering form. A creature spell on the owner’s side of the separator was cast in form. Unseen elements have no casts. The table excludes skills unavailable with the equipped weapon. Run `REPORT_USAGE=1 npm test -- tests/enemyClasses.test.ts --reporter=verbose` to collect the counts.

| Origin | Promotion | Role | Skill uses at 10 / 20 / 40 |
|---|---|---|---|
| Fighter | Slayer | front | Sunder 8/6/6, Whirlwind –/5/5 |
| Fighter | Knight | front | Sweep 11/11/7, Guarded Strike 1/2/3, Shieldbreaker –/1/0 |
| Fighter | Battlemage | front | Sweep 2/2/2, Spellstrike 8/6/5, Lightning Bolt –/1/4 |
| Fighter | Templar | ranged | Sweep 8/4/6, Smite 6/6/6, Condemn –/0/0 |
| Fighter | Berserker | front | Sweep 11/8/7, Reckless Strike 0/3/2, Bloodthirst –/2/1 |
| Fighter | Ranger | front | Sweep 8/4/3, Charged Shot 2/3/2, Volley –/4/3 |
| Guard | Guardian | front | Shield Bash 0/0/0, Raise Shield 6/9/6, Hold the Line 8/5/4, Fortify 10/10/8, Challenge –/9/6 |
| Guard | Knight | front | Shield Bash 0/0/0, Raise Shield 7/10/7, Guarded Strike 10/10/10, Shieldbreaker –/0/1 |
| Guard | Sentinel | front | Shield Bash 0/0/0, Raise Shield 2/5/3, Confront 5/7/7, Pin –/9/7 |
| Guard | Paladin | front | Shield Bash 0/0/0, Raise Shield 12/12/13, Aegis 9/10/9, Judgment Strike –/0/0 |
| Guard | Runeknight | front | Shield Bash 0/0/1, Raise Shield 7/5/6, Elemental Shield 5/4/4, Stone Wall –/6/5 |
| Guard | Outrider | front | Shield Bash 0/0/0, Raise Shield 4/7/7, Charge 9/11/11, Ride Through –/0/0 |
| Scout | Assassin | striker | Stealth 3/5/3, Blink Strike –/7/5 |
| Scout | Trickster | striker/ranged | Stealth 2/0/0, Ice Illusion 10/9/9, Frost Shards –/6/6 |
| Scout | Chronomancer | striker | Stealth 3/3/1, Haste 2/2/2, Time Slip –/0/0 |
| Scout | Ranger | striker | Stealth 4/2/2, Charged Shot 5/2/2, Volley –/3/3 |
| Scout | Outrider | ranged | Stealth 3/3/2, Charge 3/1/1, Ride Through –/0/0 |
| Scout | Beastmaster | front | Stealth 3/2/2, Pounce 2/3/3, Lifeshare –/0/0 · companion Pounce 1/1/2 |
| Mage | Archmage | ranged | Flame Cross 4/4/4, Firestorm 5/4/2, Hex –/0/0 |
| Mage | Runeknight | ranged | Flame Cross 9/6/6, Elemental Shield 7/2/2, Stone Wall –/2/3 |
| Mage | Battlemage | ranged | Flame Cross 6/6/6, Spellstrike 6/5/3, Lightning Bolt –/0/1 |
| Mage | Trickster | ranged | Flame Cross 9/5/5, Ice Illusion 10/4/4, Frost Shards –/3/3 |
| Mage | Sage | ranged | Flame Cross 8/4/5, Dispel 0/1/0, Cleansing Fire –/4/3 |
| Mage | Summoner | ranged | Flame Cross 5/5/5, Summon 3/4/3 · companion Flare 0/0/0, Ice Spike 1/0/0, Detonate –/1/0, Frost Nova –/0/0 |
| Acolyte | Priest | support | Mend 0/0/0, Sanctuary 6/6/12, Prayer –/0/0 |
| Acolyte | Paladin | support | Mend 0/0/0, Aegis 9/8/9, Judgment Strike –/0/0 |
| Acolyte | Sage | support | Mend 0/0/0, Dispel 0/0/0, Cleansing Fire –/5/7 |
| Acolyte | Templar | support | Mend 0/0/0, Smite 7/7/6, Condemn –/3/2 |
| Acolyte | Warden | support | Mend 0/0/0, Lifelink 3/4/5, Sacrifice –/0/0 |
| Acolyte | Chronomancer | support | Mend 0/0/0, Haste 4/3/2, Time Slip –/1/1 |
| Monk | Juggernaut | front | Recovery 3/2/4, Body Slam 9/8/6, Bull Rush –/4/4 |
| Monk | Sentinel | front | Recovery 0/0/0, Confront 22/8/10, Pin –/8/8 |
| Monk | Summoner | front | Recovery 4/2/3, Summon 4/6/5, Ice Spike –/0/0, Frost Nova –/0/0 · companion Flare 0/0/0, Ice Spike 3/2/–, Detonate –/1/2, Frost Nova –/0/–, Rockfall –/–/1, Bastion –/–/2 |
| Monk | Berserker | front | Recovery 4/3/3, Reckless Strike 2/2/3, Bloodthirst –/6/4 |
| Monk | Warden | support | Recovery 2/3/2, Lifelink 4/8/5, Sacrifice –/0/0 |
| Monk | Beastmaster | front | Recovery 2/2/2, Pounce 2/3/3, Lifeshare –/0/0 · companion Pounce 3/2/2 |

### Never used

These are readings of the two idle seeds. A waiting player seldom inflicts damage or supplies a harmful effect for the enemy to clear.

| Window | Origin and skill | Likely reason |
|---|---|---|
| 10 | Fighter Berserker, Reckless Strike | The HP price made ordinary attacks and Sweep more attractive. |
| 10 | Both Sages, Dispel | Few removable effects or injured allies. Mage used it later at 20. |
| 20 and 40 | Fighter Templar, Condemn | Few harmful effects to amplify it. Sweep and Smite could reach multiple units. |
| 20 and 40 | Both Paladins, Judgment Strike | Almost no incoming attacks or missing HP to build the store. |
| 20 and 40 | Both Outriders, Ride Through | It needs an open landing beyond the target. Charge offers a larger single hit against the back row. |
| 20 and 40 | Scout Chronomancer, Time Slip | The team had few valuable cooldowns and no offensive countdown to land. |
| 20 and 40 | Both Beastmasters, Lifeshare | The waiting party left the Wolf at full HP. |
| 20 and 40 | Mage Archmage, Hex | Immediate area damage competed against a debuff without a follow-up in the same decision. |
| 20 and 40 | Acolyte Priest, Prayer | Little friendly healing available and a risk of healing opponents. |
| 20 and 40 | Both Wardens, Sacrifice | Few injuries or effects to clear in exchange for HP. |
| 20 and 40 | Both Summoners, Frost Nova and Chain Lightning. Mage Summoner, Bastion | Ice bodies rarely had adjacent groups worth the cost. No Lightning body took a turn and only Monk fielded an acting Earth body. Both origins used Detonate at 20. |

Some level-19 actions appeared at just one of the higher levels. Fighter Knight used Shieldbreaker only at 20, Guard Knight used it only at 40 and Mage Battlemage used Lightning Bolt only at 40. The table distinguishes those from skills unused at both levels.
