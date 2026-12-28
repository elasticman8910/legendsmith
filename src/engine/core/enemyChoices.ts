import type { Skill } from "../../translate/skillRegistry";
import type { BattleState, BattleUnit } from "./battleState";
import { possibleMoves } from "./movement";
import { canMount, dismount, dropSquares, mount } from "./riding";
import { canChooseRune } from "./runes";
import { chooseRune } from "./shield";
import { dispelTargets, previewDispel, previewSkillById, skillOptions } from "./skills";
import { leaveForm, previewForm, previewSummon, summonOptions } from "./summon";

const elements = ["fire", "ice", "lightning"] as const;
const find = (s: BattleState, id: string) => s.units.find(u => u.id === id)!;

// Scope selection to previews that use the same controls as a player's tap.
export function* specialChoices(s: BattleState, user: BattleUnit, skill: Skill) {
  const selected = { ...s, selectedUnitId: user.id };
  switch (skill.effect.type) {
    case "dispel":
      for (const { square, target } of dispelTargets(s, user, skill)) {
        // Don't discover hidden opponents by probing for removable buffs.
        if (target?.stealth?.hidden && target.faction !== user.faction) continue;
        const cast = previewDispel(selected, skill.id, square);
        if (cast) yield cast.result;
      }
      break;
    case "summon": {
      const choices = summonOptions(s, user, skill)!;
      for (const element of choices.elements) {
        if (choices.form) {
          const cast = previewForm(selected, element);
          if (cast) yield cast.result;
        }
        for (const tile of choices.tiles) {
          const cast = previewSummon(selected, element, tile);
          if (cast) yield cast.result;
        }
      }
      break;
    }
    case "elemental_shield":
      for (const element of user.rune ? elements : ["fire"] as const) {
        const cast = previewSkillById(s, user.id, skill.id, user.id, element);
        if (cast) yield cast.result;
      }
      break;
    default:
      for (const { aimed } of skillOptions(s, user.id, skill.id)) {
        const cast = previewSkillById(s, user.id, skill.id, aimed.id);
        if (cast) yield cast.result;
      }
  }
}

export function* runeChoices(s: BattleState, id: string) {
  yield s;
  const user = find(s, id);
  if (!canChooseRune(user)) return;
  for (const rune of [...elements, "none"] as const) {
    if (user.rune !== rune) yield chooseRune({ ...s, selectedUnitId: id }, rune);
  }
}

export function* formExit(s: BattleState, user: BattleUnit) {
  if (!user.form) return;
  const selected = { ...s, selectedUnitId: user.id };
  const result = leaveForm(selected);
  if (result !== selected) yield { result };
}

// Each ordinary route can be ridden, walked, or split at a legal drop.
// Mounting may leave a second leg even when the first used all foot movement.
export function* rideChoices(walks: BattleState[], user: BattleUnit) {
  if (!user.canRide) return;
  const id = user.id;
  for (const s of walks) {
    const selected = { ...s, selectedUnitId: id };
    const rider = find(s, id);
    if (rider.mounted) {
      for (const tile of dropSquares(selected, rider)) {
        const foot = dismount(selected, tile);
        yield foot;
        if (!rider.hasMoved) yield* possibleMoves(foot, find(foot, id));
      }
    } else if (canMount(selected, rider)) {
      const mounted = mount(selected);
      yield mounted;
      yield* possibleMoves(mounted, find(mounted, id));
    }
  }
}
