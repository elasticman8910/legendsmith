# Story files and saved stories

Both documents use `schema_version` "1.0". Unknown fields are rejected.

## Story file

Each entry in `data/stories/index.json` gives the story's `id`, JSON `file` name, `title` and `description`. The file under `data/stories/` repeats that metadata except for the filename.

- Each character has a permanent, unique `id` and a display `name`. The player is `char_player`, displayed as "You".
- `start` names the first scene. Each scene has a unique `id`, a `chapter`, a `place`, one or more ordered `lines` and a `next` instruction. Every scene must be reachable from the start.
- Each line has `text`. A spoken line records a listed character id as `speaker` and an `expression` from `data/vocab.json`, even in text-only mode. Narration uses a null speaker and omits the expression.
- When `next.type` is `choices`, its `choices` list holds two to four options. Each has an `id` unique across the story's choices, a button label in `text` and a destination scene id in `goto`.
- When the type is `goto`, `scene` names the destination. All destinations must exist. When the type is `end`, `ending` supplies the last message. At least one scene must end the story.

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

One document per story keeps the `story_id`, current `scene_id` and zero-based `line_index`. An index equal to the line count means the choices are visible or the end card is showing. A jump goes directly to line zero of its destination. The ordered `choices` list records each decision as a pair of `scene_id` and `choice_id`. The chosen text appears as the player's first earlier line on entering that scene. Only an end card sets `finished` to true. The UTC timestamp `updated_at` records when progress last changed.

```json
{
  "schema_version": "1.0",
  "story_id": "the-pass-at-dusk",
  "scene_id": "hold",
  "line_index": 0,
  "choices": [{ "scene_id": "road", "choice_id": "hold" }],
  "finished": false,
  "updated_at": "2026-12-15T12:00:00.000Z"
}
```

An unreadable save, an unsupported version or a route or position that no longer matches the story starts a fresh reading.
