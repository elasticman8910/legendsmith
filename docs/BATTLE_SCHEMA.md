# BATTLE_SCHEMA.md

The contract between the Story Layer (LLM) and the Battle Engine.
**This is the seam that makes the battle engine detachable.** Only the optional deployment rectangle uses grid coordinates. Sprite names and pathfinding details stay out of this schema.
The translator describes *intent*; each engine interprets it.

Version this file. Any change to the schema is a versioned change to the whole game.

---

## 1. Inbound: Battle Setup Config

Produced by the Inbound Translator (LLM output → validated JSON).
Consumed by the Battle Engine.

```json
{
  "schema_version": "1.2",
  "deployment": { "columns": [2, 7], "rows": [8, 9], "ambush": false },
  "narrative_context": "One-sentence human-readable summary, for debugging only",

  "environment": {
    "tags": ["narrow", "high_fall_risk", "low_visibility"],
    "weather": "rain"
  },

  "mechanics": ["fog_of_war", "collapsing_terrain"],

  "units": [
    {
      "id": "orc_captain",
      "roster_ref": "unit_orc_warlord",
      "faction": "enemy",
      "disposition": "enraged",
      "stat_mods": { "attack": 1.25, "defense": 0.85 },
      "behavior": "aggressive_charge"
    },
    {
      "id": "orc_traitor",
      "roster_ref": "unit_orc_grunt",
      "faction": "ally",
      "disposition": "desperate",
      "behavior": "protect_hero"
    }
  ],

  "objectives": {
    "win": [{ "type": "defeat_target", "target_id": "orc_captain" }],
    "lose": [{ "type": "unit_dies", "target_id": "hero" }]
  },

  "exit_triggers": [
    {
      "condition": "hp_below_pct",
      "target_id": "orc_captain",
      "threshold": 0.2,
      "action": "flee_battle"
    }
  ]
}
```

### Field rules

- **environment.tags** — abstract descriptors only. The engine maps tags to a
  concrete map from its library (e.g. `narrow` + `high_fall_risk` → rope bridge map).
  The LLM never names a map file.
- **mechanics** — must be drawn from `MECHANICS_REGISTRY` (see §3). Unknown
  entries are dropped by the validator, never passed through.
- **roster_ref** — must exist in the unit roster library. The LLM picks from a
  provided list; it never invents units.
- **stat_mods** — optional positive multipliers for `hp`, `attack`, `defense`, `magic`, `resistance`, `speed`, `move` or `range`. Apply each multiplier after rounding the grown stat. Round each product to the nearest integer, with halves rounded up. The minimum is zero for Magic and Resistance and one for every other stat.
- **disposition** — one of a closed vocabulary (`enraged`, `cowardly`, `desperate`,
  `calm`, `fanatical`, ...). The engine translates disposition into stat mods
  and/or behavior defaults; explicit `stat_mods`/`behavior` override.
- **behavior** - optional, one of the behaviors in data/vocab.json: aggressive_charge (default), keep_distance, hunt_target, hold_ground. A behavior the engine has no rule for acts as aggressive_charge.
- **objectives / exit_triggers** — closed vocabulary of condition and action
  types. New types = schema version bump.
- **objectives** — each objective requires `type` and only the fields listed below.
  Any matching objective on a list is sufficient. Defeat takes priority over victory.
  - `defeat_target` requires `target_id`. The named unit must be downed, defeated or have fled.
  - `unit_dies` requires `target_id`. The named unit must die. In Fainted, defeat counts as death for this goal.
  - `defeat_all` takes no additional fields. In `win`, every enemy must be defeated
    or have fled. In `lose`, the same applies to every ally.
  - `survive_turns` is allowed only in `win` and requires a positive integer `turns`.
    Victory occurs after both phases of that turn if the battle is still
    undecided. The turn count does not advance.

### Deployment in version 1.2

Version 1.1 still loads without `deployment`. In 1.2 the entire object is optional. Its optional `ambush` flag defaults to false. Provide both `columns` and `rows` or neither. Each pair gives inclusive, ascending integer bounds on the zero-based grid, starting at the top left. Reject out-of-bounds rectangles, insufficient space and any overlap with an enemy start, even in an ambush.

The default zone spans columns 2–7 and rows 8–9. With more than 12 allies it widens to columns 0–9 on those rows. Keep ordinary ally placement whenever it fits. Otherwise centre each row from the bottom of the rectangle in config order, rounding left. A custom zone never widens automatically.

Start requires exactly one distinct zone tile per ally. Only allied coordinates change. Enemy positions, turn-one resources, the empty log and the summary contract are unchanged. Formation spends no turns. The player sees enemies before starting unless `ambush` is true.

### Scaled practice battles in version 1.4

Version 1.4 replaces 1.3. Set `schema_version` to `"1.4"` in the battle and its index entry. The index requires a default `level` (1–40), default `party.max` (1–8), `tuned` with inclusive `min` and `max` (1–8, in order), a nonempty `stash`, `item_slots: 2`, `enemy_ai: "scored"`, `second_hit: true`. Playable entries omit `defeat_rule`. Tuning records the balanced sizes. The builder accepts every size from 1 through 8.

Each unit has a unique `id`, a `roster_ref` and a `faction`. Ordinary ally slots and enemies use class IDs from `data/test_party.json`. Ally slots give the initial picks in file order. Take the first N for size N. An ally with `guest: true` uses a known roster entry, joins at battle level and takes no selection or item slot. Guests are controllable. A standing guest cannot prevent defeat when all party members are out.

| Enemy field | Rule |
| --- | --- |
| `name` | Required display name. Number duplicates in file order after filtering. |
| `joins_at` | Integer 1–8, default 1. Include this enemy when selected size reaches the threshold. |
| `level_offset` | Signed integer, default 0. Add to the party level and clamp to 1–40. |
| `promotion` | Optional saved promotion key such as `unit_scout:ranger`. If omitted, train from level 1 for the pure path if it supports the weapon, otherwise for the first compatible path in promotion file order. Pure paths also accept the roster ID or an explicit key such as `unit_monk:juggernaut`. |
| `weapon` | Optional. The starting and promoted classes must both allow it. |
| `steps`, `beast` | Optional choices for stat steps 13 and 22 and the Beastmaster companion. Use Prepare's validation and defaults. |

The shared `scaledBattle` function filters slots before placement. It builds each enemy separately by ID, even when roster references repeat. The path trains one or two stats from the start. Apply the class, gear and earned steps only once the unit qualifies. Reject invalid gear with the unit ID. Unknown fields, `disposition`, `behavior` and `stat_mods` are invalid. At least one enemy must join at size 1. Validate references against the whole file, require every enemy win target at size 1 and drop conditions and exit triggers for omitted enemies. Bringing fewer picks never changes the enemy lineup.

Practice saves keep the selected level and `enemy: { size: N }` alongside the usual party preferences. The enemy list itself comes from the file. Saves without valid settings use the index defaults. For an ambush, send only the allied setup and readable goals through Prepare and formation. Start battle sends the indexed ID, size and level to the server, which checks all three and returns the matching enemies, objectives and exits.

### Story encounters

Story mode accepts every non-retired 1.4 battle, including Slay the Brute. It shares practice scaling, formation, scored enemies and Speed hits. The story supplies the maximum lineup size, an optional level override, ordered members, guests and its saved stash. The maximum sets enemy numbers even on the Battle ahead card, which fields only the protagonist from a named party. Practice ambushes check battle ID, size and level. Published story reveals take story and scene IDs, then read the fight from the server catalog. The browser never supplies a cast.

### Story encounters

A story 1.9 encounter compiles to the same scaled configuration. A Scout or Fighter cast entry with a bow needs no explicit promotion. Both train toward Ranger. See [the story format](STORY_SCHEMA.md#encounters-and-talk) for the author fields. Use the lineup maximum N even if fewer members take part. The numbers come from `data/encounter_difficulty.json`. Clamp levels to 1–40 and cap the cast at 20.

| Difficulty | Count | Level adjustment | Leader |
| --- | --- | --- | --- |
| easy | N − 1 at fight levels 1 and 2 (minimum 1), otherwise N | −2 | −2 |
| even | N | 0 | 0 |
| hard | N + 1 | −1 | −1 |
| horde | N + 3 | −4 | −4 |
| mini-boss | N | 0 | +2 |
| boss | N | −1 | +4 |

When the fight level plus the band’s offset falls below 1, subtract the band’s optional `fewerAtFloor` from the count, keeping at least one enemy. The player’s enemy level shift does not affect this check.

Trim from the end, first ordinary entries and then named characters. Always keep the leader. If there are too few entries, repeat ordinary entries in order until full. With nobody eligible to repeat, use the shorter list. Characters keep their IDs. Assign the rest `enemy_1`, `enemy_2` and so on, skipping reserved character IDs. A leader goal uses `defeat_target`, survival uses `survive_turns`, and each required standing guest supplies a loss target. Fleeing uses the usual below-25% exit.

Wild cast entries use the beast ID as the encounter roster reference. Only encounter compilation permits this reference. Each fielded wild enemy has `wild: { kind, leader }`, its own initiative and down count, and no owner, companion or creature record. Its role or species supplies the displayed name, numbered on duplicates. It skips personal name and face selection. A wild leader gains 50% max and starting HP after growth, rounded to the nearest integer with halves up.

Wild enemy rows in summary 1.4 add `kind`, `leader` and `downAtVictory`. The last flag distinguishes a down count still running when victory settled the enemy from a count that had expired. The existing final fate and death log still apply.

### Personal names

Pick the first available name from `data/unit_names.json` starting at the integer face seed modulo the list length. Reserve story names, You and names already in use. The seed comes from battle and unit IDs for catalog enemies, or story, scene, original cast index and repeat number for encounters. Combat random draws remain independent. A catalog enemy's former label without its number becomes its display role. An unnamed encounter opponent defaults to its class label. A tied character uses the story name and only an explicitly supplied role. These labels have no effect on tactical roles.

Each member carries a field ID, roster reference, optional starting weapon and optional setup. The battle side resolves training and gear for each member separately and keys item slots and companions by field ID. The protagonist uses `hero`, other members use character IDs, and guests keep their file IDs. These IDs carry through to `unit_fates`. A party wipe loses even with a guest standing. A down protagonist can be revived. In Standard a `unit_dies` goal makes permanent protagonist death a loss.

The strict setup accepts optional `promotion` (key or explicit null), `weapon`, `beast`, `focus` (one or two stats), `steps` (13 and 22) and `items` (two item IDs or nulls). Use a saved weapon if legal, then the starting weapon, then the class default. For a member without progress, a missing promotion uses the default path. Prefer the pure path if it accepts that weapon, otherwise the first compatible path. Train for that path unless focus is set. Ignore choices unavailable in this fight without discarding them.

### Optional member progress

The internal `FieldMember` input to `fieldMembers` accepts an optional `progress` object.
This is a battle helper input only. Current callers omit it. Story files, saves,
battle files and summaries keep their existing formats.

```json
{
  "level": 9,
  "growth": [
    { "from": 1, "focus": ["attack"] },
    { "from": 6, "focus": ["speed", "hp"] }
  ]
}
```

Both objects are strict. The level and every `from` are integers from 1 to 40.
The history holds 1 to 40 segments, starts at 1, increases strictly and cannot
extend beyond the current level. Each focus names one or two distinct growing
stats. Keep each segment an object so a later growth mode can add an optional
field for points assigned per level. No such field is accepted yet.

A segment begins at the level where training was chosen. Its first gain is
the step from `from` to `from + 1`. The example gives five steps under Attack
and three under Speed and HP. Sum the original stat's whole sixtieths across
all completed steps before applying the usual tree grants, rounding and
modifiers. Keep exact Speed. Use `setGrowthFocus` to change the history.
A changed focus replaces any segment at that level and drops later segments.
Selecting the same stats in either order leaves the entire history intact.

With progress, ignore `setup.focus`. Use the member's level and history to
check the saved promotion before tree grants. Apply only a qualifying explicit
choice. Missing, null or unavailable choices leave the starting class and its
usual weapon fallback. Keep the setup and growth unchanged. Use the member's
level for tree steps and companions. Without progress, use the fight level and
the existing focus and promotion defaults. The fight's `fixedLevel` still
controls Prepare and reveals. Guests keep the fight level and enemy levels
retain the encounter's existing adjustments.

### Retired battles

An index entry with `"retired": true` has no picker link or generated page. Its standalone address shows “Battle not found”. Keep the file and its index entry available to `loadBattle` for rules tests. Story mode refuses retired entries. The four former story encounters live only in test fixtures.

### Facing and routes

Each unit has a runtime `facing` of `up` (toward row 0), `down`, `left` or `right`. Sweep records its facing on the internal cast event. The config and summary stay unchanged. The front tiles are the tile ahead and its two lateral neighbours. The rear tiles mirror them behind the unit. Both sets omit off-board tiles.

- At battle start, after any reveal, face the nearest standing opponent by column plus row distance. Break ties in unit order. Turn along the larger axis, vertically on a tie. With no opponent, allies face up and enemies down.
- Taps, double taps, approaches and enemy moves take a shortest legal route. From the destination, count each standing opponent in one direction along the larger axis, vertically on a tie. Face the largest group. Break ties by the nearest member’s column plus row distance, then by up, down, left, right. With no standing opponents, face along the last step.
- An ally can instead follow a drawn route of up to Move orthogonal steps. Use normal passage rules, including allies, downed units and passing through opponents after Stealth. Revisiting a tile trims the route to that point except during a Chill Step pass-through move. A valid release on the final empty tile moves the unit and faces it along the final step. Both ways of moving use the same action, automatic Wait and Undo rules. Undo restores position and facing.
- Attacks, skills and items face the aimed unit or tile at use time, even on interception. Use the larger axis and keep the current axis on exact diagonals. Self-use, waiting, taking a hit, being pushed or receiving an effect preserve facing. Sweep uses the front tiles for its arc. Raise Shield protects against physical hits arriving through those tiles.

### Team turns

Use each side’s mean displayed Speed across its starting units, including any modifiers. Compare the unrounded averages. The faster side becomes `firstMover`, with ties going to the player. Ambushes conceal the order until the roster is revealed. They use the same calculation.

Turn 1 opens with that side’s phase. Keep the order through casualties and revivals. The second phase ends the turn. Check down counts and immediate outcomes before survival, then advance the turn number only if another turn begins. The summary retains the turn of the outcome, even when the battle ends in the opening phase.

The unit’s own phase starts count cooldowns and phase-based channels. The Archmage counts completed unit turns after the casting phase. Its own phase ends count downed time and silence. If silence lands during the target’s own phase, it covers the rest of that phase and the entire next one. Otherwise it expires after one phase of the target’s side. Undo of a channel start closes at the end of the casting phase.

### Validation policy

Every inbound config passes through a code validator before the engine sees it:

1. Schema-valid JSON → proceed.
2. Recoverable errors (unknown mechanic, missing optional field) → strip/default,
   log a warning.
3. Fatal errors (unknown roster_ref, no win condition) → retry the LLM once with
   the error message; on second failure, fall back to a generic encounter template.

The engine itself must **never** receive an unvalidated config.

---

### Actions and defeat rules

Only retired index entries may declare `defeat_rule`. Legacy `fainted` and `death` rules remain for fixtures. Practice stores the chosen mode with the lineup at Start battle. Missing modes default to Standard. Stories take their mode from the browser save. The browser applies it after fielding members, guests and beasts. Only a Standard story with a fielded hero adds a hero death goal. Hidden formations keep that goal across reveal and retry without sending the enemy roster early.

All practice stashes contain two Smelling Salts and four Healing Tonics. Smelling Salts revive an adjacent ally at half its effective maximum HP. Recovery, Stealth and raised shields stay cleared after revival.

| Rule | At zero HP | When `unit_dies` fires |
|---|---|---|
| `easy` | Allies go down on their tile indefinitely. Enemies follow the counted rule. | Only on death |
| `fainted` | Remove the defeated unit immediately, as in the original battles. | On defeat |
| `downed` | Spend one down count immediately. At zero the unit dies outright. Otherwise it goes down on its tile. | On death |
| `death` | The unit dies and leaves immediately. | On death |

Standard uses `downed`. Counted units begin with three. For these units, each fall
and each phase end spent down on the unit's own side costs one. The count
only increases through a successful vigil. A downed unit counts as defeated for `defeat_target` and `defeat_all`. It
cannot act, receive attacks or healing, or intercept a shot. Either side can
pass through its tile, but nobody can stop there. Enemies ignore downed units.

After damage, resolve exits for standing units. If either side has nobody
standing, its down units with counts die immediately. Check losses before wins.
At ally phase end only counted down allies lose a count. At enemy phase end only
downed enemies lose a count. Remove units whose count reaches zero and resolve goals before
awarding a survival victory. Victory saves allies still down. Other counted down units left at battle end die. Easy allies, guests and their beasts have no count and remain alive on either result. Creature disappearance is unchanged. A death during this cleanup cannot cause a
different goal to fire.

Each unit has one move and one action per turn. An attack, skill or item spends the
action. All three follow `action_order` and `unit_commitment`. Undo can restore a
later move or wait but cannot reverse an instant skill or reset its cooldown. A cooldown
counts the user's own turns unavailable after the turn of use. A skill used
on turn one is ready on turn two with cooldown zero, turn three with cooldown
one and turn four with cooldown two. Store the registry value on use. Any
entry, including zero, blocks the skill. At the start of the user's own phase,
remove entries already at zero and reduce every other entry by one. A revived unit retains its tile, remaining down count
and current skill cooldowns. It can move and spend an action immediately in
its own phase, even if it had already acted before falling. Revives have no
separate limit. Only downed units can be revived.

The Skills sheet described in docs/ui/BATTLE_SCREEN.md sits over the action
row. A heal with only a full-health target is unavailable and displays
“Already at full HP”. Previews distinguish immediate death at count one
from a down and show the count retained on revival.

### Standalone lineup

A standalone entry in `data/battles/index.json` may include `"party": { "max": 4 }`. Its only field is an integer from 1 to 12 in earlier formats and 1 to 8 in version 1.4. This enables Prepare with one to `max` picks from `data/test_party.json` (1.0), whose `units` array lists twelve distinct, known roster IDs in order. The Proving Ground and all scaled practices use this option. Story lineups are independent.

The battle file supplies both default lineups. The Proving Ground uses one level for both sides, chosen from 1, 5, 10, 20, 30 and 40. Place the selection in party order, compute opening Speed from the effective stats and keep the objectives, bag, deployment and rules. A retry keeps the lineup, level and focus choices.

In The Proving Ground, at Start battle the browser stores `lineup` (chosen roster IDs), `level`, `focus`, `promotions`, `weapons` and `enemy` under `legendsmith:lineup:<battle-id>`. Read this preference only in the browser. Validate each field independently. Invalid picks restore the default allies. A missing level or a value outside the six choices restores level 1. Older arrays of roster IDs still load at level 1.

`focus` maps each party roster ID, including unchosen units, to a list of one or two distinct stats. Missing or invalid choices restore only that unit’s default. Older entries keep their valid lineup and level and start with the roster defaults. Story saves and battle files are unchanged.

### Enemy choice rule

The battle index accepts an optional `enemy_ai` of `priority` or `scored`. Without the field the existing priority chooser applies, including the specific enemy preferences described below. The Proving Ground uses index entry version 1.2 and opts into `scored`. Version 1.1 entries and the older battles remain readable.

Scored boards carry a numeric `enemySeed` and `enemyDraws` cursor. Preserve both when serializing a battle. Only a decision with more than one option in the top band advances the cursor. A fresh start from Prepare supplies a new unsigned 32-bit seed. Retry retains the seed and starts the cursor at zero. The lineup preference stores neither.

Scored battles also save `formedUp` and `quietPhases`, initially false and zero. During a phase, `enemyCouldAdvance` records whether anyone had a closer destination and `enemyPhaseStart` indexes the first log entry of the phase. These fields let a restored battle finish the phase exactly once.

The scoring registry `data/enemy_ai.json` version 1.4 sets the ally count for Howl, enemy count for Roar and enemy distance for Brood in `beasts`. Version 1.3 added hybrid `setup` points and the `summon` and `form` fractions of caster max HP. See [the values](ENEMY_AI.md#hybrid-setup). It retains `status.challenged` (0.2) for each Challenged player unit that could attack a teammate of the Guardian. It includes engagement multipliers for zero, one and two or more quiet phases alongside the HP, protection, cost, exposure, countdown, status, setup, position and selection weights. Setup entries use skill IDs and the status rates use battle-unit fields. See [enemy decisions and weights](ENEMY_AI.md).

### Enemy lineup in The Proving Ground

The optional `enemy` preference contains `chosen` (one to five distinct roster IDs) and uses the same `promotions`, `weapons`, `steps` and `beasts` formats as the party. For example, `unit_scout:beastmaster` can have `{"unit_scout":"hawk"}` in `beasts`. A missing or invalid selection restores the default five. Missing promotion choices, including older saves, default to pure. Derive `focus` from each selected path’s required stats, ignoring saved focus. Recheck eligibility and equipment at the shared level. Each side keeps independent choices, even for matching roster IDs. Enemies have no item slots.

Place enemies in test party order with the ordinary centred placement. Retain the original five IDs and use `enemy_` followed by the roster ID for additions. Compute first mover from the two deployed sides. Only the screen shuffles. The engine receives an ordered lineup.

### Promotions in The Proving Ground

`data/promotions.json` version 1.16 lists the choices for each starting class. Each entry names `base` and `variant` roster IDs, a promoted `name`, two uppercase `letters`, a nonempty list of distinct registry IDs in `skills` and optional `weapons`. A roster ID can appear once per promotion. The pure entry omits `hybrid`. Hybrid entries identify the choice with `hybrid` (for example `knight`).

`needs` contains a minimum `level` and a `stats` array of distinct growing stats, each with a `stat` and minimum `value`. A pure promotion checks one stat and a hybrid checks two. All thresholds must pass after focus growth, rounding and modifiers. Keep the roster ID, variant prefix and suffix, skills and growing stats. Append grants in order, then filter skills by equipped weapon.

| Class | Promotion | Needs | Skill |
|---|---|---|---|
| Fighter | Slayer (SL) | Level 10, Attack 35 | Sunder with an axe |
| Scout | Assassin (AS) | Level 10, Speed 17 | Backstab |
| Guard | Guardian (GD) | Level 10, Defense 17 | Hold the Line, Fortify |
| Mage | Archmage (AR) | Level 10, Magic 35 | Firestorm (`archmage_firestorm`) |
| Acolyte | Priest (PR) | Level 10, Resistance 17 | Sanctuary |
| Monk | Juggernaut (JU) | Level 10, HP 165 | Body Slam |
| Fighter | Knight (KN) | Level 10, Attack 33, Defense 11 | Guarded Strike |
| Guard | Knight (KN) | Level 10, Defense 16, Attack 28 | Guarded Strike |
| Guard | Sentinel (SN) | Level 10, Defense 16, HP 105 | Confront |
| Monk | Sentinel (SN) | Level 10, HP 155, Defense 11 | Confront |
| Guard | Paladin (PA) | Level 10, Defense 16, Resistance 11 | Aegis |
| Acolyte | Paladin (PA) | Level 10, Resistance 16, Defense 11 | Aegis |
| Mage | Runeknight (RK) | Level 10, Magic 33, Defense 11 | Elemental Shield |
| Guard | Runeknight (RK) | Level 10, Defense 16, Magic 28 | Elemental Shield |
| Fighter | Battlemage (BM) | Level 10, Attack 33, Magic 28 | Spellstrike and staff access |
| Mage | Battlemage (BM) | Level 10, Magic 33, Attack 28 | Spellstrike and sword access |
| Scout | Trickster (TR) | Level 10, Speed 16, Magic 28 | Ice Illusion and staff access |
| Mage | Trickster (TR) | Level 10, Magic 33, Speed 11 | Ice Illusion and dagger access |
| Mage | Sage (SG) | Level 10, Magic 33, Resistance 11 | Dispel |
| Acolyte | Sage (SG) | Level 10, Resistance 16, Magic 28 | Dispel |
| Mage | Summoner (SU) | Level 10, Magic 33, HP 88 | Summon |
| Monk | Summoner (SU) | Level 10, HP 155, Magic 28 | Summon |
| Fighter | Ranger (RA) | Level 10, Attack 33, Speed 11 | Charged Shot with bow only |
| Scout | Beastmaster (BS) | Level 10, Speed 16, HP 88 | Companion, Stealth, daggers or bow |
| Monk | Beastmaster (BS) | Level 10, HP 155, Speed 11 | Companion, fists and Recovery |
| Scout | Outrider (OR) | Level 10, Speed 16, Defense 11 | Charge, horse, sword or lance with shield |
| Guard | Outrider (OR) | Level 10, Defense 16, Speed 11 | Charge, horse, sword or lance with shield |
| Scout | Ranger (RA) | Level 10, Speed 16, Attack 28 | Charged Shot with bow only |
| Acolyte | Warden (WA) | Level 10, Resistance 16, HP 88 | Lifelink |
| Monk | Warden (WA) | Level 10, HP 155, Resistance 11 | Lifelink |
| Scout | Chronomancer (CH) | Level 10, Speed 16, Resistance 11 | Haste, staff only |
| Acolyte | Chronomancer (CH) | Level 10, Resistance 16, Speed 11 | Haste, staff only |
| Fighter | Templar (TE) | Level 10, Attack 33, Resistance 11 | Smite and staff access |
| Acolyte | Templar (TE) | Level 10, Resistance 16, Attack 28 | Smite and sword access |
| Fighter | Berserker (BE) | Level 10, Attack 33, HP 105 | Reckless Strike |
| Monk | Berserker (BE) | Level 10, HP 155, Attack 28 | Reckless Strike |

The lineup preference’s `promotions` list defaults to empty and includes unselected members. A bare roster ID still means the pure promotion. A hybrid uses `<roster ID>:<hybrid>`, for example `unit_guard:sentinel`, `unit_guard:paladin` or `unit_class_mage:runeknight`. Keep only the first eligible choice per unit. Recheck on load and every level or focus change. Players choose explicitly, including after regaining eligibility. Enemies use their configured path and default to pure.

#### Class trees in The Proving Ground

The promotion file maps class letters to a single tree in `trees`, shared across origins and variants. The promotion grants its signature skills at 10. Keys `13` and `22` are required stat steps. Optional keys `16` and `19` reference a passive and an active skill respectively. A fixed grant normally has a `stat` or a registry `skill` ID. The Summoner's fixed step 19 instead has `"creature_skills": ["detonate", "frost_nova", "chain_lightning", "bastion"]` in Fire, Ice, Lightning, Earth order. Attach these to the promoted owner's `creatureSkills` for the corresponding creatures and forms only. A choice wraps at least two grants of the appropriate kind in `choose`. Only hybrid stat grants currently use choices. The level 25 row has no grant.

Check promotion eligibility on ordinary growth first. Only promoted units receive grants at or below their level. A fixed stat grant adds 12 sixtieths of the starting class's level-one value. For a hybrid, compare both grants in points (5 HP equals 1 point). If one is below half the other, raise it to half, converting back to HP where appropriate. Keep amounts as whole sixtieths of a stat point, rounding a fractional sixtieth upward. Add both earned amounts to exact growth before rounding or applying battle modifiers. Saves keep stat names so previous choices get the corrected amounts automatically. Keep exact Speed for second hits. Both sides receive the passive at 16 and skill at 19 and use the normal equipment checks.

Skills 1.40 and promotions 1.15 add three more pure-class pairs.

| Passive at 16 | Active at 19 |
|---|---|
| `focus` reads `bonus` (0.1 per enemy) for a square and `solo` (2) for an isolated unit lock. Pass the lock through release so the landing area determines the bonus. | `hex` uses enemy targeting at range 4. Strip the helpful effects listed by Dispel, then use `hexedUntil` for the caster's side. Halve effective Resistance after bonuses using Sunder rounding. |
| `stalwart` prevents forced displacement and halves second-hit damage. | `challenge` is a range-zero radius-2 action. Store the Guardian ID in `challenged`, clearing it at the Guardian's next phase start or immediately on its fall. Check single targets and area coverage when choosing a damaging action, leaving existing channels alone. |
| `blessing` sets the Priest's Mend range to `reach` (3) when applying the tree. | `prayer` shares the radius-2 area and uses `"channel": {"opponent_turns": true, "fixed": 4}`. Only the initial count is fixed. Follow the Priest as the unit target, including on early release by Time Slip. Keep the usual channel vulnerability, deadline and interruption rules. |

Hexed and Challenged are harmful effects with no disable category. Spell Ward blocks their application, Condemn counts them and harmful-effect cleanses remove them. Prayer heals by Magic and clears all harmful effects on both sides, including Bleed and all chill stacks. Neither Prayer nor Challenge deals a hit or affects terrain.

Skills 1.39 adds three passive effect types and three instant physical area shapes. Their registry IDs are the tree grants for SL, AS and JU.

| Passive | State and timing | Active area |
|---|---|---|
| `executioner` | Add `bonus` when the enemy's HP immediately before this hit is less than half maximum. | `whirlwind` uses the axe's damage fraction by default. The `sword` and `lance` records supply a fraction and description. The centre is the landing. |
| `vanish` | Set `vanished` on a kill, log `assassin_vanish` with turn and unit ID and grant the Stealth skill's bonus. Reset the once-per-turn flag at the next friendly start. | `blink` uses an enemy square and a free landing. Resolve an ordinary attack from that landing and record the skill on the attack event. |
| `composure` | Mark `damagedSinceStart` on attack or skill damage. At each friendly start clear that flag or, if unmarked and standing, heal the configured fraction of max HP. Log `composure` with turn, unit ID and HP restored. | `rush` uses the chosen side relative to travel. Multiply starting HP by `shove` along the route and by the damage effect's `current_hp` at the finish. |

Whirlwind and Bull Rush emit cast events. Resolve each physical shield answer at the spin square or from the previous square of the run. For Blink Strike use the Assassin's landing. Blinded forbids Blink Strike, while both square aims remain available. Dazzled limits the aim to an adjacent square and leaves a spin's footprint intact. A Frozen Slayer can spend the turn spinning in place if Whirlwind is ready.

The optional lineup field `steps` maps promotion keys to independent choices by level, for example `{"unit_fighter:knight":{"13":"defense","22":"attack"}}`. Missing or invalid choices use the starting class's pure stat, even for variants. Ignore locked grants, and drop choices when their promotion is removed.

### Weapons in The Proving Ground

`data/weapons.json` version 1.5 contains a nonempty `weapons` array. Each entry has a unique `id`, a display `name`, nonempty `note` for Prepare, `attack_type` of `physical` or `magic`, `contact` of `melee` or `ranged`, positive integer `range` and `pattern` of `single` or `line`. Reject unknown fields. Optional roster and promotion `weapons` arrays contain distinct registered IDs. The current class list is complete. The first weapon is its default. Without a promotion list use only the roster’s first weapon. Older units without a loadout keep their existing Move, skills and reach.

Weapon and equipment entries have optional signed integer `move` (default zero). Add these modifiers to roster `stats.move` before promotion or promotion `move` (default 4) once promoted. Minimum equipped Move is 1. Daggers give +1, bow, staff and shield each give −1. Monk and Juggernaut start at 3, Chronomancer and Outrider at 5, all others at 4. Apply riding before chill.

Skill `requires` and `cannot_use_with` are optional nonempty arrays of distinct registered weapon or equipment IDs. One match satisfies `requires`. Any exclusion wins. An older `weapon` field means a single required weapon and cannot accompany `requires`. A skill with neither restriction is usable with any gear. Sweep and Guarded Strike require sword, Sunder axe, Backstab daggers, and Shield Bash, Raise Shield and Hold the Line shield. List unmet requirements only if some weapon in the current class can satisfy them.

Each lineup stores `weapons` by roster ID on both sides, including before promotion. Fighter and Scout starters and variants can select a bow. Keep a compatible weapon on class changes except when taking Slayer, which always starts with an axe. Missing or invalid saved choices use the current default. Explicit invalid weapons in scaled battle files fail validation.

For example, store `unit_fighter:battlemage` in `promotions` and `"unit_fighter":"staff"` in `weapons`. Both origins can equip sword or staff. A weapon supplies ordinary attack type, contact, range and pattern. Sword uses Attack against Defense and staff uses Magic against Resistance. Keep the roster attack type for units without equipment. A Fighter-born Battlemage needs the sword for Sweep. A Mage-born Battlemage can use Flame Cross with either weapon.

A single weapon targets one unit at range 1, or 2 for a staff. A line weapon projects its range in one cardinal direction. The lance covers the first two squares, clipped to the board. Aim at a standing, visible legal target on either square. Ignore interception. Hit all standing occupants including hidden bystanders, skipping allies when friendly fire is off. Each target uses its own ordinary physical damage, shield, Defense modifiers and Speed check. Resolve first hits nearest first, then surviving targets’ second hits in the same order. A multi-target thrust emits ordinary attack events in impact order and spends one action. Resolve the outcome once.

For a thrust approach maximize the number of opponents hit among lines that spare allies. Break ties in the usual distance and movement order. If every line hits an ally, use that same order. An enemy with a line weapon rejects friendly hits and maximizes total opposing damage. Inspection and Reach use the same cardinal pattern.

### Party bag

A standalone entry in `data/battles/index.json` may include a `bag` such as
`[{"id":"healing_draught","count":2},{"id":"smelling_salts","count":1}]`
for The Rearguard. Each registered item appears once with an integer count
from 1 to 99. Omission means empty. A scaled story encounter uses only its saved stash and two slots per member, even when the stash is empty.
The bag is separate from deployment.

In shared-bag battles all allies draw from the same bag. Enemies have no access. Each item uses
the same heal or revive effect and targeting as a skill. Confirm spends an
action and one item with no cooldown. Double-tapping the previewed item target also confirms. Remove a stack at zero. Undo never
restores spent items. A move that leaves a usable item keeps the action available.

### Carried items

The index remains an array. Existing unversioned entries keep the bag format. The Proving Ground uses entry version `"schema_version": "1.2"` with a required party, `"item_slots": 2` and a nonempty `stash` of unique registered stacks using the bag count limits. A stash and a bag are mutually exclusive.

Each ally has a pair of `slots` containing item IDs or null. Enemies have none. On use clear only the first matching slot. Each retry uses the original selection. The summary totals the carried items used and left, excluding unassigned supplies.

At battle start the existing standalone lineup key stores `slots` keyed by roster ID. Missing slots data deals the default hand-out. Restore in party order then slot order, dropping unknown or excess copies and ignoring absent units.

### Story mode enemy levels

For indexed battles, encounters and quests, accept an integer shift from
−2 to 2, default 0. Clamp fight level plus enemy offset to 1–40 first.
Add the shift to this visible rank and clamp again to 1–40.
Use that level for stats and the owner's level for its companion. Choose
the build at the original clamped rank, including promotion, weapon, focus,
class steps, skills and beast abilities. Keep the party, guests, positions,
names, goals and fight level unchanged. Validate again on reveal. Ambush
previews omit enemy units, counts and dialogue.

## 2. Outbound: Battle Summary

Version 1.4 includes optional `enemy_shift` for a nonzero shift only.
Omit the state field `enemyShift` and the summary field for Same.

Produced by the Outbound Translator (telemetry → compressed payload).
Consumed by the Story Layer.

```json
{
  "schema_version": "1.4",
  "units": [
    { "id": "orc_captain", "name": "Gethan", "role": "Captain", "class": "Guard", "faction": "enemy", "fate": "fled" },
    { "id": "orc_traitor", "name": "Tylna", "class": "Scout", "faction": "enemy", "fate": "dead" },
    { "id": "hero", "name": "You", "class": "Fighter", "faction": "ally", "fate": "standing" }
  ],
  "items_used": [],
  "items_left": [],
  "outcome": "victory",
  "turns": 12,
  "key_events": [
    { "tag": "fled", "unit_id": "orc_captain", "detail": "escaped at 18% HP" },
    { "tag": "environment_kill", "unit_id": "orc_traitor", "detail": "fell from the bridge" },
    { "tag": "near_death", "unit_id": "hero", "detail": "survived at 3% HP, turn 6" }
  ],
  "unit_fates": {
    "orc_captain": "fled",
    "orc_traitor": "dead",
    "hero": "standing"
  }
}
```

### Field rules

- All battles emit version 1.4. Readers still accept 1.3 without the roster. The new `units` array lists fielded units with ID, name, optional role, class, faction and fate, including companions. Include both item arrays even when empty. List used counts by first use and remaining stacks in bag order.
- In version 1.4, a row in `units` may also have a `condition`. Existing summaries without it remain valid. On either outcome in every mode, only the player’s own party members qualify. Omit the field for guests, creatures, companions, beasts, horses and enemies.
  - Use `downed` for a living member whose final fate is `down`. Omit the field for `dead` and `fled`.
  - Use `wounded` for a standing member whose final HP divided by final maximum HP (including gear) is at or below the `wounded` share in `data/conditions.json`. Compare without rounding. Healing above that share clears this reason.
  - A standing member who previously fell is also `wounded`, even at full HP. Read the full log before ranking events. Use the same fall markers on attacks and cast hits as for `unit_downed`. A `revive` event or an `item` event with a revive effect also proves a fall, including one caused by Bleed.
  - Otherwise omit `condition`. The campaign decides how to use it.
- Rank up to six `key_events` by drama, then earliest turn and log order. Each ally still down contributes a `unit_downed` candidate ranked with an ally death, for example “went down to Gethan on turn 4”. Use the last fall. For an objective lost when the Villager goes down, use `objective_failed` instead. The closed tag list lives in data/vocab.json.
- `unit_fates` gives every participant’s final state. Use `standing` for a survivor on their feet, including after revival, `down` for a living unit still down on either outcome, `dead` for a death and `fled` for an exit. Creatures and companions stay outside this list.
- No raw telemetry, coordinates, damage numbers, or turn-by-turn logs ever
  reach the story layer.

---

## 3. Registries (single source of truth)

Five data files define what the LLM is allowed to reference. The inbound
translator prompt is generated FROM these files — never hand-written separately,
or they will drift apart.

- `data/mechanics_registry.json` — available mechanic modules + short descriptions
- `data/unit_roster.json` (1.16) — units, roles, class stats, optional focus and a unique list of known skill IDs per unit. The Bandit Mage has Flame Cross. The Bandit Sorcerer has Firestorm and the Bandit Archer has Silencing Shot.
- `data/items_registry.json` (1.2) — unique id, name, single-line description, range and a heal, revive or dispel effect. No current item dispels directly. All four items have range one. Healing Tonic uses `{"type":"heal","fraction":0.3}`. A heal fraction must be positive and at most one. Multiply by target maximum HP, round halves up and cap at full HP. Bandage restores 15% of max HP, Healing Draught restores 20% and Smelling Salts revives at 50% HP.
- `data/skills_registry.json` (1.42) — skills with a unique `id`, `name`, single-line `description`, integer `range`, `effect` and nonnegative integer `cooldown` counting unavailable own turns after use. Passives, Summon and creature spells omit cooldown. Optional `element` accepts `"fire"`, `"ice"`, `"lightning"` or `"earth"`. Flame Cross, both Firestorms, Flare, Detonate, Cleansing Fire and Spellstrike deal Fire. Ice Spike and Frost Shards deal Ice. Ice Illusion grants the ice attack for the equipped weapon.
- `data/vocab.json` — dispositions, behaviors, objective types, trigger conditions, actions, factions, environment tags, event tags

**Rule: if it's not in a registry, the LLM can't use it, and the validator
strips it.** Adding content to the game = adding registry entries, which
automatically expands what the story layer can request.

### Unit display names

Count each roster name separately on each side in battle config order. Only duplicates on that side get numbers starting at 1. When a base name occurs on both sides, prefix the enemy’s display name with “Enemy ” before any numbering. Keep those names throughout the battle, including the log and summary. Unit IDs stay unchanged.

The default lineup in The Proving Ground has Scout and Enemy Scout, with no numbers. In The Proving Ground, prefix every enemy even if its class is absent from the lineup. The Monk is always Enemy Monk. The legacy Bandit Ambush still has Bandit 1 and Bandit 2. Scaled battles use the names in the file. The six classes use two-letter board labels with a lower-case suffix for variants, followed by any number, as specified in `docs/ui/BATTLE_SCREEN.md`.

### Worn gear

`FieldMember.gear` is optional input to fielding. It never enters the battle
file, story file, save or summary. The strict `gearSchema` accepts only
these optional fields.

- `weapon` is a grade. Omit the piece for plain equipment.
- `armor` holds `grade` and optional `element` (fire, ice or lightning).
- `accessories` holds up to two objects with `kind` (power, guard, vigor or
  swift) and `grade`. Each kind may occur once.

Grades from weakest to strongest are `sturdy`, `fine`, `superior`, `exquisite`
and `master`. Piece keys use the grade name. The battle unit keeps its fixed
`gear` and the exact additions by stat in `gearGains`. Unit details show
each piece separately to one decimal place. Units without gear omit both
fields. See [balance](BALANCE.md#worn-gear) for point allocation.

Enemy equipment defaults off. When enabled, select the band in
`data/gear.json` using the unshifted rank. Weapon and armor change at the
band boundary. Power and Vigor follow after `enemy.accessoryLag` levels,
keeping the previous grade in the meantime or staying empty in the first
band. A lag of zero changes all four slots together.

Resolve promotion requirements without gear. After growth and tree steps,
add gear to exact stats before rounding and applying stat modifiers. Keep
the exact Speed bonus for second hits. When Swift is present the opening
comparison uses both teams' exact speeds. Otherwise use displayed speeds.

Element armor halves matching damage once, even with a matching shield or
rune. Apply this to direct hits, the elemental part of an imbued attack and
damage returned by a shield. Armor remains after a shield answers. Ground
and status damage use armor alone in the shared elemental calculation.
There are currently no damaging elemental tiles or recurring elemental
damage effects. Bleed has no element.

### Stats and damage

Every battle unit carries a runtime `level`, a whole number from 1 to 40. Reject any other level. Standalone battles without a party use level 1. Stories can override the indexed level. Version 1.4 supplies a default party level and enemy offsets. Roster files and summaries still omit them.

Roster 1.16 allows an optional `focus` list of one or two distinct stats drawn from `hp`, `attack`, `magic`, `defense`, `resistance` and `speed`. The twelve Proving Ground units have defaults. Each side can override them independently on Prepare. Apply the chosen focus for all levels.

Level 1 uses the original class value. For each subsequent level add whole sixtieths of that original value to each stat’s growth total. Add 4 for an unfocused stat (including every stat if focus is absent), 6 for a sole focus or 5 for each member of a pair. The exact stat is `base × (60 + total) / 60`. Move and Range never grow.

Keep the unrounded Speed as `exactSpeed` for the second hit. For displayed stats, round the exact value once, halves up, then apply any `stat_mods` as above. Units start at full effective HP. Damage amounts, healing and Recovery use the rounded, modified stats.

Each roster unit requires all eight integer stats listed under `stat_mods`, with the same minima. Speed determines the opening side for Team turns. The Bandit Scout is a melee unit with Speed 9 and no skills.

Roster version 1.4 adds optional `attack_type`. Without equipment an ordinary attack uses Attack against Defense for `"physical"` (the default) or Magic against Resistance for `"magic"`. Range, interception, friendly fire and the damage floor apply to both types.

A physical skill uses `max(1, Attack + bonus)`. It uses Defense as D. A magical skill uses Magic + power as X and Resistance as D. For ordinary attacks X and D are the corresponding attacking and defending stats. For each hit, deal `max(1, X - D, ceil(X / 4))`. Flat damage uses its amount directly, ignoring both defenses and the floor. For all forms, multiply the result by 1.5 and round up if the hit unit is channeling. Previews, enemy decisions and actual hits use this calculation for each target.

### Second hit

The battle index accepts an optional boolean `second_hit`, default false. Version 1.4 and The Proving Ground enable it. The Proving Ground defaults to Fighter, Guard, Scout and Mage against the same four and a Monk. It defaults to Standard, with `defeat_all` to win and no named lose objective. The new Mage is `unit_class_mage`. The original `unit_mage` is unchanged. Mage (`unit_class_mage`), Speed Mage, Acolyte and Magic Acolyte make ordinary magic staff attacks at range 2. Flame Cross keeps range 4 and Mend keeps range 1.

An ordinary physical or magic attack can hit twice, at any legal distance. Skills and items always resolve without a second hit. Use the actual hit unit after interception. If it survives the first hit, clamp `attacker.exactSpeed / target.exactSpeed - 1` to 0–1. Both speeds come from focus growth before rounding. Multiply that strength by `Attack - Defense` for physical attacks or `Magic - Resistance` for magic attacks. Round to the nearest integer, halves up. There is no floor on this second amount. Skip it if the result is nonpositive. Apply channeling vulnerability to each hit separately after rounding. Raise Shield does not reduce either magic hit.

Spend one action and record one internal attack event with `damage` for the first hit and optional `secondDamage` for the second. Enemy comparisons and final HP account for both hits. Resolve falls, exits and objectives once. The outbound summary uses the resulting HP and fate with no extra fields.

### Skill effects

Damage effects require exactly one of the five field combinations below. Extra fields and mixed forms are invalid.

Range and cooldown are nonnegative. Recovery, Stealth, Ice Illusion, both shield choices, Backstab, Fortify, Sanctuary and Elemental Shield require zero range. Aegis requires range 1. Healing may also use zero range for self.
Single-target damage follows attack range counting, interception and friendly fire. Apply
the effect to the actual hit unit and resolve goals just as for attacks.

| Effect | Value | Starting skill |
|---|---|---|
| `damage` | Flat positive integer `amount` | Knight's Shield Bash deals 5 at range 1, cooldown 1 |
| `damage` | Physical signed integer `bonus` added to Attack | Archer's Aimed Shot adds 3 at range 5, cooldown 2 |
| `damage` | Magical `magic: true` with integer `power` of zero or more | Flame Cross and Archmage Firestorm have power 0. The original Firestorm has power 2. An optional positive `multiplier` scales the hit after the minimum and Resistance, rounding halves up. |
| `damage` | Physical `fraction` above zero through one | Guard and HP Guard use `guard_bash` at half damage, range 1, cooldown 1 |
| `damage` | Physical `current_hp` above zero through one | Body Slam uses 0.2, range 1, cooldown 1 |
| `heal` | `scale: "magic"` heals another injured standing ally by the caster’s Magic, capped at max HP | Acolyte and Magic Acolyte use `mend` at range 1, cooldown 1 |
| `heal` | Positive integer `amount` for an injured standing ally, capped at max HP | Hero's Second Wind heals self for 8, cooldown 2 |
| `shield` | Damage multiplier `fraction` above zero through one, with `"end_turn": true` on the skill | Guard and HP Guard use `raise_shield` with 0.5, cooldown 0 |
| `shield` | Add `hold: true` to the shield effect | Hold the Line, fraction 0.5, cooldown 0 |
| `aegis` | Positive `fraction` up to one | Aegis, fraction 0.5, cooldown 1 |
| `elemental_shield` | Self only | Elemental Shield, cooldown 1 |
| `confront` | Range 0 and `end_turn: true` | Sentinel, cooldown 0 |
| `fortify` | With `stat: "resistance"`, a positive Resistance fraction up to one | Sanctuary, fraction 0.5, cooldown 1 |
| `fortify` | Positive Defense `fraction` up to one | Fortify, fraction 0.5, cooldown 1 |
| `arcane_edge` | Positive additive `bonus` | Battlemage passive, 0.25 |
| `chill_step` | No parameters | Trickster passive, one stack per crossing |
| `retaliate` | Positive additive `bonus` | Knight passive, 0.25 |
| `devotion` | Positive `fraction` up to 1 | Paladin passive, 0.5 of personal Resistance as a percentage |
| `hold_fast` | No parameters | Sentinel passive, once per battle |
| `backstab` | Positive additive `bonus` | Backstab, 0.5, passive |
| `recovery` | `fraction` above zero through one of maximum HP | Monk and Defense Monk use `recovery` with 0.2, cooldown 0 |
| `ice_illusion` | Leave a floor mark and ice the next ordinary attack | Trickster on either weapon, cooldown 1 |
| `summon` | Pay half maximum HP for an adjacent creature or take its form when unable to pay | Summoner, range 1, no cooldown |
| `flare` | Fire magic on four neighbours | Fire creature or form, range 0, no cooldown |
| `ice_spike` | 75% magic damage and one chill per landed hit | Ice creature or form, range 1, no cooldown |
| `tether` | Heal the owner for each creature | Summoner 16, passive |
| `detonate` | Fire magic within two steps, then sacrifice | Fire creature or form at 19, range 0, no cooldown |
| `frost_nova` | Two chill stacks around the caster | Ice creature or form at 19, range 0, no cooldown |
| `purify` | Add healing to dispels and cleanse on heals | Sage 16, passive |
| `cleansing_fire` | Counted Fire square with allied cleansing | Sage 19, staff range 4, cooldown 2 |
| `dispel` | Clear tagged effects on one square and remove ice illusions there | Sage, range 3 including self, cooldown 1 |
| `stealth` | Positive `bonus` applied to each ordinary hit | Scout and Attack Scout use `stealth` with 0.5, cooldown 1 |
| `revive` | `fraction` above zero through one of a downed ally's max HP, rounded to nearest integer with halves up and a minimum of 1 | Every original ally has Field Dressing at 25%, range 1, cooldown 1 |

For fractional damage, calculate one ordinary physical hit including its minimum. Multiply by the fraction, round halves up, and keep at least 1. Apply channeling vulnerability last. Skills never earn a second hit.

Only a single-target damage skill may add `"push": 1` beside its effect. After damage, move a standing target one tile directly away from the user unless the target has its shield raised or the destination is off the board or occupied by a standing or downed unit. Preserve the target’s move, action, cooldowns and channel. A spell following the target moves with it. Resolve exits and goals once after the push. The internal attack event records whether the push succeeded. A scaled heal records the actual HP restored.

An enemy Guard substitutes Shield Bash for its chosen attack only if ready, the target is adjacent to another standing caster on the Guard’s side and the landing tile is free. After checking the Priest’s adjacent support rule, an enemy healer that cannot defeat a unit this turn moves if necessary to heal the reachable teammate with the lowest HP fraction below half. Healing or casting Sanctuary completes exactly one unit turn for active countdowns.

### Sunder and Body Slam

Both target one adjacent standing opponent. Use the ordinary facing, shield, damage floor and channel rules. Neither gets a second hit. Each has cooldown 1.

- Sunder uses `bonus: 0` with `sunder: true` on the skill. Resolve the strike first. Then set the target’s expiry to the attacking side. Until that side’s next phase begins, halve the total Defense after bonuses, rounding halves up. Use this effective value for every physical Defense calculation including second hits, Sweep, Shield Bash and Body Slam. Keep Resistance unchanged. Further cuts refresh the expiry without stacking. Raise Shield only reduces the strike’s damage. The cut expires independently of the attacker’s survival.
- Body Slam substitutes current HP times `current_hp`, rounded halves up, for Attack. At 171 HP its strength is 34. Recompute at preview and resolution.
- Enemy Slayers check whether another standing teammate with an action left could land an ordinary attack on the chosen target after the Slayer moves. Include legal movement and interception. If so, prefer ready Sunder over an ordinary attack. Enemy Juggernauts use ready Body Slam only for strictly higher damage than the ordinary attack including both hits.

### Assassin and Guardian

Backstab checks the same incoming square as Raise Shield against the three rear tiles of the actual target. Add 50% to each qualifying hit, including the second hit. Add the Stealth attack bonus before rounding each hit halves up. Together they double damage. Enemy comparisons use the same calculation at each proposed position.

Hold the Line includes all Raise Shield effects and the same direction, Undo and expiry rules. It also holds the square directly ahead and both orthogonal flanks. An opposing mover can enter an empty held square but must end that move there, even after Stealth. It can still act. It may leave a held starting square. Allies move normally. This limit applies equally to dragged paths, attack approaches, Reach and enemy moves.

Fortify spends the action. Take half the caster’s own Defense at cast time, excluding any Fortify bonus but applying Sunder. Round halves up. Grant that bonus to the caster and standing allies one orthogonal step away. Keep the higher of overlapping bonuses. The bonus travels with recipients until their side next starts a phase. Add it before Sunder and leave Resistance unchanged. The caster can still move if it has movement left and can finish with either shield choice. Undoing that choice keeps the cast. Enemy Guardians use Hold the Line instead of Raise Shield. After moving without an attack they cast ready Fortify first if a standing ally touches them.

Sanctuary spends the Priest’s action and has cooldown 1. Snapshot half the Priest’s own Resistance without other Sanctuary bonuses, rounded halves up. Give it to the Priest and standing allies one orthogonal step away. Moving does not change recipients. Keep only the highest bonus until the next start of that side’s phase. It affects magic, including second hits and spells, and leaves physical damage unchanged. Enemy Priests with touching allies prefer a ready Mend on the injured neighbour with the lowest HP fraction, otherwise they cast ready Sanctuary.

### Knight and Sentinel

Guarded Strike requires a sword. The Knight can move first. Resolve one adjacent physical hit against an enemy using `bonus: 0`, without a second hit. The optional skill field `guard` is a positive multiplier up to 1 for adjacent physical strikes. Here `guard: 0.5` raises the usual shield toward the target after the hit, including push protection. The attack ends the turn and cannot be undone. Cooldown 1. Only a Guard starter has a separate Raise Shield choice.

Confront uses the Wait direction and Undo rules. It marks all four orthogonal neighbours regardless of facing. Opponents entering one by movement stop and may still act, including after Stealth. The starting square does not stop departure. A push has no extra effect. Use the same stop checks as Hold the Line in paths, attack approaches, Reach and enemy planning. Confront neither reduces damage nor blocks pushes. A fall or the next own phase clears it. Recovery and Stealth still process at that phase start.

At 16, Retaliate records distinct attacker IDs on the Knight when an attack or skill hits, including area, reduced and stopped hits. Add 25 percentage points against each marked source on each ordinary hit and skill until the Knight finishes its turn. At 19, Shieldbreaker requires a sword and uses `break_guard: true` with an ordinary strike. Ignore then remove Raise Shield, Guarded Strike's shield, Hold the Line, Confront, Fortify and Aegis. Keep all other protections and statuses subject to their normal reactions, including an Elemental Shield burn.

At 16, Hold Fast sets the Sentinel's HP to 1 on the first lethal blow of the battle. Check each hit separately, including friendly fire and reflected damage. Record use across revives. At 19, Pin uses `pin: true` and `fraction: 0.75`. Pinned is harmful and removable by Dispel. It prevents voluntary movement, including Ice Illusion movement and sword Spellstrike, until the target finishes its next turn. Attacking, casting other skills, using items, choosing stances and being pushed still work.

Both new active skills use one action, target one adjacent enemy, have melee contact and cooldown 2, and allow neither a second hit nor Undo.

### Paladin steps

**Devotion, level 16.** On every turn completion including automatic Wait, a stance and End turn, check the standing Paladin’s four orthogonal neighbours. Silence has no effect. Heal the standing wounded ally with the lowest current-to-maximum HP ratio, including creatures. Break ties by lower current HP. Separately keep vigil over the downed ally with the lowest down count. Resolve remaining ties up, down, left, right. Both amounts are the target’s maximum HP times personal Resistance times 0.5%, rounded half up, at least 1 and capped at maximum HP. The local `devotion` event identifies the source, any healed target and actual HP gained, and any vigil target. Undoing a Wait restores the units and log together.

The down count ticks normally. Cancel a vigil on separation, the Paladin falling, death or another revival. At the next own phase start, revive a still-adjacent, still-downed target under normal revival rules, restore one down count up to 3 only for a counted target and record a revival. Multiple vigils can revive a given unit only once.

**Judgment Strike, level 19.** The `judgment` flag requires a positive store. Use its full value as the attacking stat for one non-elemental magic hit with the usual quarter minimum, effective Resistance and Hold Fast. Sword reaches 1 with melee contact and staff reaches 2 with ranged contact. Physical shields and Defense bonuses do not reduce the damage. Elemental shields treat both as magic from the striking square. Spend the action and empty the store. Cooldown 1, no second hit or Undo.

Only a Paladin with Judgment Strike has a store. Start at zero, retain it across turns and clear it on a fall. Credit actual HP restored to allies by Mend and Devotion, including a vigil revival. Items do not contribute. For each hit, remove only the Paladin’s own Raise Shield or only its contribution to Aegis and compare damage using the same strike. Leave all other protections in place, including the next highest applicable bonus on either covered unit. Each positive difference goes to its source once. The store is battle state only.

At each gain, cap the new total at effective Defense plus effective Resistance. Use the higher of Fortify and Aegis before applying Sunder to Defense, and the higher of Sanctuary and Aegis on Resistance. If the store is already at or above this cap, leave it alone. Losing a bonus or becoming Sundered never removes stored power. Aegis still calculates its own grant from personal stats.

### Beastmaster and fighting companions

Roster 1.16 uses a separate `beasts` array. Each record has a unique `id` (one each of `wolf`, `boar`, `bear`, `hawk`, `spider` and `horse`), a `name`, level-1 `stats`, and ordered `steps`. Each step holds a `level` and an array of registry IDs in `skills`. Level 1 grants a passive then an ability. Levels 13 and 22 each grant one further skill, except for Horse which has just the first step. No ID repeats within a kind. The standalone lineup stores `beasts` keyed by the owner's roster ID. Missing or unknown choices default to Wolf. Unpromoting drops the choice.

For fighting beasts the passive `companion` grants a separate battle unit with its own name, battle level, stats, exact Speed, HP and cooldowns. Its `companion` holds the beast kind and owner ID. For beasts other than horses, allocate orthogonal neighbours after formation in up, down, left, right order. Try another assignment if a later beast would have no square. Require a free neighbour for each owner. The beast uses ordinary down counts and revival. It remains on the board if its owner falls. Dispel can clear effects but cannot remove the beast.

The group shares commitment and counts once at the last body's completion. Only the owner contributes to opening Speed, party fates and defeat cost. The owner's `borrowed` record retains the beast name and all unlocked skill definitions. Only a standing beast supplies active entries in the owner's skills.

Companions and wild enemies share the same level-based skill lookup. Apply all steps through the unshifted rank, including when an enemy shifts across an unlock. A companion uses its owner's training rank. Sharing suspends on a fall. Each holder keeps cooldowns, lethal protection and Brood use across suspension and revival.

Skills 1.42 adds Pack Tactics, Howl, Thick Skull, Rampage, Harry, Stoop, Venom, Brood, Roar and Unstoppable. Roar and Unstoppable use the existing Challenge and Hold Fast effects. Venom records `weakened` on the impact and the target. It is one harmful fraction, cleared at the end of the affected side's phase. A Spiderling is a non-elemental summoned creature with a bond to the actual summoner. When a companion summons, its owner's group still advances the clock only once. Spiderlings use normal summon and vanish events, never receive permanent fates and do not count toward defeat-all.

Fury reads its holder’s HP before a hit. Gore uses the charge area with zero bonus and `push: true` independent of weapon. Lurk initializes the usual Stealth state and Web applies Pinned through the target’s next turn without a damage event.

Skills 1.39 reuses `open_wound` for Rend and the `pin` flag for Maul. The `pounce` area takes a positive strike `bonus` and requires an instant range-2 melee skill. Resolve one targeted hit from the landing square. The `thick_hide` passive halves the first damaging hit while `hideSpent` is unset. Each holder clears that flag at own phase start.

The Hawk has `flies: true` for movement and reach. Its owner borrows only the kit. Choosing `horse` sets `canRide` and starts the Beastmaster mounted. Every horse uses the same roster growth and exact Speed at the battle level. The Horse shares `fleet` and `kick` while standing, including when covered by a rider.

The `fleet` passive adds its positive `move` before movement reductions and only while unmounted. Kick uses `ordinary_hit: true` for a single physical weapon strike against an enemy with no Speed follow-up. Its `push: 1` uses Shield Bash displacement. Each holder tracks its own cooldown.

The `keen_eyes` passive checks its radius at phase start, on Stealth and along movement paths. Reveal events retain the prior bonus for move Undo. An instant physical skill with `dive` bypasses interception and rubble for one enemy hit. The Beastmaster tree grants `tamer` at 16 with an additive damage bonus and `lifeshare` at 19 with a fractional max HP cost rounded up. Lifeshare resolves the companion by owner ID and uses the standard healing and revival rules.

### Outrider and companions

The optional promotion field `mount` accepts `"horse"`. The optional `shield_with` list identifies available weapons that carry a shield, replacing the origin’s equipment for this promotion. The ordinary promotion key, weapon ID and tree choices are sufficient to save the lineup. An Outrider needs no separate horse choice in a save.

On deployment, `canRide` grants riding access and `mounted` applies the Move and dagger reach adjustments. Each horse has its own battle ID, level and roster stats. Its `companion` record holds `kind`, the permanent `ownerId` and an optional `coveredBy` rider ID. A horse supplied by an Outrider has `companion.mountOnly: true`, no kit or turn and lowest enemy priority. A Beastmaster's horse uses ordinary beast targeting and groups by owner ID. Changing the rider only changes `coveredBy`. Covered horses cannot act or be targeted on the board. Shared squares follow the rider during mounted movement, placement and Undo. A mounted unit records its actual `rideRoute` from the origin onward. Mounting deducts `mountedSpent` steps from the new Move budget. Both movement fields reset with the next phase for that side.

Skill shape `charge` records the positive strike `bonus` and the sword description. The main description covers the lance. Range is the on-foot limit. The preview and resolution use the same route, stop, hit list and push result. The battle log uses the existing `cast` event with the departure square as origin and the primary target as centre. Companions are excluded from party fates and key events.

The shared `OR` tree grants the range-zero passive `horsemanship` at 16 and `ride_through` at 19. With the passive, Mount keeps the action state and folds the last route’s length in steps into `mountedSpent`. Repeated mounting cannot restore steps.

The `ride_through` area requires an instant melee damage effect with `fraction` 0.75. Range 2 limits the foot form. Mounted reach uses the remaining movement budget. A free stop determines the direction. The engine resolves each physical hit and answer in path order, using the preceding tile for the attack origin. The `cast` event records the departure as origin, the actual stop as centre and just the struck enemies’ squares as tiles. A lethal answer cuts the list short. Cooldown 2 starts on use.

### Ranger

- The physical `bow` targets one square at range 1–4. Only Ranger and Scout-born Beastmaster can equip it after promotion.
- Fighters learn `volley` at level 1. The immediate cross has multiplier 0.5. Ranger grants `charged_shot` at 10, with a unit or square lock, multiplier 1.25 and a Speed follow-up. Both shapes require bows.
- At 16, `steady_aim` records `bonus` and `cap`. The unit stores `aimBonus`, `fired` and `waitingForShot` for chain progress. A charged shot snapshots `aimBonus` in the channel.
- At 19, `piercing_shot` uses ordinary hits with `pierce.cut` 0.25 and `pierce.cap` 0.5. Harmful `pierced` stores the cumulative cut and the caster side in `until`. It expires alongside Sunder and counts as one harmful effect. Use the higher cut after Defense bonuses.
- Bleed remains a harmful count from 1 to 3 without a timer. Rend applies to Wolf attacks and to owners with daggers or fists. Phase-start events record HP lost and any Hold Fast save.

### Warden and Chronomancer

The player may save `warden` and `chronomancer` with the usual roster ID and hybrid key, weapon map and independent level 13 and 22 stat choices. Variants use the same requirements.

- Each new skill ID also names its effect type. The passives `wellspring` (fraction 0.5 of effective Resistance as a percent) and `quickening` (amount 1) omit cooldown. Resolve Wellspring before protection expires. Snapshot Quickening after revivals and clear it at phase end.
- `lifelink` and `haste` are range 2, cooldown 1. The recipient stores the Warden’s ID in `lifelink`, or the original exact Speed and largest bonus in `haste`. Haste uses fraction 0.25 of the caster’s exact Speed at cast time. Both are helpful effects and expire at the next own phase. Restore exact and shown Speed on expiry or removal.
- `sacrifice` is a self-centred effect with cost 0.2 of maximum HP rounded up, distinct from the Detonate flag. `time_slip` has range 3. Remove cooldown entries reaching ready, including a stored zero that otherwise blocks use for this turn. Use the normal channel release for a pending unit countdown. Both skills have cooldown 2.
- The battle log records active casts as `aid` with unit, target and skill, followed by the normal spell event for an accelerated release. `wellspring` records actual HP restored. A split hit can carry `shared` and a split shield answer can carry `sharedBack`, each identifying the Warden and the share. Double hits split independently.

### Templar and Berserker

In The Proving Ground, `templar` and `berserker` use the existing hybrid keys, weapon map and independent stat choices at 13 and 22. TE chooses Attack or Resistance and BE chooses Attack or HP.

- `smite` uses `area.shape = "smite"`, `staff_description`, range 2 and `silence`. The adjacent aim selects a direction. The equipped weapon supplies contact and damage type for Smite and Condemn. `condemn` supplies `bonus` per harmful effect and a `limit`, and takes its range from the weapon.
- At 16, `spell_ward` initializes the battle-only boolean `ward`. False means spent. A protected hit can carry `warded` or `wardedBack`. Smite hits can carry `silenced` and use existing Silence events. Chill Step records ward use so Undo can restore it.
- `reckless_strike` defines `reckless.cost` and `reckless.again` as shares of maximum HP and `reckless.bonus` as an additive fraction. The temporary flag `recklessAgain` commits the unit to its optional follow-up. A confirmed strike clears move Undo. `bloodrage` sets the damage bonus cap. `bloodthirst` defines `drain` as the fraction of lost HP regained.
- Passives omit cooldown. Smite, Condemn and Bloodthirst have cooldown 2. Reckless Strike has cooldown 0. These steps require no additional save fields.

### Paladin and Runeknight

Both are player choices in The Proving Ground. Guard starters keep their sword, Shield Bash and Raise Shield. Acolytes keep their staff and Mend. Mages keep their staff and Flame Cross. Both new skills spend the action, start cooldown 1 and leave the turn open as Fortify does. A unit can still move if it has not moved, then Wait or use Raise Shield if available.

Aegis covers the caster alone or the caster and one orthogonally adjacent standing ally. Snapshot half the sum of the caster’s own Defense and Resistance, rounded halves up. Exclude Fortify, Sanctuary and Aegis when computing the grant. Apply any existing Sunder to the caster’s own Defense as for Fortify. Keep the bonus on each recipient through moves until the next own phase. For each stat take the highest applicable grant, then apply Sunder to total Defense.

The Runeknight promotion adds an alternate weapon and grants shield equipment where needed. Merge promotion `equipment` with the roster by ID before computing Move and checking skill requirements. Both origins retain their starting weapon by default. Only Guard starters learn Raise Shield and Shield Bash. Elemental Shield requires shield equipment. Its effect supplies the `mastered` description when `rune_mastery` is earned.

- `elementalShield` and `imbue` independently hold one element. A surviving shield replaces the imbue on the next own phase. Falling or dispelling clears both. An ordinary attack spends the imbue, including an immune hit. Skills ignore it.
- Use the attacker’s current tile and the damage type, independent of `contact`. Flame answers hits from the eight neighbours. Lightning answers hits from farther away. Ice answers physical hits at any distance. Iced daggers and imbued swords use the physical hit. Spellstrike tests Fire from the starting tile and sword from the landing tile. Countdown spells use the caster at release. Consume only on an answer, even if the attacker is immune. Ignore non-damaging effects and immune incoming hits. Resolve each strike in order, also for friendly fire.
- While raised, halve matching damage after other modifiers (round half up, minimum 1), including on the consuming hit. Keep physical front protection separate. Every answer returns one ordinary magic hit of its element with the usual reactions and no recursive answer. Ice adds chill and Lightning adds Dazzled. The original damage and effects land. Enemies compare actual damage less returned damage and avoid lethal returns unless the strike downs the protected target.
- At level 16 `rune` starts on Fire. Add `round(Magic × fraction)` to Defense before bonuses and Sunder. Ice blocks new movement disables and Lightning blocks new action disables. Existing effects persist. None is inert. A cast sets the rune. Otherwise a Wait choice may set it, with `priorRune` for Undo. End turn preserves it. Dispelling never changes the rune.
- During the attacker's own turn, shield Dazzled starts at 2 and `shieldChill` tracks only stacks to retain at completion. Otherwise use normal one-turn durations. Cleansing removes the retained count and Melt clears all chill.
- Impacts can report `answered`, `halved`, `blockedStatus`, `blockedBack`, `backExtendsDazzle`, `burn` (returned damage), `chilledBack`, `dazzledBack` and `immuneBack`. Sword imbues add a magic hit (`addedDamage`) and a Speed-scaled addition on doubles (`secondAddedDamage`). Staff hits take the element directly. Both the added sword hit and the elemental staff hit carry additive +50% Fire damage, one Ice chill per hit or Lightning Dazzled. The summary format stays unchanged.

### Earth rows and rubble

`trees.RK.19` grants `stone_wall`. It requires shield equipment and uses `element: "earth"`, magic damage with `multiplier: 0.5` and `area.shape: "wall"`. Use a three-square row across the major axis from user to aim, with vertical winning ties. Drop squares outside the board. The staff has range 4, reduced to adjacent by Dazzled. The optional `area.strike` supplies a weapon ID and alternate description. On that weapon, range is 1, contact is melee, and a visible standing target is required. Resolve one ordinary physical impact plus Earth magic on that target, with no imbue or second strike. The cast hit’s `damage` includes `earthDamage`. Centre the row one step beyond the target. A wall without a strike option or enclosure is the adjacent direction spell `rockfall` with `summoner_cost: 0.1`.

Battle state may contain `rubble`, a list of unique squares with `column`, `row`, `ownerId` and integer `stacks` from 1 to 3. Use pre-impact occupancy. Standing units take damage and downed units reserve their squares. On empty squares replace illusions, add one stack up to three and assign the latest builder (the owner for a creature). Remove one stack at each start of that side’s phase independent of owner health. Remove zero-stack entries.

Walking, passing, placing, pushing and straight shots respect these squares. Travelling rays stop before them, except the lance also strikes the obstruction. Ordinary hits and physical skill hits remove one stack each. Dispel and Cleansing Fire clear the whole pile. Restore rubble with a Wait undo if that Wait released Cleansing Fire. Rubble and creatures are battle-local and add no lineup fields.

### Summoner and creatures

Summon uses `{"type":"summon","elements":["fire","ice","lightning","earth"],"cost":0.5,"leash":3,"attack_range":2}`. It takes the action, needs no gear and has no cooldown entry. Round the cost half up and require current HP strictly above it. The preview and cast share the same result. At most two creatures can be active, including form. Only a free orthogonal neighbour and an element absent from this caster’s living creatures are valid.

The battle adds a fresh unit with a unique ID and a `creature` bond containing `ownerId`, `element` and `leash`. It starts facing the owner with HP and maximum HP equal to the price, copies Defense and Resistance before temporary effects, Speed (including exact Speed) and equipped Move, and reads the owner’s Magic on each ranged attack. Fire can Melt. Ordinary Ice attacks add no chill. Ordinary Lightning attacks Conduct on each landing hit without Dazzling. Normal interception, shields, second hits, friendly fire, healing, movement and targeting apply. It has no level, down count, inventory, equipment or independent progression.

Each element maps to exactly one starting ranged magic skill with `summoner_cost: 0.1`. Check the acting body’s status, then require its owner’s current HP to exceed the rounded half-up cost based on maximum HP. Subtract the cost at confirmation before simultaneous hits. The preview uses the same calculation. An owner’s Silence or chill cannot disable a separate creature’s spell.

- Flare uses `shape: "adjacent"` centred on the user. All four orthogonal neighbours take full magic damage, including Melt where applicable.
- Ice Spike uses `shape: "spike"` aimed at an orthogonal neighbour. Turn toward that tile and hit it and the two flanking tiles one row farther in that direction, clipped at the board edge. Apply `multiplier: 0.75` after Resistance and the floor, rounding half up. Apply `chill: 1` only on contact.
- Arc uses the same three-tile line as Lightning Bolt.
- Rockfall uses the adjacent row of three. All four spells allow friendly fire and exclude the acting body.

At the owner's phase start, `tether` with `fraction: 0.05` counts living bound bodies plus the owner's form. Multiply maximum HP by this combined share, round half up and cap at missing HP. Resolve before Recovery, even in Silence. Skip fallen owners. A positive heal logs a `tether` event with turn, unit ID and HP gained.

Level 19 creature spells use `summoner_cost: 0.2`. Detonate and Frost Nova centre on the caster. Detonate uses a radius of two, Fire magic and `sacrifice: true`. Pay first, resolve simultaneous hits on everyone else, then remove the caster under its normal fall rules. Check the group turn with the remaining bodies. Frost Nova uses `shape: "square"` around the centre and `{"type":"chill","stacks":2}`. Apply to standing enemies only, capped at Frozen. These status-only rows never count as damage.

`chain_lightning` uses `{"shape":"line","size":4,"chain":true}` with range 1 for direction. This is the Lightning creature’s second spell, also available in form. Arc remains the starting spell. Use current occupancy to include standing units immediately left and right of each standing unit on the line. Visit the line nearest first and each pair left then right relative to the cast, with no further branching or repeats. Conduct follows that order. Dazzled limits the main line to one tile. Use Arc’s damage, friendly fire and Dazzled rules.

The Earth creature and Earth form gain `bastion` at level 19. Its `area` is `{"shape":"wall","enclosure":{"width":5,"depth":3}}`. This excludes `strike` and requires range 1 for direction and `summoner_cost: 0.2`. The aim is the middle of the open end. Include all five tiles three steps ahead and only the outer pair at one and two steps. Clip to the board. Resolve the same instant ranged Earth hit (`multiplier: 0.5`) and rubble placement as Rockfall on those tiles only.

At or below the summon cost the action sets `form` on the owner instead of adding a body. It needs an unused element but no free tile. It spends no HP. The member keeps identity, health, defenses, movement, statuses, inventory and down count. Replace its attack with the creature’s ranged magic attack and its skills with the matching spells. Block item use. Keep the original kit in `form` for restoration on falling. The owner still anchors the leash and counts for defeat. Neither Dispel nor healing ends form. Voluntary exit uses the normal fall and bond checks. The local events `form` and `leave_form` identify the owner, element and turn. No form or spell can be undone.

Each body spends movement and action independently and clears chill on completion. The first commitment locks selection to the group. On the last completion, including implicit waits at End turn, remove bodies beyond the leash and count one turn for pending spells. Count the owner once for countdown Speed. A creature may cross distant squares to return but may only stop within three orthogonal steps. Pushes never check the leash.

The local log records `summon` with caster, creature ID, square and HP, and `vanish` with creature ID and reason (`defeated`, `out of reach` or `Summoner down`). Vanished bodies retain their last position for playback and followed spells. They cannot be revived. Exclude creatures from opening Speed, party size, side elimination, gold losses and summary fates. The outbound summary and lineup storage formats stay unchanged.

### Sage and Dispel

The Proving Ground uses the existing hybrid keys such as `unit_class_mage:sage` and `unit_acolyte:sage`. Both variants qualify like their starters. Retain the staff, stats and Flame Cross or Mend respectively.

- `dispel` targets a square within three orthogonal steps. The caster’s tile counts. Ignore interception and Stealth. Offer squares with something removable or a legal Purify heal.
- Status definitions in `statusEffects.ts` carry a field, a display name, a disposition and a `disable` category. Chill through Frozen and Pinned use `movement`, Silence and Blinded use `action`, and the rest including Dazzled use `neither`. Rune checks use that category. Clear `harmful` effects on the caster’s side (Silence, Sunder, Pinned, Dazzled, Blinded and any level of chill) and `helpful` ones on opponents (Fortify, Sanctuary, Aegis, Elemental Shield, weapon imbue, iced weapon and Stealth in either phase). Resolve the ground separately. Clear every ice illusion there, even on an occupied square.
- Dispel spends the action and starts cooldown 1. It causes no damage, consumes no weapon imbue and triggers no shield reaction. Removing a restriction restores access to remaining actions without granting another turn. Stances, channels, vulnerability, cooldowns, down state, down count and base stats stay intact.
- `purify` has `fraction: 0.5`. A dispel from a skill or item restores that share of Magic, rounded half up and capped at missing HP, on another standing ally. A heal from Mend or an item clears harmful effects on its recipient, including self. Healing events include any `cleared` names. Secondary effects do not trigger one another and revives are unchanged.
- `cleansing_fire` uses `channel.opponent_turns`, `cleanse: true` and `{"shape":"square","staff_reach":true}` for a centred 3 by 3 area clipped at the board edge. Without a staff the centre must be orthogonally adjacent. Resolve normal Fire magic on standing enemies with current defenses, Melt and shield reactions before clearing helpful effects. Allies receive a cleanse and any Purify healing without a hit. Skip fallen units and clear both sides’ illusions in the area. Cast rows carry the affected names and actual healing.
- The internal `dispel` event records `turn`, `unitId`, `square`, optional `targetId` and the `removed` names. The preview and event share that list and any `healed` amount. The outbound battle summary stays unchanged.

### Trickster and Ice Illusion

The Proving Ground stores a Trickster promotion by origin, for example `unit_scout:trickster`, with the weapon in the existing per-unit map. Variants inherit the same offer. Scouts start with daggers and retain Stealth on a staff, including its attack bonus after hiding. Mages start with staves and retain Flame Cross on daggers. Either can equip the other weapon.

- Level 16 grants `chill_step`. Only a move already allowed through opponents by Ice Illusion or Stealth can revisit squares in a drawn route. Each orthogonal visit costs one step, even returning to the vacated start. The endpoint must be free. Hold the Line and Confront still stop movement. Automatic paths use the usual shortest route.
- Count each visit to a standing opponent on the actual route, including hidden enemies without revealing them. Apply one chill per visit up to three. The internal `chill_step` log records the mover, turn, whether the move followed Ice Illusion and actual gains by target. Undo reverses only that move's gains and log entry.
- Level 19 grants `frost_shards`, a ranged Ice spell with cooldown 2 and `{"shape":"spike","staff_reach":true}`. Use range 4 with a staff or the four adjacent centres otherwise. Use the Archmage's unit or area countdown, cancellation, vulnerability, deadline and enemy reactions. Store the direction at cast time along the longer axis, vertical on a tie and up for the caster's tile. A followed centre moves without rotating the pattern.
- At release strike the centre and the two diagonally beyond it, dropping off-board tiles. Clear illusions there. Deal 75% of each ordinary magic hit rounded half up and add one chill per landed hit, including allies. Ice Shield halves the damage and stays raised against magic. The Ice rune prevents the chill.
- `ice_illusion` is a range-zero skill with cooldown 1. Before using the action the caster may leave an `illusion` tile at its current position and gain an `iced` weapon. This commits the cast. Only one ordinary attack and one move remain, in either order. Deduct steps actually walked, including dragged detours. The move can be undone, passes through opponents and still stops at opposing held squares. End on an empty tile.
- An illusion has no occupancy or interception. Any damaging attack or skill striking its square removes it, including an area hit on empty ground. An opponent can attack a vacant illusion directly, removing only the mark. Enemy AI does this only if it cannot damage a player unit. The caster falling or beginning its next turn also removes the mark.
- Allied Tricksters gain ice on entry. Opposing walkers gain one chill per mark on entry. Recalculate the limit for the entire route at each step. Entry itself is allowed even beyond the new limit. Movement, inspection, Reach and enemy planning use the same search, including paths around the ice.
- Ice expires on the next ordinary attack or the start of the unit's next turn. An infusing skill declares `infusion` with an `element` and a positive integer `percent`. Ice Illusion has ice at 50%. For iced daggers, calculate the first magic hit with its usual floor. On a second physical hit first round `secondHitStrength × (Magic − effective Resistance)` with no minimum. Multiply each magic amount by 50% and round halves up. Omit nonpositive amounts. Apply Stealth after rounding and directional shielding only to physical damage. A staff adds one stack per hit that lands. Daggers remain melee and staff attacks remain ranged magic.
- `chill` caps at three. Chilled halves Move rounded down with minimum 1. Frostbound has zero Move. Frozen has zero Move and no actions. Falling or completing the turn clears all stacks. End turn completes skipped units in order. They remain standing for channel countdowns, including the caster deadline.
- Melt increases the first landed Fire component by 50% per stack, rounds halves up and clears the stacks. Apply channel vulnerability afterwards. This includes friendly hits, Elemental Shield retaliation and weapon imbues. A stopped Fire component cannot melt. Attack feedback can carry `iceDamage`, `secondIceDamage`, `chillHits`, `melt` and `burnMelt` for the affected hits.

### Lightning and immunity

`dazzled` holds one or two remaining unit turns. Damaging Lightning spells set a missing count to one. Ice hits set an existing count to two. Fire damage, including imbued attacks and Flame Shield retaliation, sets `blinded` on a Dazzled victim unless the Lightning rune blocks it. Each completion clears Blinded and decrements Dazzled. Both clear on falling or removal of harmful effects.

Dazzled limits aim to a cardinal neighbour, preserving permitted self actions. Use the short staff-dependent area, clip line attacks to one tile and keep full self-centred areas. Blinded blocks ordinary attacks, unit-targeted damage, sword charges and new unit-following casts. Existing channels retain their targets.

An impact can report `dazzles`, `blinds`, `burnBlinds`, `extendsDazzle` and `conduct` gains. Each landed Lightning hit spreads one chill from a chilled target to every standing orthogonal neighbour with fewer stacks. Plan nearest first using the updated stacks. The source keeps its stacks.

Compare incoming elements with the creature bond or current form before consuming a shield or applying any hit effects. Report `immune` for a whole hit, `immuneIce` or `immuneBonus` for a prevented bonus. Other damage components and illusion removal proceed. Ice prevents new chill from any source. Lightning prevents Dazzled and Blinded. Other elements have ordinary effectiveness.

### Battlemage and Spellstrike

At level 16, `arcane_edge` keeps independent `weapon` and `spell` marks on the Battlemage. Ordinary attacks with either weapon, Sweep and the sword part of Spellstrike use the weapon mark. Lightning Bolt, Flame Cross and either Spellstrike's Fire use the spell mark. Each adds 0.25 to other damage bonuses before rounding on every affected hit, including a second hit, allies and all area targets.

Spend the applicable marks from the start of the action. On resolution, even with zero damage, weapon actions prime spell and spell actions prime weapon. Sword Spellstrike primes both for the next action. Marks persist through movement, items, stances and Wait. Falling clears both. Level 19 grants `lightning_bolt` to both origins.

Both sides in The Proving Ground can choose Battlemage. Spellstrike (`spellstrike`) is instant ranged magic with power 0, range 4, cooldown 1 and area `{"shape":"path","charge_weapon":"sword"}`. The caster spends its action and cannot undo it. There is no Speed hit.

- Count one to four steps along one of eight rays. Both coordinates must change by equal amounts on a diagonal. Exclude the caster’s square and include the aim square. Units do not intercept. Apply the normal magic floor and Resistance separately to each standing unit, including hidden bystanders and allies under friendly fire.
- With a staff, aim at any such square, including empty ground. The caster keeps its position and any unused move.
- With a sword, aim at a standing, visible enemy with a free orthogonal neighbour. The caster’s square is free. Occupied squares, including downed units, cannot be landings. Choose the nearest free neighbour by movement distance, breaking ties up, down, left, right from the target. The player may choose another.
- Scan the intervening empty squares in order, skipping the chosen landing. The first opposing Hold the Line or Confront square stops the charge there. Only units before it take Fire. Otherwise, apply Fire along the full path, move to the landing, face the enemy and make one physical hit from there if it survived. Resolve shields against Fire first, then the sword if the shield remains. Raise Shield checks the landing side. Either charge uses up movement and finishes the turn, even after a prior move.
- A path cast records `path`, the traversed tiles and the Fire hits. A charge records its actual `landing`, optional `stoppedBy` unit ID and, when applicable, one final hit marked `sword`. Resolve the outcome once. The outbound summary keeps its existing format.

### Raise Shield

Shield skills and Confront carry `end_turn`. A Guard with an unused action and the skill available can choose a facing and raise its shield instead of waiting. This finishes the unit and uses the normal Wait undo window. Undo lowers the shield and restores the previous facing, including the starting tile and facing if the Guard moved. A fall or the start of its next own phase removes the shield. Recovery healing and Stealth reveal still run at that phase start.

An adjacent attacker, including a diagonal one, strikes from its tile. For longer shots use the last tile on the shot path before the actual hit, including interceptions. If that tile is in the defender’s front three, halve each physical hit separately after skill or Stealth adjustments and before channeling vulnerability. Round halves up with a minimum of 1. This includes Sweep and both Shield Bash skills. Magic attacks and spells bypass the shield. A raised shield prevents pushes from any direction.

Enemies compare actual damage from each candidate attack tile. An enemy Guard ending its turn with the skill available and its action unused raises the shield toward the nearest standing opponent.

### Recovery and Stealth

Both skills target the user and spend its action. At each own phase start apply these status changes before releasing channels.

- Recovery starts without a heal. On subsequent starts restore the current share of maximum HP, rounded to the nearest integer with halves up, at least 1 and capped at missing HP. Halve the share itself after each tick, including at full HP. Log the HP actually gained when positive. Moving, waiting, surviving damage and silence keep the stance. An attack, any other skill, an item or a fall ends it. Recovery cannot restart while active. Re-entry resets the share.
- Stealth hides the unit until its next own phase. Opponents cannot choose it for an attack, single-target skill or following channel. Its own side may still choose it under the ordinary targeting rules. Shots pass over it. It occupies its tile normally and takes area damage. Surviving damage preserves hiding.
- On reveal the unit may pass through opponents for this phase, even after attacking. All stopping tiles must be empty. Increase each hit of its first ordinary attack by the bonus, rounding halves up before channeling vulnerability. Check survival after the boosted first hit and use the usual second-hit rule. Skills get no bonus. Unused benefits expire at phase end.
- Enemies pursue visible opponents. When all standing opponents are hidden, approach the nearest by grid distance, breaking ties in unit order, and wait. Otherwise an enemy without an attack moves as usual and uses ready Stealth, or ready Recovery at half HP or less. An available ordinary attack takes priority over either skill.

### Area damage

A damage skill may add one of these strict `area` objects alongside its `effect`.

- `{"shape":"front"}` requires an instant skill at range 1. Aim at an on-board orthogonal neighbour. Turn toward it and hit the three front tiles, including hidden units. Fighter and Speed Fighter use `sweep` with physical fraction 0.75 and cooldown 0, ready again next turn.
- `{"shape":"line","size":3}` aims at a cardinal neighbour (range 1) and extends to three tiles, clipped at the edge. `lightning_bolt` (cooldown 1) and `arc` (10% owner HP, no cooldown) use ranged Lightning magic with multiplier 0.75.
- `{"shape":"path","charge_weapon":"sword"}` requires instant ranged magic. See Battlemage and Spellstrike above.
- `{"shape":"cross"}` covers the centre and the four orthogonal neighbours. Flame Cross sets `"staff_reach":true` inside this object. A staff keeps the full range of 4. With another equipped weapon, require an orthogonally adjacent centre and omit the caster’s square from both the preview and the resolved area. The spell remains ranged.
- `{"shape":"radius","size":2}` covers tiles whose column and row distances sum to at most two (13 tiles away from edges, including the centre). Size is a positive integer.

Clip to the board. A standard cross or radius accepts any centre within range, including an empty tile or the caster’s tile. Ignore sight and interception. Apply the skill’s damage effect to every standing unit in the shape, including the caster. With friendly fire off, skip the caster’s whole side. Ignore downed units. Record one cast with hits ordered by row then column. Apply all HP changes together before resolving exits, deaths and objectives once. The summary uses the existing fate and key event fields. The cast spends the usual action and cooldown even when it hits nobody.

Flame Cross deals magical damage with power 0 in a cross at range 4 with cooldown 1. The original Mage, Bandit Mage and new class Mage have it. Only the original Mage also has Field Dressing.

An enemy compares each ready instant area skill from each legal standing tile with the highest scoring ordinary attack. Count HP actually lost plus 20 per unit reduced to zero. Add for opponents and subtract for the enemy’s own side. Reject centres hitting more of the caster’s side than opponents. Cast only for a strict improvement above zero and any ordinary attack. Break cast ties by fewest steps, standing row then column, skill list order, then centre row and column. Normal action order applies after casting.

### Channels and silence

A damage skill with an area may add `"channel": { "turns": 1 }`. Turns must be a positive integer. Only a channel may specify a nonnegative integer `max_range`. Only single-target damage accepts `"silence": true`. The battle config and outbound summary shapes stay unchanged.

- The original `firestorm` has range 4, radius 2, magical power 2, one channel turn and cooldown 2. Flame Cross remains instant. Choose a centre in range or a targetable standing unit in range, including an ally or the caster. Area casts ignore sight.
- Starting spends the action immediately. The caster can move and wait but cannot attack or use skills or items. During that phase Undo can return the action and remove the cooldown and marks. Undo a move after the start separately first.
- The Archmage’s separate `archmage_firestorm` uses `"channel": { "opponent_turns": true }`, range 4, radius 2, cooldown 2 and a magic multiplier of 1.5. It uses the same area and unit targeting. At cast time compare exact Speed with the average exact Speed of standing opponents. Set the count to 2 for at least twice that average, 3 for at least 1.5 times, otherwise 4. Never recalculate the starting count.
- For `opponent_turns`, ignore the entire casting phase. Subtract one whenever a standing opponent finishes its turn in the following phase. If any count remains, continue with standing units on the caster’s side in their next phase. Release immediately at zero using current positions and Resistance. The same timing applies to both sides, whichever side opened the battle.
- If the caster finishes its next turn with the channel still pending, release immediately even with count left. This spends the caster’s action. Moving while channeling finishes its turn, as does waiting. If another unit finishes the count first, the caster is free to act normally.
- Count a completion once, including automatic waits and shield choices. A move or attack with another choice left does not count yet. End turn waits unfinished standing units in board-list order, resolving releases between units. Undoing a Wait restores the previous count, marks, units and log, including damage from a release.
- For `channel.turns` only, decrement at the start of the caster’s phase. Both kinds resolve in start order when due. Fixed centres stay put. A unit centre tracks its position or fall tile. Only a followed unit beyond the optional maximum range causes a fizzle. Release ends the channel and uses simultaneous area damage, including friendly fire when enabled. Ignore downed units.
- Multiply incoming damage to a channeling unit by 1.5 after bonuses and the minimum, rounding up. A fall or silence breaks the channel without a refund. All exits use `endChannel`. A revival never restores a spell.
- Silencing Shot has range 5, bonus −3 and cooldown 2. Aim at a standing opponent. Ordinary interception and friendly fire apply. Silence the surviving hit unit through the end of its side’s next phase. Reapplication does not extend it. A fall clears it. Only skills are blocked and cooldowns still tick.
- Log the start with target, tiles and duration, then a released cast, loss, interruption or fizzle. Silence and its expiry have their own events. Undo removes the start. Only actual damage contributes hits to the summary.
- Enemies avoid opposing marks when a safe option exists, ignoring the mark following themselves. Lethal ordinary attacks take precedence. Otherwise ready archers interrupt the caster threatening the most teammates, breaking ties in board order. Ranged units favour exposed casters. The Sorcerer or Archmage maximizes opponents hit now, requiring at least two and no more allies than opponents. Prefer following an opponent on ties, then use the instant area ordering.

### Skill presentation

The 1.42 skill file includes a `presentation` for each active skill. A pulse with `on: "group"` plays on the caster and each standing ally touching it. The loader validates the gameplay fields strictly and passes the rules without visual metadata to the engine. It keeps presentation by skill id for the scene. Invalid or missing presentation falls back to a cast and a gold pulse on the user. Presentation metadata stays out of the battle state, log and summary.

For an example, add this object to the registry’s `skills` array to define a single-target magic skill using the existing damage and targeting rules. Give its id to a unit in the roster to make it available. The scene finds the skill by the event name among that unit’s skills, so give it a distinct name within the unit’s list.

```json
{
  "id": "glowing_dart",
  "name": "Glowing Dart",
  "description": "Magic damage at range 3",
  "range": 3,
  "effect": { "type": "damage", "magic": true, "power": 0 },
  "cooldown": 1,
  "presentation": {
    "pose": "cast",
    "effects": [
      { "type": "projectile", "style": "bolt", "color": "arcane" },
      { "type": "pulse", "on": "target", "color": "gold" }
    ]
  }
}
```

The caster rises, the bolt flies to the actual hit unit, and the target pulses gold when the hit lands. Damage still comes from the engine. See `docs/ui/BATTLE_SCREEN.md` for the kit.
