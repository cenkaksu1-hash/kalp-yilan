export type Dir = "up" | "down" | "left" | "right";
export type Mode = "solo" | "duo";
export type Difficulty = "easy" | "normal" | "hard";
export type PowerKind = "shield" | "star" | "slow";

export type Cell = { x: number; y: number };

export type Player = {
  name: string;
  body: Cell[];
  dir: Dir;
  next: Dir;
  target: string[];
  got: number;
  score: number;
  lives: number;
  maxLives: number;
  combo: number;
  maxCombo: number;
  shield: boolean;
  invuln: number;
  color: string;
  head: string;
};

export type Heart = {
  x: number;
  y: number;
  letter: string;
  forPlayer: number;
};

export type Enemy = { x: number; y: number };

export type PowerUp = { x: number; y: number; kind: PowerKind };

export type Settings = {
  mode: Mode;
  wrapWalls: boolean;
  difficulty: Difficulty;
  name1: string;
  name2: string;
};

export type GameEvent =
  | { type: "collect"; x: number; y: number; player: number }
  | { type: "hit"; x: number; y: number; player: number }
  | { type: "die"; player: number }
  | { type: "win"; player: number }
  | { type: "power"; kind: PowerKind; x: number; y: number }
  | { type: "combo"; player: number; combo: number };

export type GameState = {
  settings: Settings;
  players: Player[];
  hearts: Heart[];
  obstacles: Cell[];
  enemies: Enemy[];
  powerUps: PowerUp[];
  tick: number;
  running: boolean;
  paused: boolean;
  slowUntil: number;
  over: { title: string; text: string; win: boolean } | null;
  events: GameEvent[];
};
