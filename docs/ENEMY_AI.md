# How enemies choose a turn

The Proving Ground uses `scored`. Other battles default to `priority` and retain the original decisions. The switch does not grant skills. Enemies still promote to pure classes, gain their stat steps and skip the level 16 and 19 steps.

## One decision at a time

Keep the board's unit order. For the next standing enemy, try staying put and every reachable destination. Try each ordinary attack, legal skill aim or wait there. Also try acting first and then moving wherever the rules still allow. A stance can include a choice of facing. A countdown can follow a target or aim at the floor.

These trials use the battle engine's own movement, targeting, combat and turn completion. They include double hits, wards, shields, friendly fire, cooldowns and restrictions such as Challenge. Hidden opponents cannot be singled out and are omitted from target values and positioning. An area attack can still catch them. Only the chosen result becomes the live board. The next enemy sees that board. There is no search through future turns.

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

An existing or blocked effect adds nothing. The countdown estimate uses the release preview from the final position. It discounts the projected impact, leaving movement, immediate costs and exposure at full weight. For exposure, take one ordinary attack per visible player unit, using its best reachable damage, including a possible second hit. The attack must be possible through the intervening units and rubble. Count the protection of a stance even when it is part of another action. Setup points favour getting ready on a quiet turn and are small compared with landing a hit.

## Position

Read the unit's kit and stats on the current board. A healer or protector is support. Of the rest, an attack or damage skill reaching two or more squares makes a ranged unit. A shield stance or a place in the upper half of standing teammates by durability makes a front-liner. Durability is maximum HP times one plus the sum of Defense and Resistance divided by 100. Equal durability gets the same rank. Everyone else is a striker.

Use grid distance to the closest visible player. All the following percentages use the **acting unit's** maximum HP.

| Role | Position points |
| --- | --- |
| Front-liner | +2% per square of advance, +3% per adjacent ranged or support teammate |
| Ranged or support | +5% with a front-liner or striker closer to the player |
| Ranged | +3% with an opponent at exactly ordinary attack range |
| Support | +3% with a hurt teammate inside healing reach |
| Any role without a damaging result | +1% per square of advance, −5% per square more than two ahead of the leading front-liner |

Retreat reverses the advance term. With no standing front-liner there is no penalty for getting ahead. The score does not force an advance. For example, the optional level 10 Fighter, Guard and Acolyte lineup can stay outside a waiting party's reach for 30 turns because the exposure cost outweighs closing the gap.

## Variety and replay

Keep every score within the larger of two points and 10% of the absolute best score. The leading score comes first. Equal scores favour downs, damage, lower remaining target HP and shorter moves, with stable enumeration order for remaining ties.

A single choice needs no random draw. Otherwise a Mulberry32 draw in [0, 1) raised to the sixth power selects a fraction of the way down the band. This favours the best-scoring choices while leaving every entry possible. The power is a data setting. No movement destinations are pruned. Route searches and repeated exposure calculations are reused within the decision.

Start battle draws a 32-bit seed. Try again keeps the seed and restarts at draw zero. Returning to Prepare starts a fresh run. Keep both `enemySeed` and `enemyDraws` with a saved battle board. Replaying the same formation and player actions from the same seed reproduces the choices. The saved lineup is independent of a battle's seed.
