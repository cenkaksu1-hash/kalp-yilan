import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import { Server } from "socket.io";
import { DIFFICULTY } from "../src/game/constants.ts";
import { createGame, setDir, tick, togglePause } from "../src/game/engine.ts";
import type { Difficulty, Dir, GameState } from "../src/game/types.ts";

const PORT = Number(process.env.PORT || 3001);
const ALPHA = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

type Seat = { token: string; name: string; socketId: string | null };
type Room = {
  code: string;
  wrapWalls: boolean;
  difficulty: Difficulty;
  seats: [Seat | null, Seat | null];
  game: GameState | null;
  loop: ReturnType<typeof setInterval> | null;
  countTimer: ReturnType<typeof setInterval> | null;
  idle: ReturnType<typeof setTimeout> | null;
};

const rooms = new Map<string, Room>();

function code(): string {
  let out = "";
  const bytes = randomBytes(4);
  for (let i = 0; i < 4; i++) out += ALPHA[bytes[i] % ALPHA.length];
  return rooms.has(out) ? code() : out;
}

function token(): string {
  return randomBytes(12).toString("hex");
}

function names(room: Room): [string, string] {
  return [room.seats[0]?.name || "Oyuncu 1", room.seats[1]?.name || "Oyuncu 2"];
}

function lobby(room: Room) {
  return {
    code: room.code,
    waiting: !room.seats[0] || !room.seats[1],
    players: room.seats.flatMap((s, i) => (s ? [{ name: s.name, slot: i }] : [])),
  };
}

function stop(room: Room): void {
  if (room.loop) clearInterval(room.loop);
  if (room.countTimer) clearInterval(room.countTimer);
  room.loop = null;
  room.countTimer = null;
}

function bumpIdle(room: Room): void {
  if (room.idle) clearTimeout(room.idle);
  room.idle = setTimeout(() => {
    stop(room);
    rooms.delete(room.code);
  }, 30 * 60 * 1000);
}

function emitAll(io: Server, room: Room, event: string, payload: unknown): void {
  for (const seat of room.seats) {
    if (seat?.socketId) io.to(seat.socketId).emit(event, payload);
  }
}

function startMatch(io: Server, room: Room): void {
  stop(room);
  const [n1, n2] = names(room);
  room.game = createGame({
    mode: "duo",
    wrapWalls: room.wrapWalls,
    difficulty: room.difficulty,
    name1: n1,
    name2: n2,
  });
  room.game.running = false;
  let n = 3;
  emitAll(io, room, "countdown", { n });
  room.countTimer = setInterval(() => {
    n -= 1;
    if (n <= 0) {
      if (room.countTimer) clearInterval(room.countTimer);
      room.countTimer = null;
      if (!room.game) return;
      room.game.running = true;
      emitAll(io, room, "countdown", { n: 0 });
      emitAll(io, room, "state", { game: room.game });
      const ms = DIFFICULTY[room.difficulty].tick;
      room.loop = setInterval(() => {
        if (!room.game || !room.game.running || room.game.paused) return;
        const events = tick(room.game);
        emitAll(io, room, "state", { game: room.game });
        if (events.length) emitAll(io, room, "events", events);
        if (room.game.over) {
          emitAll(io, room, "ended", { game: room.game });
          stop(room);
        }
      }, ms);
      return;
    }
    emitAll(io, room, "countdown", { n });
  }, 650);
}

const app = express();
app.set("trust proxy", 1);
const http = createServer(app);
const io = new Server(http, {
  cors: { origin: true, credentials: true },
  pingInterval: 25000,
  pingTimeout: 60000,
});

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

const dist = path.join(ROOT, "dist");
if (process.env.NODE_ENV === "production") {
  if (!existsSync(path.join(dist, "index.html"))) {
    console.error("dist/ bulunamadı. Önce npm run build çalıştır.");
    process.exit(1);
  }
  app.use(express.static(dist, { index: false, maxAge: "1h" }));
  app.use((req, res, next) => {
    if (req.path.startsWith("/socket.io")) return next();
    res.sendFile(path.join(dist, "index.html"), (err) => {
      if (err) next(err);
    });
  });
}

io.on("connection", (socket) => {
  let joined: { code: string; token: string } | null = null;

  const seatOf = (room: Room) =>
    room.seats.findIndex((s) => s && (s.socketId === socket.id || s.token === joined?.token));

  socket.on("create", async (data: { name: string; wrapWalls: boolean; difficulty: Difficulty }) => {
    const room: Room = {
      code: code(),
      wrapWalls: Boolean(data.wrapWalls),
      difficulty: data.difficulty || "normal",
      seats: [
        { token: token(), name: (data.name || "Oyuncu 1").slice(0, 14), socketId: socket.id },
        null,
      ],
      game: null,
      loop: null,
      countTimer: null,
      idle: null,
    };
    rooms.set(room.code, room);
    bumpIdle(room);
    joined = { code: room.code, token: room.seats[0]!.token };
    await socket.join(room.code);
    socket.emit("joined", { code: room.code, token: joined.token, slot: 0 });
    emitAll(io, room, "lobby", lobby(room));
  });

  socket.on("join", async (data: { code: string; name: string }) => {
    const room = rooms.get((data.code || "").toUpperCase());
    if (!room) return socket.emit("error", { message: "Oda bulunamadı." });
    if (room.seats[1]) {
      return socket.emit("error", { message: "Oda dolu." });
    }
    const seat: Seat = {
      token: token(),
      name: (data.name || "Oyuncu 2").slice(0, 14),
      socketId: socket.id,
    };
    room.seats[1] = seat;
    bumpIdle(room);
    joined = { code: room.code, token: seat.token };
    await socket.join(room.code);
    socket.emit("joined", { code: room.code, token: seat.token, slot: 1 });
    emitAll(io, room, "lobby", lobby(room));
    setTimeout(() => {
      if (!rooms.has(room.code) || !room.seats[0] || !room.seats[1]) return;
      startMatch(io, room);
    }, 450);
  });

  socket.on("reconnect", async (data: { code: string; token: string }) => {
    const room = rooms.get((data.code || "").toUpperCase());
    if (!room) return socket.emit("error", { message: "Oda kapandı." });
    const slot = room.seats.findIndex((s) => s?.token === data.token);
    if (slot < 0) return socket.emit("error", { message: "Oturum bulunamadı." });
    room.seats[slot]!.socketId = socket.id;
    joined = { code: room.code, token: data.token };
    bumpIdle(room);
    await socket.join(room.code);
    socket.emit("joined", { code: room.code, token: data.token, slot });
    emitAll(io, room, "lobby", lobby(room));
    if (room.game) {
      socket.emit("state", { game: room.game });
      if (!room.game.running && !room.game.over) socket.emit("countdown", { n: 1 });
    }
  });

  socket.on("input", (data: { dir: Dir }) => {
    if (!joined) return;
    const room = rooms.get(joined.code);
    if (!room?.game) return;
    const slot = seatOf(room);
    if (slot < 0) return;
    setDir(room.game, slot, data.dir);
    bumpIdle(room);
  });

  socket.on("pause", (on: boolean) => {
    if (!joined) return;
    const room = rooms.get(joined.code);
    if (!room?.game) return;
    if (Boolean(room.game.paused) !== Boolean(on)) togglePause(room.game);
    emitAll(io, room, "state", { game: room.game });
    emitAll(io, room, "paused", { paused: room.game.paused });
    bumpIdle(room);
  });

  socket.on("reset", () => {
    if (!joined) return;
    const room = rooms.get(joined.code);
    if (!room || !room.seats[0] || !room.seats[1]) return;
    startMatch(io, room);
    bumpIdle(room);
  });

  socket.on("leave", () => {
    if (!joined) return;
    const room = rooms.get(joined.code);
    if (!room) {
      joined = null;
      return;
    }
    const code = room.code;
    stop(room);
    socket.leave(code);
    joined = null;
    io.to(code).emit("peerLeft", { message: "Rakip ayrıldı." });
    rooms.delete(code);
  });

  socket.on("disconnect", () => {
    if (!joined) return;
    const room = rooms.get(joined.code);
    if (!room) return;
    const slot = seatOf(room);
    if (slot >= 0 && room.seats[slot]) room.seats[slot]!.socketId = null;
    bumpIdle(room);
  });
});

http.listen(PORT, "0.0.0.0", () => {
  console.log(`Kalp Yılan sunucu http://0.0.0.0:${PORT}`);
});
