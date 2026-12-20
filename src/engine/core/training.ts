// This order also breaks ties when a lower level leaves fewer points to spend.
export const trainingStats = ["hp", "attack", "magic", "defense", "resistance", "speed"] as const;
export type TrainingStat = typeof trainingStats[number];
export type Allocation = Record<TrainingStat, number>;
export type PartyTraining = Record<string, Allocation>;

export function trainingPoints(level: number) {
  return 3 + Math.floor(level / 5);
}

export function presetAllocation(stat: TrainingStat, level: number): Allocation {
  const points = { hp: 0, attack: 0, magic: 0, defense: 0, resistance: 0, speed: 0 };
  points[stat] = trainingPoints(level);
  return points;
}

export function unspent(points: Allocation, level: number) {
  return trainingPoints(level) - trainingStats.reduce((sum, stat) => sum + points[stat], 0);
}

export function validAllocation(points: Allocation, level: number) {
  return trainingStats.every(stat => Number.isInteger(points[stat]) && points[stat] >= 0)
    && unspent(points, level) >= 0;
}

export function adjustPoint(points: Allocation, level: number, stat: TrainingStat, delta: 1 | -1) {
  if (delta === 1 ? unspent(points, level) === 0 : points[stat] === 0) return points;
  return { ...points, [stat]: points[stat] + delta };
}

export function changeTrainingLevel(points: Allocation, preset: TrainingStat, from: number, to: number) {
  if (points[preset] === trainingPoints(from)) return presetAllocation(preset, to);
  const next = { ...points };
  while (unspent(next, to) < 0) {
    const largest = trainingStats.reduce((best, stat) => next[stat] > next[best] ? stat : best);
    next[largest]--;
  }
  return next;
}
