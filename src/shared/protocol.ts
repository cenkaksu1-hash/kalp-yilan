import type { Difficulty, Dir, GameState } from "../game/types";

export type LobbyPlayer = { name: string; slot: number };

export type ClientToServer = {
  create: { name: string; wrapWalls: boolean; difficulty: Difficulty };
  join: { code: string; name: string };
  reconnect: { code: string; token: string };
  input: { dir: Dir };
  pause: boolean;
  reset: Record<string, never>;
  leave: Record<string, never>;
};

export type ServerToClient = {
  joined: { code: string; token: string; slot: number };
  lobby: { code: string; players: LobbyPlayer[]; waiting: boolean };
  countdown: { n: number };
  state: { game: GameState };
  events: GameState["events"];
  paused: { paused: boolean };
  peerLeft: { message: string };
  error: { message: string };
  ended: { game: GameState };
};
