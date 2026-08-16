export const COLS = 20;
export const ROWS = 20;
export const HEART_SCORE = 10;
export const HIT_PENALTY = 10;
export const STAR_SCORE = 25;
export const INVULN_TICKS = 10;
export const POWER_EVERY = 22;

export type DiffKey = "easy" | "normal" | "hard";

export const DIFFICULTY = {
  easy: { label: "Kolay", tick: 155, obstacles: 6, enemies: 1, lives: 3, enemyEvery: 3 },
  normal: { label: "Normal", tick: 122, obstacles: 10, enemies: 2, lives: 3, enemyEvery: 2 },
  hard: { label: "Zor", tick: 92, obstacles: 14, enemies: 3, lives: 2, enemyEvery: 1 },
} as const;
