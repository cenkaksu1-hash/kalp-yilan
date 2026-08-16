import { DIFFICULTY, HEART_SCORE, HIT_PENALTY, INVULN_TICKS, POWER_EVERY, STAR_SCORE } from "./constants";
import type { Cell, Dir, GameEvent, GameState, Player, PowerKind, Settings } from "./types";

export const COLS = 20;
export const ROWS = 20;

export const DIRS: Record<Dir, Cell> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const OPPOSITE: Record<Dir, Dir> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

export function lettersOf(name: string): string[] {
  return Array.from(name.trim().replace(/\s+/g, "")).map((ch) =>
    ch.toLocaleUpperCase("tr-TR"),
  );
}

function key(c: Cell): string {
  return `${c.x},${c.y}`;
}

function wrap(n: number, max: number): number {
  return ((n % max) + max) % max;
}

function occupied(state: GameState, extra: Cell[] = []): Set<string> {
  const set = new Set(extra.map(key));
  for (const p of state.players) for (const s of p.body) set.add(key(s));
  for (const h of state.hearts) set.add(key(h));
  for (const o of state.obstacles) set.add(key(o));
  for (const e of state.enemies) set.add(key(e));
  for (const u of state.powerUps) set.add(key(u));
  return set;
}

function emptyCell(state: GameState, extra: Cell[] = []): Cell {
  const used = occupied(state, extra);
  for (let i = 0; i < 160; i++) {
    const cell = {
      x: Math.floor(Math.random() * COLS),
      y: Math.floor(Math.random() * ROWS),
    };
    if (!used.has(key(cell))) return cell;
  }
  return { x: 1, y: 1 };
}

function spawnHeart(state: GameState, forPlayer: number): void {
  const p = state.players[forPlayer];
  const letter = p.target[p.got] ?? p.target[p.target.length - 1];
  const pos = emptyCell(state);
  state.hearts.push({ ...pos, letter, forPlayer });
}

function makePlayer(
  name: string,
  target: string[],
  body: Cell[],
  dir: Dir,
  color: string,
  head: string,
  lives: number,
): Player {
  return {
    name,
    body,
    dir,
    next: dir,
    target,
    got: 0,
    score: 0,
    lives,
    maxLives: lives,
    combo: 0,
    maxCombo: 0,
    shield: false,
    invuln: 0,
    color,
    head,
  };
}

export function createGame(settings: Settings): GameState {
  const cfg = DIFFICULTY[settings.difficulty];
  const t1 = lettersOf(settings.name2);
  const t2 = lettersOf(settings.name1);
  const players: Player[] = [
    makePlayer(
      settings.name1,
      t1,
      [
        { x: 3, y: 10 },
        { x: 2, y: 10 },
        { x: 1, y: 10 },
      ],
      "right",
      "#7ad7ff",
      "#d6f4ff",
      cfg.lives,
    ),
  ];

  if (settings.mode === "duo") {
    players.push(
      makePlayer(
        settings.name2,
        t2,
        [
          { x: 16, y: 10 },
          { x: 17, y: 10 },
          { x: 18, y: 10 },
        ],
        "left",
        "#ff7aa8",
        "#ffd0e0",
        cfg.lives,
      ),
    );
  }

  const state: GameState = {
    settings,
    players,
    hearts: [],
    obstacles: [],
    enemies: [],
    powerUps: [],
    tick: 0,
    running: true,
    paused: false,
    slowUntil: 0,
    over: null,
    events: [],
  };

  const blocked = occupied(state);
  let placed = 0;
  while (placed < cfg.obstacles) {
    const cell = {
      x: Math.floor(Math.random() * COLS),
      y: Math.floor(Math.random() * ROWS),
    };
    if (blocked.has(key(cell))) continue;
    if (Math.abs(cell.y - 10) <= 1 && cell.x <= 5) continue;
    if (settings.mode === "duo" && Math.abs(cell.y - 10) <= 1 && cell.x >= 14) continue;
    blocked.add(key(cell));
    state.obstacles.push(cell);
    placed += 1;
  }

  for (let i = 0; i < cfg.enemies; i++) state.enemies.push(emptyCell(state));
  spawnHeart(state, 0);
  if (settings.mode === "duo") spawnHeart(state, 1);
  return state;
}

export function setDir(state: GameState, index: number, dir: Dir): void {
  const p = state.players[index];
  if (!p || state.paused || dir === OPPOSITE[p.dir]) return;
  p.next = dir;
}

export function togglePause(state: GameState): void {
  if (!state.running || state.over) return;
  state.paused = !state.paused;
}

function nextHead(state: GameState, p: Player): Cell {
  const step = DIRS[p.next];
  let x = p.body[0].x + step.x;
  let y = p.body[0].y + step.y;
  if (state.settings.wrapWalls) {
    x = wrap(x, COLS);
    y = wrap(y, ROWS);
  }
  return { x, y };
}

function isObstacle(state: GameState, cell: Cell): boolean {
  return state.obstacles.some((o) => o.x === cell.x && o.y === cell.y);
}

function emit(state: GameState, event: GameEvent): void {
  state.events.push(event);
}

function respawn(player: Player, index: number): void {
  player.invuln = INVULN_TICKS;
  player.combo = 0;
  player.body =
    index === 0
      ? [
          { x: 3, y: 10 },
          { x: 2, y: 10 },
          { x: 1, y: 10 },
        ]
      : [
          { x: 16, y: 10 },
          { x: 17, y: 10 },
          { x: 18, y: 10 },
        ];
  player.dir = index === 0 ? "right" : "left";
  player.next = player.dir;
}

function loseLife(state: GameState, player: Player, index: number): boolean {
  if (player.invuln > 0) return false;
  if (player.shield) {
    player.shield = false;
    player.invuln = 6;
    return false;
  }
  player.lives -= 1;
  player.combo = 0;
  emit(state, { type: "die", player: index });
  if (player.lives <= 0) return true;
  respawn(player, index);
  return false;
}

function punish(state: GameState, player: Player, index: number, at: Cell): void {
  if (player.invuln > 0) return;
  if (player.shield) {
    player.shield = false;
    player.invuln = 6;
    return;
  }
  player.score = Math.max(0, player.score - HIT_PENALTY);
  player.got = Math.max(0, player.got - 1);
  player.combo = 0;
  const mine = state.hearts.find((h) => h.forPlayer === index);
  if (mine) mine.letter = player.target[player.got] ?? player.target[0];
  emit(state, { type: "hit", x: at.x, y: at.y, player: index });
}

function grantPower(state: GameState, player: Player, kind: PowerKind): void {
  if (kind === "shield") player.shield = true;
  if (kind === "star") player.score += STAR_SCORE;
  if (kind === "slow") state.slowUntil = state.tick + 16;
}

function spawnPower(state: GameState): void {
  if (state.powerUps.length > 0) return;
  if (state.tick < 12 || state.tick % POWER_EVERY !== 0) return;
  const kinds: PowerKind[] = ["shield", "star", "slow"];
  const kind = kinds[Math.floor(Math.random() * kinds.length)];
  state.powerUps.push({ ...emptyCell(state), kind });
}

function moveEnemies(state: GameState): void {
  const every = DIFFICULTY[state.settings.difficulty].enemyEvery;
  const delay = state.tick < state.slowUntil ? every + 2 : every;
  if (state.tick % delay !== 0) return;
  const options: Dir[] = ["up", "down", "left", "right"];
  for (const enemy of state.enemies) {
    const shuffled = options.slice().sort(() => Math.random() - 0.5);
    for (const dir of shuffled) {
      const step = DIRS[dir];
      let x = enemy.x + step.x;
      let y = enemy.y + step.y;
      if (state.settings.wrapWalls) {
        x = wrap(x, COLS);
        y = wrap(y, ROWS);
      } else if (x < 0 || y < 0 || x >= COLS || y >= ROWS) {
        continue;
      }
      const next = { x, y };
      if (isObstacle(state, next)) continue;
      if (state.hearts.some((h) => h.x === x && h.y === y)) continue;
      if (state.powerUps.some((u) => u.x === x && u.y === y)) continue;
      if (state.enemies.some((e) => e !== enemy && e.x === x && e.y === y)) continue;
      enemy.x = x;
      enemy.y = y;
      break;
    }
  }

  for (let e = 0; e < state.enemies.length; e++) {
    const enemy = state.enemies[e];
    const hit = state.players.findIndex((p) =>
      p.body.some((s) => s.x === enemy.x && s.y === enemy.y),
    );
    if (hit >= 0) {
      punish(state, state.players[hit], hit, enemy);
      state.enemies[e] = emptyCell(state);
    }
  }
}

function end(state: GameState, title: string, text: string, win: boolean): void {
  state.running = false;
  state.paused = false;
  state.over = { title, text, win };
}

export function tick(state: GameState): GameEvent[] {
  state.events = [];
  if (!state.running || state.paused) return state.events;
  state.tick += 1;
  for (const p of state.players) if (p.invuln > 0) p.invuln -= 1;

  spawnPower(state);
  moveEnemies(state);

  const heads = state.players.map((p) => {
    p.dir = p.next;
    return nextHead(state, p);
  });

  const fatal: boolean[] = state.players.map((p, i) => {
    const next = heads[i];
    const out =
      !state.settings.wrapWalls &&
      (next.x < 0 || next.y < 0 || next.x >= COLS || next.y >= ROWS);
    const self = p.body.some((s) => s.x === next.x && s.y === next.y);
    const wall = out || self || isObstacle(state, next);
    if (!wall) return false;
    return loseLife(state, p, i);
  });

  if (fatal.length > 1 && fatal.every(Boolean)) {
    end(state, "Berabere", "Canlar bitti.", false);
    return state.events;
  }
  if (fatal.some(Boolean)) {
    if (state.settings.mode === "solo") {
      end(state, "Oyun bitti", `${state.players[0].name} · ${state.players[0].score} puan`, false);
      return state.events;
    }
    const loser = fatal[0] ? 0 : 1;
    const winner = 1 - loser;
    end(
      state,
      `${state.players[winner].name} kazandı`,
      `${state.players[loser].name} elendi.`,
      true,
    );
    return state.events;
  }

  state.players.forEach((p, i) => {
    if (!state.running) return;
    const next = heads[i];
    if (p.invuln > 0) {
      const blocked =
        next.x < 0 ||
        next.y < 0 ||
        next.x >= COLS ||
        next.y >= ROWS ||
        isObstacle(state, next) ||
        p.body.some((s) => s.x === next.x && s.y === next.y);
      if (blocked) return;
    }

    const enemyAt = state.enemies.findIndex((e) => e.x === next.x && e.y === next.y);
    p.body.unshift(next);

    const powerIdx = state.powerUps.findIndex((u) => u.x === next.x && u.y === next.y);
    if (powerIdx >= 0) {
      const power = state.powerUps[powerIdx];
      grantPower(state, p, power.kind);
      emit(state, { type: "power", kind: power.kind, x: next.x, y: next.y });
      state.powerUps.splice(powerIdx, 1);
    }

    if (enemyAt >= 0) {
      punish(state, p, i, next);
      state.enemies[enemyAt] = emptyCell(state, [next]);
      p.body.pop();
      return;
    }

    const heartIdx = state.hearts.findIndex(
      (h) => h.x === next.x && h.y === next.y && h.forPlayer === i,
    );
    if (heartIdx >= 0) {
      p.got += 1;
      p.combo += 1;
      p.maxCombo = Math.max(p.maxCombo, p.combo);
      p.score += HEART_SCORE * Math.min(p.combo, 5);
      emit(state, { type: "collect", x: next.x, y: next.y, player: i });
      if (p.combo >= 2) emit(state, { type: "combo", player: i, combo: p.combo });
      state.hearts.splice(heartIdx, 1);
      if (p.got >= p.target.length) {
        end(state, `${p.name} kazandı`, `${p.score} puan · combo ${p.maxCombo}x`, true);
        emit(state, { type: "win", player: i });
        return;
      }
      spawnHeart(state, i);
    } else {
      p.body.pop();
    }
  });

  return state.events;
}
