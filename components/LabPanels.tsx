import { RoleTag } from "./RoleTag";
import type { BattleUnit } from "../src/engine/core/battleState";
import type { BeastEditor } from "./BeastChoice";
import type { TreeEditor } from "./ClassTree";
import { selectedPromotion } from "../src/translate/promotions";
import { candidates, enemyTraining, type ChosenEnemies } from "../src/translate/standaloneParty";
import { classes } from "../src/story/lineupBattle";
import { Badge } from "./BattleIcon";

export type EnemyControls = ChosenEnemies & {
  max: number; promotions: string[]; level: number;
  shuffle: () => void; reset: () => void; toggle: (id: string) => void;
  chooseWeapon: (id: string, weapon: string) => void;
  tree: TreeEditor; beast: (id: string) => BeastEditor;
  togglePromotion: (id: string, key?: string) => void;
};

export function shuffleEnemy(enemy: ChosenEnemies, random: () => number, level: number): ChosenEnemies {
  const pool = [...candidates];
  const picks = enemy.chosen.map(() => pool.splice(Math.floor(random() * pool.length), 1)[0]);
  const chosen = candidates.filter(id => picks.includes(id));
  return { ...enemyTraining(level, chosen), chosen };
}

type Side = { chosen: string[]; promotions: string[]; max: number };

export function LabPanels({ enemy, open, opponents, fixed, inspect, hidden, guests, ...party }: Side & {
  opponents?: BattleUnit[]; hidden?: boolean; guests?: BattleUnit[];
  fixed?: BattleUnit[]; inspect?: (unit: BattleUnit) => void;
  enemy: EnemyControls; open: (side: "ally" | "enemy") => void;
}) {
  function panel(side: Side, faction: "ally" | "enemy") {
    const red = faction === "enemy";
    return <section>
      <h2>{red ? "Enemy" : "Your party"} <small>{side.chosen.length} chosen · up to {side.max}</small></h2>
      <div className="lineup-chips">
        {side.chosen.map(id => {
          const opponent = red && opponents?.find(u => u.rosterRef === id);
          const promotion = selectedPromotion(id, side.promotions);
          const name = promotion?.name ?? classes.get(id)!.name;
          return <span key={id} className={faction}>
            <Badge unit={{ rosterRef: id, name, faction, promotedLetters: promotion?.letters }} />{opponent ? <>{opponent.name} <RoleTag unit={opponent} /></> : name}
          </span>;
        })}
      </div>
      {!red && guests?.map(u => <p key={u.id}>Joining you: {u.name}</p>)}
      <div className="actions">
        <button onClick={() => open(faction)}>{red ? "Change enemy" : "Change party"}</button>
        {red && <button onClick={enemy.shuffle}>Shuffle</button>}
      </div>
    </section>;
  }
  return <>{panel(party, "ally")}{fixed ? <section className="enemy-picker">
    <h2>Enemy</h2>
    {hidden && <p>You cannot see the enemy.</p>}
    {fixed.map(unit => <div key={unit.id} className="party-row">
      <button onClick={() => inspect?.(unit)}>
        <Badge unit={unit} />
        <span className="member-name"><b>{unit.name} <RoleTag unit={unit} /></b><small>Level {unit.level}</small></span>
      </button>
    </div>)}
  </section> : panel(enemy, "enemy")}</>;
}
