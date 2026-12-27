import { prepareBattle } from "../src/translate/prepareBattle";
import { defaultTicks, fieldLineup } from "../src/translate/standaloneParty";
import { previewArea } from "../src/engine/core/area";
import { releasePreview } from "../src/engine/core/channel";
import type { BattleState } from "../src/engine/core/battleState";
import { at, get } from "./lightningSetup";

const base = prepareBattle("the-proving-ground")!.initialState!;
export function ranger(weapon: "bow" | "sword" | "daggers" = "bow", level = 20) {
  const id = weapon === "sword" ? "fighter" : "scout";
  const ref = "unit_" + id;
  const s = structuredClone(fieldLineup(base, 4, defaultTicks(base), level,
    { [ref]: ["attack", "speed"] }, [ref + ":ranger"], { [ref]: weapon }));
  s.phase = "ally";
  s.selectedUnitId = id;
  s.units.forEach((u, i) => {
    Object.assign(u, at(i, 9), { hp: 300, maxHp: 300, exactSpeed: 10 });
    Object.assign(u.stats, { attack: 50, defense: 14 });
  });
  const user = get(s, id), foe = get(s, "enemy_fighter"), ally = get(s, "guard"), other = get(s, "enemy_guard");
  Object.assign(user, at(4), { exactSpeed: 20 });
  Object.assign(foe, at(5));
  const cast = (tile = at(5), follow?: string) => previewArea(s, id, "charged_shot", tile, follow)!;
  const land = (state: BattleState) => releasePreview(state, get(state, id))!;
  const volley = (tile = at(5)) => previewArea(s, id, "volley", tile)!;
  return { s, user, foe, ally, other, cast, land, volley };
}
