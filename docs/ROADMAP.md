# Legendsmith - Roadmap

| Phase | Goal | Status |
|---|---|---|
| 0 | Foundation: repository, rules for agents, hosting | Done |
| 1 | Battle engine: grid, turns, movement, attacks, goals, enemy behavior | Done |
| 2 | Battle summary sent back out of the engine | Done |
| 3 | Feel check: handwritten battles, inspect and preview, free action order, line of sight, friendly fire, attack mode | Done |
| 4 | Story layer: storyteller, story state, editing | In progress |
| 5 | Story to battle: the storyteller writes battle configs; validator loosened and hardened for AI input | Not started |
| 6 | Full loop and mechanic modules | In progress |

## Work order

Skills and Downed, items and the party bag are complete.

1. Area skills (done)
2. Channeling and Silencing Shot (done)
3. Formation before battle, including hidden ambushes (done)
4. Stats and damage (done)
5. First mover by Speed (done, introduced in The Night Riders)
6. Party and Prepare screen (done)
7. Levels to 40 with three growth modes
8. Skill trees
9. Equipment in four slots
10. Gold and shops
11. Bag choice
12. Speed-order mode
13. Training battles
14. Second chapter
15. Storyteller

## Phase 4 progress
The saved party and Prepare screen are built. In The Pass at Dusk, Tobin joins at the pass and can be included or left out of Hold the Pass. The party bag carries through story battles and appears in Notes. The handwritten reader saves progress and supports branching choices. In The Pass at Dusk, choosing to hold the pass leads to a playable battle. Story battles use the cast’s names and record the turn count and who fell. Both victory and defeat can branch on those falls. The Pass at Dusk now has six endings, with falls recorded in person histories. The reader now keeps editable notes, person histories and chapter recaps. The player and story can pin exact lines in Notes. Leaving an unfinished story battle asks for confirmation. The AI storyteller is still planned.

## Phase 3 result
On 2026-12-15 the Director played and won all four handwritten battles and judged the difficulty right: not easy, and winnable with good strategy. No balance changes were needed.

## Decisions still open
- Decided 2026-12-15: the battle screen follows docs/ui/BATTLE_SCREEN.md. New screens get a mockup approved by the Director before they are built.
- A settings screen for the rule settings.
- Whether a shot's path should be the same in both directions.
