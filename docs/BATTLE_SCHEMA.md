# BATTLE_SCHEMA.md

The contract between the Story Layer (LLM) and the Battle Engine.
**This is the seam that makes the battle engine detachable.** Nothing engine-specific
(grid coordinates, sprite names, pathfinding details) may appear in this schema.
The translator describes *intent*; each engine interprets it.

Version this file. Any change to the schema is a versioned change to the whole game.

---

## 1. Inbound: Battle Setup Config

Produced by the Inbound Translator (LLM output → validated JSON).
Consumed by the Battle Engine.

```json
{
  "schema_version": "1.1",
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
- **disposition** — one of a closed vocabulary (`enraged`, `cowardly`, `desperate`,
  `calm`, `fanatical`, ...). The engine translates disposition into stat mods
  and/or behavior defaults; explicit `stat_mods`/`behavior` override.
- **behavior** - optional, one of the behaviors in data/vocab.json: aggressive_charge (default), keep_distance, hunt_target, hold_ground. A behavior the engine has no rule for acts as aggressive_charge.
- **objectives / exit_triggers** — closed vocabulary of condition and action
  types. New types = schema version bump.
- **objectives** — each objective requires `type` and only the fields listed below.
  Any matching objective on a list is sufficient. Defeat takes priority over victory.
  - `defeat_target` requires `target_id`. The named unit must be defeated or have fled.
  - `unit_dies` requires `target_id`. Only the named unit's death counts.
  - `defeat_all` takes no additional fields. In `win`, every enemy must be defeated
    or have fled. In `lose`, the same applies to every ally.
  - `survive_turns` is allowed only in `win` and requires a positive integer `turns`.
    Victory occurs at the end of that turn's enemy phase if the battle is still
    undecided. The turn count does not advance.

### Validation policy

Every inbound config passes through a code validator before the engine sees it:

1. Schema-valid JSON → proceed.
2. Recoverable errors (unknown mechanic, missing optional field) → strip/default,
   log a warning.
3. Fatal errors (unknown roster_ref, no win condition) → retry the LLM once with
   the error message; on second failure, fall back to a generic encounter template.

The engine itself must **never** receive an unvalidated config.

---

## 2. Outbound: Battle Summary

Produced by the Outbound Translator (telemetry → compressed payload).
Consumed by the Story Layer.

```json
{
  "schema_version": "1.0",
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
    "hero": "alive_critical"
  }
}
```

### Field rules

- **key_events** — max 6 entries, ordered by drama, not chronology. Event tags
  are a closed vocabulary: `critical_hit`, `near_death`, `fled`, `unit_killed`,
  `environment_kill`, `objective_failed`, `clutch_save`, `flawless`.
- **unit_fates** — every named unit gets a fate: `alive`, `alive_critical`,
  `dead`, `fled`, `captured`. The story layer uses this to keep continuity
  (dead characters stay dead).
- No raw telemetry, coordinates, damage numbers, or turn-by-turn logs ever
  reach the story layer.

---

## 3. Registries (single source of truth)

Three data files define what the LLM is allowed to reference. The inbound
translator prompt is generated FROM these files — never hand-written separately,
or they will drift apart.

- `data/mechanics_registry.json` — available mechanic modules + short descriptions
- `data/unit_roster.json` — available units + roles
- `data/vocab.json` — dispositions, behaviors, objective types, trigger conditions, actions, factions, environment tags, event tags

**Rule: if it's not in a registry, the LLM can't use it, and the validator
strips it.** Adding content to the game = adding registry entries, which
automatically expands what the story layer can request.
