# Story files and saved stories

New stories use `schema_version` "1.11". Saves use "1.17". Readers accept stories from "1.0" through "1.11". A story file never selects a mode. Unknown fields are rejected.

## Story file

Each entry in `data/stories/index.json` gives the story's `id`, JSON `file` name, `title` and `description`. The file under `data/stories/` repeats that metadata except for the filename.

- Each character has a permanent, unique `id` and a display `name`. The player is `char_player`, displayed as "You".
- `start` names the first scene. Each scene has a unique `id`, a `chapter`, a `place`, one or more ordered `lines` and a `next` instruction. Every scene must be reachable from the start.
- Each line has `text`. A spoken line records a listed character id as `speaker` and an `expression` from `data/vocab.json`, even in text-only mode. Narration uses a null speaker and omits the expression.
- When `next.type` is `choices`, its `choices` list holds two to four options. Each has an `id` unique across the story's choices, a button label in `text` and a destination scene id in `goto`.
- When the type is `goto`, `scene` names the destination. All destinations must exist. When the type is `end`, `ending` supplies the last message. At least one scene must end the story.
- Version 1.1 adds a fourth instruction, `battle`. Its `battle` field must match an id in `data/battles/index.json`. Both `victory` and `defeat` must name scenes in this story. Both destinations count when checking reachability. The battle supplies its own title and objectives.

### Places in 1.11

Omit `places` or list 2 to 12 places at the top of the story. See
[The Last Lantern](../tests/fixtures/places.json) for a playable example.
Versions through 1.10 cannot use `places`, `at`, `spot`, `carried`, `picture` or `reveal`.

- Give each place a unique text `id`, a `name` of 1 to 24 characters and a
  `kind` of `woods`, `road`, `river`, `mine`, `farmland`, `town` or `hills`.
- Optional `near` lists other place IDs. A link on either side connects
  both ways. Every place must be reachable from the starting place.
  The shortest route takes one day per link, zero within the same place.
  Routes count all links, even through places the player has yet to discover.
- Optional `direction` locates a place as seen from the starting place.
  Use `n`, `ne`, `e`, `se`, `s`, `sw`, `w` or `nw`. Omit it on the starting place.
  Directions have no effect on links or travel time.
- Only a town may have `"shop": true`. Otherwise omit the field.
- Optional `spots` lists up to six objects with an `id` unique within
  that place and a `name` of 1 to 24 characters.

With places, every scene needs `at` naming its place ID. An optional
`spot` names a spot there. Use `"carried": true` when the story itself
moves the party to the scene's place. Otherwise omit `carried`. Without
places, omit all three fields. The reader always shows the scene's
required free-text `place`. When `at` is elsewhere, `carried` moves the party
immediately. Otherwise the player travels there on the map and opens the
story to enter. Local scenes and stories without places play straight through.

A place or a scene may name a `picture`. Use the scene's picture ID first,
then the place's picture ID. If neither supplies one, there is no
picture. Even a story without places can supply scene pictures. Each
picture ID must contain 1 to 40 lowercase letters (`a` to `z`), digits
or underscores. The reader tries `public/art/places/<id>.webp`, then `public/art/places/<id>.svg`.

The starting scene's place and places marked `"known": true` are known
at the start. Omitted `known` means false. Each scene makes its own place
known along with any places it names in its `remember` list using
`{ "type": "reveal", "place": "mossgate" }`. Each reveal must name a listed
place. Save 1.16 tracks discoveries on the [map](ui/MAP_SCREEN.md), with seven fallback pictures in `public/art/places/kind_<kind>.svg`.

### Reactions and chapter endings in 1.10

A `goto` or `chapter_end` accepts a scene ID or a list in `scene`. Versions
through 1.9 accept only a single ID for `goto` and cannot close chapters.
Choices still name one destination. Battle exits still test only that battle.

```json
{
  "type": "chapter_end",
  "recap": { "chapter": 1, "title": "Ash and Roots", "text": "We rang the bell." },
  "scene": [
    { "if_dead": "hesta", "goto": "alone" },
    { "if_absent": "hesta", "goto": "apart" },
    { "goto": "council" }
  ]
}
```

Read the list in order and take the first match. Give each entry exactly
one condition except the last, which has only `goto`. A condition can be
any of the following.

- `if_dead` checks all deaths recorded in story battles and quests so far.
- `if_absent` checks the party at departure. A companion can be absent
  because they never joined, left or died.
- `if_chose` checks whether the player picked that choice ID earlier,
  including a typed choice.

Use known character IDs other than the protagonist and known choice IDs.
Check every destination for reachability, possible parties and starting
level. When checking a save, replay party changes, choices, battles and
quests up to each jump. Later events cannot change an earlier decision.

A `chapter_end` requires the same recap as an ending. Every destination
must have different chapter text. Reading the last line closes the recap
and gives it the final title, keeping any locked text. Next chapter takes
the selected exit and applies normal chapter entry rules. See the
[playable example](../tests/fixtures/chapters.json).

In every version, omit a dead speaker's lines from both the current dialogue
and earlier scene lines. Keep narration and lines from living companions who
left. After a quest, resume at the next visible line. If none remains, use
the scene's exit immediately, stopping a repeating chain of silent jumps.
File indices and past pins stay intact. Battle talk is separate.

### Encounters and talk

From 1.9 a battle instruction takes exactly one of an indexed `battle` ID or an inline `encounter`. Keep chapter, lineup, required members and exits on the instruction. An encounter needs a level and keeps its guests inside the encounter. Either source can have `talk`. See [a complete playable fixture](../tests/fixtures/ridge.json).

```json
{
  "type": "battle", "chapter": 1, "level": 5, "lineup": { "max": 3 },
  "encounter": {
    "title": "The Grey Ridge", "description": "Hold the ridge until dusk.",
    "difficulty": "even", "ambush": false,
    "goal": { "type": "survive", "turns": 2 },
    "cast": [
      { "character": "watch", "class": "unit_guard", "role": "Captain", "leader": true },
      { "class": "unit_fighter", "flees": true }
    ],
    "guests": [{ "character": "guide", "class": "unit_scout", "must_stand": true }]
  },
  "talk": { "start": [{ "speaker": "watch", "expression": "neutral", "text": "Turn back." }] },
  "victory": "home", "defeat": "road"
}
```

Give a title of 1–40 characters, a one-line description up to 120 characters, an ambush boolean, a [difficulty](BATTLE_SCHEMA.md#story-encounters) and one goal. Choose `defeat_all`, `defeat_leader` or `survive` with 2–20 turns. Order 1–12 cast entries by importance. Give each entry exactly one of `class` and `beast`. A class entry uses a starting class ID and may carry a legal promotion path and weapon, a character ID, a role of 1–24 characters and the flags `leader: true` and `flees: true`. No name field is allowed. At most one leader is allowed. A leader is required for defeat_leader, mini-boss and boss. Up to four guests each need a character and starting class and can have a weapon and `must_stand: true`.

A wild entry accepts only `beast` (one of `wolf`, `boar`, `bear`, `hawk`, `spider`), optional `role` and optional `leader: true`. Guests always need a class. Wild entries may mix with class entries and repeat in order unless they lead. For example, a mini-boss cast can be `[{"beast":"bear","leader":true,"role":"Old Nine-Toes"},{"beast":"wolf"}]`. The bear gets the leader level and 50% extra HP. Wolves fill the remaining places. An ambush hides the whole pack until reveal.

Check the party on every route into the scene. Cast and guest characters must exist, appear once and never be the protagonist, required members or possible party members. A speaker, hurt or down trigger and conditional exit must name a possible participant. Optional party members qualify. Indexed fights allow only party members and the specified guests.

All talk sections are optional. Use up to six start lines, four win lines and four loss lines. Up to six during entries each have a unique `when` and 1–3 lines. A condition contains just one key, either `turn` (2 through the survival limit if any), `hurt` or `down` (character ID). Each line requires a speaker, an expression from the story vocabulary and text up to 140 characters. Narration and pins are unavailable in battle.

Published story pages omit an ambush’s cast and entire talk until Start battle. Only the server looks up that scene. To check an existing save against a hidden cast, the browser submits recorded falls for a yes/no membership check. The Stories list receives just ID, title and description.

### Party and indexed battle instructions

Use an active version 1.4 battle. A battle instruction may supply an integer `level` from 1 to 40. Omit it to use the battle default. The enemy lineup scales with `lineup.max`, even if the player brings fewer members. The practice tuning range imposes no restriction.

A party member or recruit may supply a starting `weapon` accepted by the battle side. Both new fields require 1.7. Use `unit_fighter`, `unit_guard`, `unit_scout`, `unit_class_mage`, `unit_acolyte` or `unit_monk`, or one of the four legacy references below.

The ordered `party` contains 1–12 members with unique character IDs. Each member names an existing character and roster unit. Exactly one has `protagonist: true`.

```json
"party": [
  { "character": "char_player", "unit": "unit_hero_swordsman", "protagonist": true },
  { "character": "char_aldric", "unit": "unit_knight" }
]
```

Scene `remember` lists may include `{"type":"recruit","character":"char_tobin","unit":"unit_mage"}` and `{"type":"leave","character":"char_tobin"}`. Apply these in order on first entry only. Validate every reachable party path. Recruiting a duplicate or thirteenth member and removing the protagonist are errors. An absent member leaving has no effect.

Each battle uses a positive `chapter` for history. Optional `lineup.max` is an integer from 1 to 8, default 4. Start with the protagonist, then the present members of `required`, then other members in party order up to the limit. Only optional members can be unticked. An absent required character is ignored. The protagonist fights as `hero` with the name You. Other members use their character IDs and story names.

Optional `guests` names distinct allies marked `guest: true` in the file. Include any guest named in a loss condition. They keep their battle names and stats and join outside the limit. Ignore other sample allies. Ally goals may name only `hero` and guests. The deployment zone must hold the maximum lineup plus guests. No party field ID can match any enemy or guest ID. Compute the opening side with the chosen allies and guests.

#### Compatibility with older stories

Versions 1.4 and 1.5 can supply a `cast` instead. It maps old ally IDs to existing character IDs. The fixed references are hero → `unit_hero_swordsman` (sword Fighter), knight → `unit_knight` (Guard), archer → `unit_militia_archer` (bow Scout) and mage → `unit_mage` (Mage). A nonempty cast requires a positive integer `chapter` for history. A cast with a hero becomes an ordered party using these references. The hero is the protagonist and all cast members are required. Older files without a party or hero cast field the default party from the battle.

Each outcome accepts a scene ID or an ordered list. In 1.8 each conditional entry names a character (including the player) in exactly one of `if_down` (alive and down at the end) or `if_dead` (died in this fight) and a scene in `goto`. Earlier versions with branches use only `if_fallen`, which matches either fate. Reject conditions from the wrong version. End with exactly one unconditional `goto`. Use the first matching entry, including when several characters fell. All destinations must exist and count toward reachability.

The hold scene in The Pass at Dusk uses this instruction.

```json
{
  "type": "battle", "battle": "hold-the-pass", "chapter": 1,
  "lineup": { "max": 4 }, "required": ["char_aldric", "char_mira"],
  "victory": [
    { "if_dead": "char_aldric", "goto": "hold_victory_aldric_dead" },
    { "if_dead": "char_mira", "goto": "hold_victory_mira_dead" },
    { "if_dead": "char_tobin", "goto": "hold_victory_tobin_dead" },
    { "if_down": "char_player", "goto": "hold_victory_player" },
    { "if_down": "char_aldric", "goto": "hold_victory_aldric" },
    { "if_down": "char_mira", "goto": "hold_victory_mira" },
    { "goto": "hold_victory" }
  ],
  "defeat": "hold_defeat"
}
```

A complete 1.0 story can still use the original three instructions.

```json
{
  "schema_version": "1.0",
  "id": "home",
  "title": "Home",
  "description": "A return at dawn.",
  "characters": [{ "id": "char_player", "name": "You" }],
  "start": "gate",
  "scenes": [{
    "id": "gate",
    "chapter": "Chapter 1",
    "place": "The gate",
    "lines": [
      { "speaker": null, "text": "The gates open." },
      { "speaker": "char_player", "expression": "happy", "text": "I'm home." }
    ],
    "next": { "type": "end", "ending": "The journey ends." }
  }]
}
```

## Notes in version 1.2

A story can supply a starting `notes` array. Each note has a permanent nonempty `id`, a `kind` of person, place, item or thread, a `name` of up to 40 characters and `text` of up to 200. Names and text must contain non-space characters. Starting ids are unique. Only a person can have an optional `character_id`, which must name a character in this story. Threads require `status` of open or done.

A scene can supply an ordered `remember` list. The reader runs it once on first entry, including the starting scene. For example:

```json
[
  {"type":"set","note":{"id":"guide","kind":"person","name":"Guide","text":"Knows the way."}},
  {"type":"history","person":"guide","chapter":1,"text":"Opened the gate."},
  {"type":"so_far","chapter":1,"title":"Home","text":"The gate is open."}
]
```

- `set` creates a note or updates its name, text and thread status by id. Its kind and existing character link stay fixed.
- `history` adds a line of up to 200 characters to a person who must already exist on every incoming path or be created earlier in the same list.
- `so_far` writes the current chapter's unfinished recap. Chapter numbers are positive integers supplied explicitly. Recaps have a title and up to 400 characters of text.
- An `end` instruction can include a `recap` object with the same chapter, title and text fields. Reading the last line saves it as finished. The end card displays the saved text.

## Remembered lines in version 1.3

A spoken or narrated line may include `"pin": true`. Omit the field for ordinary lines. A save adds two arrays, separate from the scene ids in `remembered`.

- `pins` holds at most 20 unique lines, newest first. Each stores `scene_id`, zero-based `line_index`, the scene's full `chapter` string, `speaker` (character id or null) and exact `text`. The reader rejects a missing source line or any mismatch with its chapter, speaker or words. Choice prompts use the last real line index.
- `attempted_pins` holds unique pairs of `scene_id` and `line_index` for story pins already attempted. Each must identify a line marked for automatic pinning. Record the first attempt even when full. Unpinning does not reset it. A player may pin the line manually again.

Notes pairs a chapter label beginning with "Chapter N" with recap number N. Other chapter labels group by exact text. Person pages match the speaker to the note's character id.

Versions 1.0 through 1.2 load with both arrays empty. Starting over clears both arrays and processes the new opening line.

## Party bag in version 1.5

An optional starting `bag` contains one stack per item from `data/items_registry.json`.
The Pass at Dusk starts with `[{"id":"bandage","count":2},{"id":"healing_draught","count":1}]`.
The saved story requires a `bag` array. Older files and saves start with an empty bag,
including an older save opened against a newer story.

A scene can include `{"type":"give","id":"bandage","count":2}` in `remember`.
Apply it once on first entry in list order. Increment an existing stack or append
a new one. Counts must be integers from 1 to 99 and gifts fill a stack up to 99.

Each battle attempt starts with the saved bag. Only Continue subtracts `items_used` before the next scene’s gifts. Drop depleted stacks and ignore `items_left`. Without `items_used` the bag stays unchanged. Leaving, retrying, reloading, skipping and returning to Battle ahead leave the saved bag untouched. Start over restores
the story’s starting supplies. Editable item notes are independent of bag contents.

## Saved story

Save 1.17 adds optional `after`, the scene just read. While present,
`scene_id` is the chosen destination, still unopened at line zero.
Use `after` for the current chapter and new requests. Replay quest records
marked `before: true` at that destination before applying its party changes.
Remove `after` on entry. Older saves have already entered their current scene.
Repair an invalid stop using the preceding scene on the recorded route.
Copy my turn includes `entered: false` only for this stop.

Save 1.15 adds the private [storyteller](ui/STORYTELLER_SCREEN.md) to the save only.
Older saves start with Dawn, no requests and no attempted battle.

- `storyteller` is `dawn`, `echo`, `ink`, `hush` or `fate`. An unknown voice falls back to Dawn.
- `requests` holds `{ chapter, scene_id, text }` in the order sent. Use the full chapter
  text and current scene ID. Trim the text, collapse whitespace to single spaces
  and keep 1–300 characters. Drop malformed requests individually. A chapter
  allows five requests across all scenes with that chapter text.
- Optional `tried` names the pending story battle scene once the player enters
  Prepare. Ignore it on load unless the same battle is still pending. Clear it
  on scene entry or recording a battle. Quests leave it alone.
- Greetings, replies and help are local. Only the player's requests persist.

Save 1.14 adds optional `locked` and loadout preferences to each setup row.
Each lock names one slot, `weapon`, `armor`, `first` or `second`. Keep only
known slots, once each. Clear locks on departure or death. A loadout can
include `gear` alongside `name` and `setup`. Its optional `element` uses
the armor elements Fire, Ice and Lightning in lowercase. Omit it for ordinary
armor. Its `accessories` array holds two entries of `power`, `guard`, `vigor`,
`swift` or null. On read discard unknown elements and treat unknown kinds
and repeated kinds after the first as empty. Earlier saves have no locks
or gear preferences. Loading them preserves all owned and worn pieces.

Save 1.13 adds owned gear and a quest pin. Earlier versions start with
`gear: []`, no worn pieces and no pinned notice. Assign rewards to existing
eligible notices when loading the board.

- `gear` stacks are unique `{ piece, count }` pairs with counts from 1 to 99,
  including equipment in use. Keys are `weaponId:grade`,
  `startingClassId[:element]:grade` or `fit:kind:grade`, for example
  `bow:fine`, `unit_guard:fire:master` and `light:swift:superior`.
  See [piece definitions](../data/gear_pieces.json). Plain pieces have no key.
- Each setup row may have `worn` beside `setup`, with optional `weapon`,
  `armor` and `accessories` (up to two keys or null places). On load drop
  unknown pieces and invalid pins. Allocate stock in party order, clearing
  excess, incompatible or duplicate-kind equipment.
- `quests.pinned` optionally names one posted quest. Offers can carry a
  `piece` key. Successful quest log entries store the paid key.
- Copy my turn adds `gear` to equipped members as names in slot order and
  `piece` to rewarded quest entries as the displayed name.

Save 1.12 adds `mode_changed`, a boolean. All older saves receive false.
Keep the existing `story_mode` setting. A change of difficulty applies from
the next fight. Keep earlier defeats and deaths valid in either difficulty.

With `story_mode` true, battle records and quest log entries may carry
`enemy_shift` (−2, −1, 1 or 2) and `xp` ("none" or "double"). Omit Same
and Normal. Record the shift from a fought summary or the sent party's
orders. Never replay either field to determine saved levels. Copy my turn
includes both fields when present in the arrival battle and recent quests.
Copy battle result includes the shift when present.

Save 1.11 adds the following to 1.10.

- `story_mode` is a per-story boolean, initially false.
- `resting` lists distinct characters with `character`, `fate` (wounded or
  downed) and `left` (1 or 2, only 1 for wounded). Drop rows outside the
  party on load. Historical lineups are checked without current rests.
- `rest_days` lists days spent resting. Together with the quest days they
  cover each day before today exactly once.
- Battle records and quest entries may have `told: true`. Only these may
  have `words` (1–500 characters) and `wounded` (distinct lineup IDs
  outside down and dead). A told battle always has null turns, including
  when someone fell. Older saves gain empty lists and Story mode off.

The board fields introduced in 1.10 remain.

- `day` starts at 1 and equals one plus the number of settled quests and rest days.
- `quests` stores a 32-bit seed, draw count `draws`, current scene chapter
  text `chapter`, ordered `board` and `seen` (quest ID to last draw number).
  Each offer holds `quest`, `level`, `size` and remaining `days`. Remove obsolete
  IDs from the board and refill when opening Camp. Keep past log entries.
- `quest_log` records one row per settled quest in order. Each row stores `quest`,
  `title`, `level`, `day`, `outcome` (done or failed), `lineup`, `down`,
  `dead`, `scene_id` and counts of `choices` and `battles`. On route replay
  consume rows after that scene's party changes at exactly those counts,
  before its exit. Validate that each lineup was present and each casualty
  fought. The protagonist cannot die in the log. Remove the dead before
  checking later fights. Reject unmatched rows. The pool can change freely.

Saves before 1.10 start on day 1 with an empty log. Derive the seed from story
ID and saved timestamp. Fill the board for a party with a recorded battle.
Start over, a fresh paste and Jump reset the day and quest history.
Only the server reads the encounter casts in `data/quests.json`. Prepare
requests contain a quest ID, level, size, story ID and character IDs and
names. An ambush requires a second request at Start battle.

Version 1.9 adds a `progress` list with rows like this one.

```json
{ "character": "char_player", "level": 10, "xp": 75,
  "growth": [{ "from": 1, "focus": ["attack"] }, { "from": 10, "focus": ["speed"] }] }
```

Require one row per party member and unique, known character IDs. Departures retain progress. Death removes it along with the setup. Without a party use an empty list.
Levels run from 1 to 40. XP is a nonnegative integer below the next step cost, zero at 40. Growth starts at 1 and advances strictly through the current level.
A focus set at 10 first affects the step to 11. A story file supplies none of these fields.

Migrate older saves through 1.8. Use the pending fight's level, otherwise
the last recorded fight's level, otherwise the nearest reachable fight's
level or 1. Start at zero XP. Move the old effective focus into the first
segment and remove setup focus. Preserve an implicit promotion by writing
its key. Keep explicit choices, including null. Versions 1.8 through 1.17 check past
ambush opponent IDs on the server without exposing the hidden cast.

Never infer a saved balance from battle records. Keep the highest published
cost per step in `historicalCosts` when tuning `data/progression.json`.
If a lower cost makes a previously valid balance cover a level, carry that
balance forward. Never replay rewards on load.

Version 1.7 adds `setups`. Older saves receive an empty list. Each entry has a unique story `character`, a `setup` checked by the battle schema and `loadouts` (named setups, initially empty). No party or supply check applies on load. Start battle writes the choices. Returning to a lower level leaves higher-level choices intact. Permanent deaths remove entries and departures keep them. Start over and Jump clear the list.

Camp writes `setups` and training changes to `progress` and saves edits immediately. Prepare commits its edits at Start battle. Each member can save three loadouts in the existing array. Each is `{ name, setup, gear? }`, with a trimmed name of 1 to 20 characters, unique per member ignoring case. Write only `weapon` and the two ordered `items` slots in the loadout setup. Ignore any other fields in older loadouts when equipping. A loadout reserves no stock. Older loadouts without gear leave armor and accessories alone. Camp assigns items over the whole party in last line-up order followed by remaining party order. A shortage leaves a slot empty. These editing rules add no validation to existing saves.

The save stores the current `party` in the same shape and order as the story file. Each battle record also stores `lineup`, the ordered character IDs who fought, excluding guests. The selection is local to the visit until Continue.

Version 1.8 adds `mode`. New games write `easy` or `standard`. The reserved value `hardcore` follows Standard. Migrate every earlier save to Easy. Old `fallen` lists become `dead` for slay-the-brute, the-rearguard, the-burning-ford, the-ember-circle, the-night-riders and the-proving-ground. For every other battle they become `down`. This list is fixed independently of the current index. Easy saves can therefore contain earlier deaths.

To read older saves, start from the file’s party. Follow recorded choices, jumps and battle exits through the current scene, applying each scene’s party changes once. Infer historical lineups from starting members, required members and recorded falls, leaving out newly added optional recruits. Remove permanent deaths as their records are replayed. Add missing recruit notes without overwriting edits or restoring deleted notes. Do not replay gifts or history. Validate a current save against this same route, including party order, roster IDs, protagonist, required members and recorded falls. Only older stories without a party may retain an empty party.

One document per story keeps the `story_id`, current `scene_id` and zero-based `line_index`. An index equal to the line count means the reader is showing choices, a battle card, a chapter card or an ending. A jump starts at the first visible line of its destination. The ordered `choices` list records each decision as a pair of `scene_id` and `choice_id`. The chosen text appears as the player's first earlier line on entering that scene. Only an end card sets `finished` to true. The UTC timestamp `updated_at` records when progress last changed.

Versions 1.1 and later require an ordered `battles` list. Each entry records the scene that started the battle and an `outcome` of `victory` or `defeat`. Continue appends the result, awards XP and saves line zero of the destination before showing [results](ui/RESULTS_SCREEN.md). Trying again leaves the list unchanged. Only the card position persists during play. Reloading discards the fight.

Fought battle records use positive integer `turns`. Told records use null. Each record has two disjoint lists of unique character IDs, `down` and `dead`, from the final fates of the lineup, guests and tied opponents. Fled and absent characters appear in neither list. Only permanent losses in the party remove party members. A down member stays. A dead member and their setup leave in any mode. The first matching branch determines the destination during play and replay. A Standard defeat with a fielded protagonist records nothing in a fought battle. A sent party records either outcome.

Continue writes “Was struck down in the battle at <battle title>.” for down and “Died in the battle at <battle title>.” for dead, once per linked person even when locked. Skip deleted notes. Replay never writes history. Leaving, retrying and returning before battle record nothing. Records before 1.4 have empty lists and `turns: null`.

Version 1.2 adds four arrays to the 1.1 example below.

- `notes` stores notes with a boolean `locked` flag. Each person also has a newest-first `history` of chapter and text pairs.
- `recaps` stores one entry per chapter with chapter, title, text and boolean `locked` and `finished` flags.
- `remembered` stores scene ids whose updates have run, so returning or reloading cannot repeat them.
- `deleted` stores removed note ids so a later update cannot recreate a deleted note or its history.

Story entries start unlocked. New player notes and edits to notes or recaps lock them unless explicitly unlocked. Locked content is protected. A “so far” update leaves a locked recap unchanged. An ending marks an unfinished recap as finished and supplies its title. It preserves locked text and the lock, or replaces unlocked text with the ending recap. Later story writes leave finished recaps untouched. The editor derives attribution from the lock and unsaved changes without storing a separate author field. History additions are independent of the person lock. Starting over resets all four arrays to their initial values.

The reader gives a 1.0 save an empty battle list. Versions 1.0 and 1.1 receive starting notes and empty history, recap and tracking lists without replaying earlier updates. The next write uses 1.17 through `src/story/storage.ts` alone. Starting at the first scene, it follows jumps and consumes the next choice or battle record according to the scene type. All records must match the route and lead to the saved position. Saves pointing to removed scenes start fresh.

```json
{
  "schema_version": "1.1",
  "story_id": "the-pass-at-dusk",
  "scene_id": "hold_victory",
  "line_index": 0,
  "choices": [{ "scene_id": "road", "choice_id": "hold" }],
  "battles": [{ "scene_id": "hold", "outcome": "victory" }],
  "finished": false,
  "updated_at": "2026-12-15T12:00:00.000Z"
}
```

An unreadable save, an unsupported version or a route or position that no longer matches the story starts a fresh reading.

## Playtest story (test tools)

The catalog reserves `playtest`. With `TEST_TOOLS` on, the browser keeps one raw story at
`legendsmith:playtest:story` and its ordinary save at `legendsmith:story:playtest`.
Read from the first opening brace to the last closing brace. A whole story replaces the
source and takes the reserved id. A pack needs an existing story and contains
one or more of `scenes`, `characters` and `places`. Replace matching ids in place
and append new entries in pack order. Omitted rows stay. A pack cannot clear
places, remove a place or change its name or kind. To add spots, links, a direction
or a picture, send the complete place including any existing fields to keep. Check the complete
result before changing either document.

POST `{ "story": … }` to `/api/playtest` (300 KB maximum). For each missing choice,
jump, chapter or battle destination, including conditional exits, append one temporary ending
with the first referring scene's chapter, place and `at` if present. Leave out
`spot`, `carried` and the referring scene's `picture`. Its narration is “The story
is not written past this point yet.” and its ending is “Waiting for the storyteller.”
Run the regular story validator and prepare all battle screens. Return the checked
story, battles and ordered `openEnds` separately. Errors leave both documents intact.
Only the browser keeps the source. Temporary scenes never enter it. Check for a different chapter on a chapter exit once its real destination exists.

Wait at line zero. When a paste fills the current end, use the usual travel rule.
Defer remember instructions and automatic pins until entry. Quests at the
placeholder came before the real scene's party changes.
Restart an incompatible save in the same mode. A fresh playtest defaults to Standard. Jump and Start over retain the selected mode. Keep other progress unchanged.

Copy my turn writes `LEGENDSMITH TURN v1`, a newline and two-space JSON. Include
`storyteller` (the ID), `requests` (every request as `{ chapter, scene, text }`, oldest first),
`mode`, `story_mode`, `resting`, `days_rested` (count), `day`, `quests` (latest five quest log entries, newest first, with title, outcome, day, down and dead), `expected_level`, `waiting_for`, `arrived_by` (battle arrivals include `down` and `dead`), `chapter`, the ordered `party` with `level`, names and protagonist
flags, `bag`, newest-first `pins`, `player_notes` (locked notes followed by locked or finished recaps with their saved titles)
and `open_ends`. Prefer the last battle when its first matching outcome exit leads here,
then the last choice when its destination matches, otherwise report a jump.
Only for stories with places, include `places`, the current scene's place ID
in `at` and its `spot` ID if present. Each place has `id`, `name`, `kind` and
any supplied `near`, `known`, `shop`, `direction` and `spots`. Leave `picture`
and `carried` out of the turn.

With TEST_TOOLS on, Copy battle result writes `LEGENDSMITH BATTLE v1`, a newline
and two-space JSON. The object contains `scene`, `battle`, `title`, `mode`,
`outcome`, `turns`, `lineup` (character ids, excluding guests), `down`, `dead`, `units`,
`key_events`, `items_used` and `items_left`. Missing item lists become empty arrays.
A real 1.4 result carries every summary unit with ID, name, optional role, class, faction and fate. Keep event order, tag, unit_id and detail. An inline encounter supplies its title and difficulty instead of a catalog ID. Copy my turn includes the remembered result on arrival from that fight.

Continuing a battle in any story writes one separate browser entry at
`legendsmith:playtest:battle` with `story_id`, the resulting battle record `count`
and `result`. A real result uses the object above. A skip stores `skipped: true`
and only the fields from scene through dead. Skips use the ordinary continuation
with the default lineup, standing, down or dead fates and no inventory update.
For a battle arrival, include `arrived_by.result` in the turn only when both story
id and count match. Ignore old results without the new fields.

Jump to a scene starts fresh and searches breadth-first, keeping the first arrival
at each scene for each distinct set of reaction answers. Read visible lines and follow chapter endings, jumps and choices in their usual order. At a
battle try a five-turn win with nobody fallen, then a win with each default fighter
down individually. In Standard try each companion dead individually. Only Easy repeats the search for a loss. Ignore refused skips. Use the first route
to the target only if its save passes `fitsStory`. This includes all normal scene
entry effects and leaves the reader at the first visible line, line zero at an open end.

Copy save writes `LEGENDSMITH SAVE v1`, a newline and the playtest save as two-space
JSON. Load save reads from the first opening brace to the last closing brace and
uses the same version checks, migrations and route checks as normal save loading.
A successful jump or restore replaces playtest progress and forgets the separate
playtest battle result. Cancellation, invalid input and unreachable destinations
leave progress and the remembered result alone.

In playtest choice scenes with two or three options, a typed action appends one
ordinary choice to the raw source. Collapse each run of whitespace to one space,
trim and limit the text to 200 characters. Reject blank actions, non-choice scenes
and full choice lists. Use `own_<scene id>_<number>` for both id and goto. Start at
1 and take the first number free across choice ids, scene ids and open ends.
The new destination becomes an open end. No placeholder goes into storage.

Check the updated source through the playtest route before writing anything.
On failure keep the draft and previous story and save. On success write the raw
story, choose the new option on the checked story and write the normal save before
replacing the session story. The usual pack and scene entry rules apply.

Every `LEGENDSMITH TURN v1` includes `choices` in save order. Each entry has
`scene`, `choice_id`, the current story's `text` and a boolean `typed` that is
true for ids beginning with `own_`. For a typed choice arrival also include
`typed: true` in `arrived_by`. Other arrivals keep their existing fields.

Copy my turn includes `told`, `wounded` and `words` when present in a battle arrival or recent quest.
