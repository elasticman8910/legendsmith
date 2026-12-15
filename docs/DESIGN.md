# Legendsmith - Design

Tagline: Your Story, Your Battles.

## Vision
Legendsmith is a story game where the player shapes the tale and fights its battles. An AI storyteller writes the story with the player. When the story reaches a fight, a rule-based tactical battle engine runs it. The result of the battle goes back to the storyteller, and the story continues from what really happened.

The storyteller never decides who wins a fight. The battle engine never writes story. Each does one job.

## Core loop (story -> battle -> story)
1. Story: the player reads and makes choices. The storyteller writes the next scene.
2. Setup: when a fight starts, the storyteller describes it as a battle config (docs/BATTLE_SCHEMA.md). It may only use units, mechanics and words listed in data/.
3. Check: the validator rejects or repairs anything the engine cannot run.
4. Battle: the player fights on the grid. No AI calls happen during a battle.
5. Summary: the engine writes a battle summary: outcome, turns, key events, what happened to each unit.
6. Story: the storyteller continues from the summary.

## Story layer
Planned for Phase 4. The storyteller runs only before and after battles. It reads the story state and the latest battle summary, and writes scenes and battle configs. All AI calls go through server routes, never from the browser.

## Battle engine
Built and playable. All rules are pure code in src/engine/core/.

- Grid: 10 by 10. Allies start on the bottom rows, enemies on the top rows.
- Turns: the player's side acts, then the enemy side. A turn ends when both have acted.
- Units have HP, attack, defense, move and range. Battle configs may multiply these per unit.
- Movement: up, down, left, right. Units pass through their own side, are blocked by the other side, and cannot stop on an occupied tile. The last move or wait can be undone until another unit acts; an attack can never be undone.
- Damage: attack minus defense, never less than 1.
- Range: column distance plus row distance. Distance 1 is melee. Distance 2 or more is ranged.
- Out of battle: a unit at 0 HP is defeated. A unit can also flee when a trigger says so, for example when its HP drops below a set share.
- Goals: each battle lists ways to win and ways to lose: defeat a target, a unit dies, defeat all, survive a number of turns. Losing is checked before winning. If every ally is out, the battle is lost. If every enemy is out, it is won.
- Enemy behavior: each enemy ranks the attacks it can make this turn: an attack that defeats a unit first, then the most damage, then the lowest HP left. It never hits its own side. A unit's behavior decides how it positions: aggressive_charge closes in by the shortest route, keep_distance shoots from as far away as it can, hunt_target goes for the unit whose loss ends the battle and prefers hitting it over anything else, and hold_ground waits until an ally comes within its reach or it is hurt. Enemies use the same action order as the player: one that attacks from where it stands then moves toward the unit it most wants to hit, and one with nothing to attack moves toward that unit. A keep_distance unit that shoots from where it stands then retreats as far as it can.
- Before any attack the player sees a preview of the exact result. The real attack uses the same calculation.

### Rule settings
Rules that can differ from game to game live in one rules object, separate from the battle config. Defaults:

- action_order: "free". Each unit may move once and attack once per turn, in either order. The other value, "move_then_attack", ends the unit's turn when it attacks.
- line_of_sight: on. A ranged attack hits the first unit standing in the straight line between attacker and target. Melee attacks are never blocked.
- friendly_fire: on. A unit may aim at its own side, and a blocked shot can hit its own side. When off, own-side units cannot be aimed at and shots that would hit them are not offered.
- unit_commitment: on. Once a unit has moved or attacked, the player cannot switch to another unit until it finishes. When off, the player may switch away from a unit that has attacked but not moved.

Players will be able to change these settings later. New rules that could differ between games are added here, not hard-coded.

### Controls
Tapping an ally selects it. Tapping a highlighted tile moves. Tapping an enemy in reach shows the attack preview. Tapping any other unit inspects it. The button row is Attack, Wait, Undo and End turn. Attack opens attack mode, where every unit that can be aimed at is outlined, including allies, and the row becomes Confirm and Cancel. A unit that has moved and cannot hit any enemy finishes automatically. Double-tapping an ally makes it wait, and double-tapping a tile in reach moves the selected unit there and makes it wait. When every unit has finished, a prompt offers End turn or Undo last. While choosing a target, tapping the selected unit cancels targeting. Tapping an enemy shows how far it can move, in light red, and how much farther it can attack, in stronger red. With a unit selected, double-tapping an enemy it cannot yet hit moves the unit to the farthest tile it can attack that enemy from and opens the attack preview.

## Mechanic modules
Planned for Phase 6. A module is an optional rule set that a battle can switch on, listed in data/mechanics_registry.json, so that different stories can fight differently. Nothing here is built yet. Candidates:

- Terrain: tiles that block shots, slow movement or give cover; height.
- Spells and area attacks.
- Delayed and channeled effects: a mage channels a spell onto a unit and it goes off later.
- Elemental resistance and gear. Example the Director wants supported: a mage channels a fire spell onto an ally wearing fire armor, the ally walks into the enemy group, and the spell goes off around them.
- More enemy behaviors and effects for unit dispositions.
- A second battle engine with menu-based turn combat, using the same battle config and battle summary. The battle part of the game must stay replaceable.

## Editable story state
Planned for Phase 4. The story's important facts (characters, places, relationships, inventory, open plot threads) are kept as structured data, not only as chat history, so the story does not drift. The player can view and edit this state at any time, and the storyteller must respect the edits.

## Scope of v1
In: one story at a time, the storyteller, the grid battle engine with rule settings, the full story-battle-story loop, editable story state, a small set of mechanic modules.

Out for v1: multiplayer, AI-generated images or video, voice, a second battle engine, a public module editor.
