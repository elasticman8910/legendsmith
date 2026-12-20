import {
  adjustPoint, presetAllocation, trainingPoints, trainingStats, unspent, type Allocation, type TrainingStat,
} from "../src/engine/core/training";

export const statNames = {
  hp: "HP", attack: "Attack", magic: "Magic", defense: "Defense", resistance: "Resist", speed: "Speed",
};

export type TrainingEditor = {
  points: Allocation;
  change: (points: Allocation) => void;
};

type Props = TrainingEditor & { level: number; preset: TrainingStat; bodyHp: number };

export function TrainingPicker({ level, preset, bodyHp, points, change }: Props) {
  const left = unspent(points, level);
  const hpWorth = bodyHp % 6 === 0 ? bodyHp / 6 : (bodyHp / 6).toFixed(1);
  return <section className="training">
    <h2>Training <small>{trainingPoints(level)} points at level {level}</small></h2>
    {trainingStats.map(stat => {
      const name = statNames[stat];
      const count = points[stat];
      return <div key={stat} className={count ? "training-row trained" : "training-row"}>
        <span><b>{name}</b><small>+{stat === "hp" ? hpWorth : 1} each</small></span>
        <button aria-label={`Take a point from ${name}`} disabled={!count}
          onClick={() => change(adjustPoint(points, level, stat, -1))}>−</button>
        <span className="point-count" aria-label={`${count} points in ${name}`}>{count}</span>
        <button aria-label={`Add a point to ${name}`} disabled={!left}
          onClick={() => change(adjustPoint(points, level, stat, 1))}>+</button>
      </div>;
    })}
    <footer>
      <span aria-live="polite" className={left ? "unspent" : undefined}>{left} left to place</span>
      <button onClick={() => change(presetAllocation(preset, level))}>Reset</button>
    </footer>
  </section>;
}
