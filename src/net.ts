import { io, type Socket } from "socket.io-client";
import type { Difficulty, Dir, GameState } from "./game/types";
import type { LobbyPlayer } from "./shared/protocol";

export type NetHandlers = {
  onConnect?: () => void;
  onJoined: (data: { code: string; token: string; slot: number }) => void;
  onLobby: (data: { code: string; players: LobbyPlayer[]; waiting: boolean }) => void;
  onCountdown: (n: number) => void;
  onState: (game: GameState) => void;
  onEvents: (events: GameState["events"]) => void;
  onEnded: (game: GameState) => void;
  onPaused: (paused: boolean) => void;
  onError: (message: string) => void;
  onPeerLeft: (message: string) => void;
};

let socket: Socket | null = null;

export function connectNet(handlers: NetHandlers): Socket {
  if (socket) return socket;
  socket = io({ autoConnect: true });
  socket.on("connect", () => handlers.onConnect?.());
  socket.on("joined", handlers.onJoined);
  socket.on("lobby", handlers.onLobby);
  socket.on("countdown", (data: { n: number }) => handlers.onCountdown(data.n));
  socket.on("state", (data: { game: GameState }) => handlers.onState(data.game));
  socket.on("events", handlers.onEvents);
  socket.on("ended", (data: { game: GameState }) => handlers.onEnded(data.game));
  socket.on("paused", (data: { paused: boolean }) => handlers.onPaused(data.paused));
  socket.on("error", (data: { message: string }) => handlers.onError(data.message));
  socket.on("peerLeft", (data: { message: string }) => handlers.onPeerLeft(data.message));
  return socket;
}

export function netCreate(name: string, wrapWalls: boolean, difficulty: Difficulty): void {
  socket?.emit("create", { name, wrapWalls, difficulty });
}

export function netJoin(code: string, name: string): void {
  socket?.emit("join", { code: code.trim().toUpperCase(), name });
}

export function netReconnect(code: string, token: string): void {
  socket?.emit("reconnect", { code, token });
}

export function netInput(dir: Dir): void {
  socket?.emit("input", { dir });
}

export function netPause(on: boolean): void {
  socket?.emit("pause", on);
}

export function netReset(): void {
  socket?.emit("reset");
}

export function netLeave(): void {
  socket?.emit("leave");
}
