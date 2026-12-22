import type { Focus } from "../src/engine/core/focus";
import { promotionFor } from "../src/translate/promotions";
import { candidates, type EnemyLineup } from "../src/translate/standaloneParty";
import { classes } from "../src/story/lineupBattle";
import { Badge } from "./BattleIcon";

export type EnemyControls = EnemyLineup & {
  max: number; promotions: string[]; level: number;
  shuffle: () => void; reset: () => void; toggle: (id: string) => void;
  chooseWeapon: (id: string, weapon: string) => void;
  chooseFocus: (id: string, focus: Focus) => void;
};

export function shuffleEnemy(enemy: EnemyLineup, random: () => number): EnemyLineup {
  const pool = [...candidates];
  const picks = enemy.chosen.map(() => pool.splice(Math.floor(random() * pool.length), 1)[0]);
  return { ...enemy, chosen: candidates.filter(id => picks.includes(id)) };
}

type Side = { chosen: string[]; promotions: string[]; max: number };

export function LabPanels({ enemy, open, ...party }: Side & {
  enemy: EnemyControls; open: (side: "ally" | "enemy") => void;
}) {
  function panel(side: Side, faction: "ally" | "enemy") {
    const red = faction === "enemy";
    return <section>
      <h2>{red ? "Enemy" : "Your party"} <small>{side.chosen.length} chosen · up to {side.max}</small></h2>
      <div className="lineup-chips">
        {side.chosen.map(id => {
          const promotion = side.promotions.includes(id) ? promotionFor(id) : undefined;
          const name = promotion?.name ?? classes.get(id)!.name;
          return <span key={id} className={faction}>
            <Badge unit={{ rosterRef: id, name, faction, promotedLetters: promotion?.letters }} />{name}
          </span>;
        })}
      </div>
      <div className="actions">
        <button onClick={() => open(faction)}>{red ? "Change enemy" : "Change party"}</button>
        {red && <button onClick={enemy.shuffle}>Shuffle</button>}
      </div>
    </section>;
  }
  return <>{panel(party, "ally")}{panel(enemy, "enemy")}</>;
}
