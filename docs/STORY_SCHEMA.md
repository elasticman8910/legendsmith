# Story files and saved stories

New stories and saves use `schema_version` "1.1". Readers also accept version "1.0". Unknown fields are rejected.

## Story file

Each entry in `data/stories/index.json` gives the story's `id`, JSON `file` name, `title` and `description`. The file under `data/stories/` repeats that metadata except for the filename.

- Each character has a permanent, unique `id` and a display `name`. The player is `char_player`, displayed as "You".
- `start` names the first scene. Each scene has a unique `id`, a `chapter`, a `place`, one or more ordered `lines` and a `next` instruction. Every scene must be reachable from the start.
- Each line has `text`. A spoken line records a listed character id as `speaker` and an `expression` from `data/vocab.json`, even in text-only mode. Narration uses a null speaker and omits the expression.
- When `next.type` is `choices`, its `choices` list holds two to four options. Each has an `id` unique across the story's choices, a button label in `text` and a destination scene id in `goto`.
- When the type is `goto`, `scene` names the destination. All destinations must exist. When the type is `end`, `ending` supplies the last message. At least one scene must end the story.
- Version 1.1 adds a fourth instruction, `battle`. Its `battle` field must match an id in `data/battles/index.json`. Both `victory` and `defeat` must name scenes in this story. Both destinations count when checking reachability. The battle supplies its own title and objectives.

For example, the hold scene in The Pass at Dusk ends with this instruction.

```json
{ "type": "battle", "battle": "hold-the-pass", "victory": "hold_victory", "defeat": "hold_defeat" }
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

## Saved story

One document per story keeps the `story_id`, current `scene_id` and zero-based `line_index`. An index equal to the line count means the reader is showing choices, a battle card or an ending. A jump goes directly to line zero of its destination. The ordered `choices` list records each decision as a pair of `scene_id` and `choice_id`. The chosen text appears as the player's first earlier line on entering that scene. Only an end card sets `finished` to true. The UTC timestamp `updated_at` records when progress last changed.

Version 1.1 saves require an ordered `battles` list. Each entry records the scene that started the battle and an `outcome` of `victory` or `defeat`. Continue story appends the result and opens line zero of the corresponding scene. Trying again leaves the list unchanged. Only the card position persists during play. Reloading discards the fight.

The reader treats a 1.0 save as having an empty battle list and writes 1.1 on the next update. Starting at the first scene, it follows jumps and consumes the next choice or battle record according to the scene type. All records must match the route and lead to the saved position. Saves pointing to removed scenes start fresh.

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
