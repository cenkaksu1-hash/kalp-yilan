import "./style.css";
import { sfxCollect, sfxHit, sfxLose, sfxPower, sfxStart, sfxWin, setMuted, isMuted } from "./game/audio";
import { DIFFICULTY } from "./game/constants";
import { createGame, setDir, tick, togglePause } from "./game/engine";
import { burst, cellCenter, render, stepParticles, VIEW, type Particle } from "./game/render";
import {
  addScore,
  clearRoomSession,
  loadPrefs,
  loadSession,
  savePrefs,
  saveSession,
  topScores,
} from "./game/storage";
import type { Difficulty, Dir, GameState, Mode, Settings } from "./game/types";
import {
  connectNet,
  netCreate,
  netInput,
  netJoin,
  netLeave,
  netPause,
  netReconnect,
  netReset,
} from "./net";

const canvas = document.querySelector<HTMLCanvasElement>("#game")!;
const ctx = canvas.getContext("2d")!;
const stage = document.querySelector<HTMLElement>(".stage")!;
const setup = document.querySelector<HTMLElement>("#setup")!;
const end = document.querySelector<HTMLElement>("#end")!;
const lobby = document.querySelector<HTMLElement>("#lobby")!;
const pauseBtn = document.querySelector<HTMLButtonElement>("#pause")!;
const muteBtn = document.querySelector<HTMLButtonElement>("#mute")!;
const pauseMenu = document.querySelector<HTMLElement>("#pause-menu")!;
const countdownEl = document.querySelector<HTMLElement>("#countdown")!;
const toast = document.querySelector<HTMLElement>("#toast")!;
const roomTag = document.querySelector<HTMLElement>("#room-tag")!;
const netError = document.querySelector<HTMLElement>("#net-error")!;
const joinCodeInput = document.querySelector<HTMLInputElement>("#join-code")!;

let state: GameState | null = null;
let timer = 0;
let particles: Particle[] = [];
let shake = 0;
let counting = false;
let ended = false;
let online = false;
let mySlot = 0;
let roomCode = "";

function fitCanvas(): void {
  const rect = stage.getBoundingClientRect();
  const css = Math.max(120, Math.floor(Math.min(rect.width, rect.height)));
  canvas.style.width = `${css}px`;
  canvas.style.height = `${css}px`;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = VIEW * dpr;
  canvas.height = VIEW * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function readSettings(): Settings {
  const mode = (document.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value ??
    "solo") as Mode;
  const wrapWalls =
    document.querySelector<HTMLInputElement>('input[name="wrap"]:checked')?.value === "yes";
  const difficulty = (document.querySelector<HTMLInputElement>(
    'input[name="diff"]:checked',
  )?.value ?? "normal") as Difficulty;
  return {
    mode,
    wrapWalls,
    difficulty,
    name1: document.querySelector<HTMLInputElement>("#name1")?.value.trim() || "Cenk",
    name2: document.querySelector<HTMLInputElement>("#name2")?.value.trim() || "Zerda",
  };
}

function livesHtml(n: number, max: number): string {
  return Array.from({ length: max }, (_, i) => (i < n ? "❤" : "♡")).join(" ");
}

function paintHud(): void {
  if (!state) return;
  state.players.forEach((p, i) => {
    const nameEl = document.querySelector(`#p${i + 1}-name`);
    const lettersEl = document.querySelector(`#p${i + 1}-letters`);
    const scoreEl = document.querySelector(`#p${i + 1}-score`);
    const livesEl = document.querySelector(`#p${i + 1}-lives`);
    const comboEl = document.querySelector(`#p${i + 1}-combo`);
    const card = document.querySelector(`.player-card.p${i + 1}`);
    if (nameEl) nameEl.textContent = online && mySlot === i ? `${p.name} · sen` : p.name;
    if (lettersEl) {
      lettersEl.innerHTML = p.target
        .map((ch, idx) => `<span class="${idx < p.got ? "got" : ""}">${ch}</span>`)
        .join("");
    }
    if (scoreEl) scoreEl.textContent = `${p.score} puan`;
    if (livesEl) livesEl.textContent = livesHtml(p.lives, p.maxLives);
    if (comboEl) comboEl.textContent = p.combo >= 2 ? `${p.combo}x combo` : "";
    card?.classList.toggle("you", online && mySlot === i);
  });
  document.querySelector(".player-card.p2")?.classList.toggle("hidden", state.settings.mode === "solo");
}

function paintRoomTag(): void {
  if (online && roomCode) {
    roomTag.textContent = `Oda ${roomCode}`;
    roomTag.classList.remove("hidden");
  } else {
    roomTag.textContent = "";
    roomTag.classList.add("hidden");
  }
}

function flash(text: string): void {
  toast.textContent = text;
  toast.classList.add("show");
  window.setTimeout(() => toast.classList.remove("show"), 900);
}

function showNetError(message: string): void {
  netError.textContent = message;
  netError.classList.toggle("hidden", !message);
}

function handleEvents(events: GameState["events"]): void {
  for (const ev of events) {
    if (ev.type === "collect") {
      const c = cellCenter(ev.x, ev.y);
      burst(particles, c.x, c.y, ev.player === 0 ? "#7ad7ff" : "#ff7aa8", 14);
      sfxCollect();
    }
    if (ev.type === "hit") {
      const c = cellCenter(ev.x, ev.y);
      burst(particles, c.x, c.y, "#e2b63a", 16);
      shake = 8;
      sfxHit();
    }
    if (ev.type === "die") {
      shake = 12;
      sfxHit();
    }
    if (ev.type === "power") {
      const c = cellCenter(ev.x, ev.y);
      burst(particles, c.x, c.y, "#ffd36a", 18);
      sfxPower();
      const labels = { shield: "Kalkan!", star: "+25 yıldız", slow: "Yavaşlatma" };
      flash(labels[ev.kind]);
    }
    if (ev.type === "combo") flash(`${ev.combo}x combo`);
  }
}

function paintScores(): void {
  const box = document.querySelector("#scores")!;
  const rows = topScores();
  if (!rows.length) {
    box.innerHTML = "<li class='empty'>Henüz rekor yok</li>";
    return;
  }
  box.innerHTML = rows
    .map(
      (s, i) =>
        `<li><b>${i + 1}.</b> ${s.name} <span>${s.score}</span></li>`,
    )
    .join("");
}

function showEnd(): void {
  if (!state?.over || ended) return;
  ended = true;
  window.clearInterval(timer);
  document.querySelector("#end-title")!.textContent = state.over.title;
  const p = [...state.players].sort((a, b) => b.score - a.score)[0];
  const record = addScore({
    name: p.name,
    target: p.target.join(""),
    score: p.score,
    difficulty: state.settings.difficulty,
    at: Date.now(),
  });
  document.querySelector("#end-text")!.innerHTML =
    `${state.over.text}` +
    (record ? `<br><strong class="record">Yeni rekor!</strong>` : "") +
    `<br><span class="meta">combo ${p.maxCombo}x · ${DIFFICULTY[state.settings.difficulty].label}</span>`;
  end.classList.add("show");
  pauseMenu.classList.remove("show");
  lobby.classList.remove("show");
  if (state.over.win) sfxWin();
  else sfxLose();
}

function applyRemote(game: GameState): void {
  state = game;
  paintHud();
  if (game.over) showEnd();
}

function drawFrame(): void {
  requestAnimationFrame(drawFrame);
  particles = stepParticles(particles);
  if (shake > 0) shake *= 0.84;
  if (state) render(ctx, state, particles, shake);
}

function loop(): void {
  if (online || !state?.running) {
    showEnd();
    return;
  }
  handleEvents(tick(state));
  paintHud();
  if (!state.running) showEnd();
}

function stopTimer(): void {
  window.clearInterval(timer);
}

function startLoop(): void {
  if (!state || online) return;
  stopTimer();
  timer = window.setInterval(loop, DIFFICULTY[state.settings.difficulty].tick);
}

function persistForm(): void {
  const settings = readSettings();
  const wrap = document.querySelector<HTMLInputElement>('input[name="wrap"]:checked')?.value ?? "no";
  saveSession({
    name1: settings.name1,
    name2: settings.name2,
    mode: settings.mode,
    wrap,
    difficulty: settings.difficulty,
  });
  savePrefs({ name1: settings.name1, name2: settings.name2 });
}

function applySession(): void {
  const session = loadSession();
  const prefs = loadPrefs();
  const name1 = session?.name1 || prefs.name1;
  const name2 = session?.name2 || prefs.name2;
  document.querySelector<HTMLInputElement>("#name1")!.value = name1;
  document.querySelector<HTMLInputElement>("#name2")!.value = name2;
  const pick = (name: string, value: string) => {
    const el = document.querySelector<HTMLInputElement>(`input[name="${name}"][value="${value}"]`);
    if (el) el.checked = true;
  };
  if (session) {
    pick("mode", session.mode);
    pick("wrap", session.wrap);
    pick("diff", session.difficulty);
  }
}

function bindModeLabels(): void {
  const duo = document.querySelector<HTMLInputElement>('input[name="mode"][value="duo"]')?.checked;
  document.querySelector("#name1-caption")!.textContent = duo ? "Senin adın" : "Oyuncu 1";
  document.querySelector("#name2-caption")!.textContent = duo ? "Oyuncu 2" : "Toplanacak isim";
  document.querySelector("#name2-wrap")?.classList.toggle("hidden", Boolean(duo));
  document.querySelector("#start")?.classList.toggle("hidden", Boolean(duo));
  document.querySelector("#duo-panel")?.classList.toggle("hidden", !duo);
  document.querySelector(".scores-wrap")?.classList.toggle("hidden", Boolean(duo));
  document.querySelector("#setup-hint")!.textContent = duo
    ? "İki telefon: biri oda kurar, diğeri kodu yazar. Herkes kendi tahtasında kaydırır."
    : "Tahtada kaydır: sağ / sol / yukarı / aşağı · WASD / ok tuşları · Esc menü";
}

function beginMatch(): void {
  if (online) {
    ended = false;
    end.classList.remove("show");
    pauseMenu.classList.remove("show");
    netReset();
    return;
  }
  persistForm();
  const settings = readSettings();
  state = createGame(settings);
  state.running = false;
  ended = false;
  setup.classList.remove("show");
  end.classList.remove("show");
  pauseMenu.classList.remove("show");
  paintHud();
  particles = [];
  counting = true;
  let n = 3;
  countdownEl.textContent = "3";
  countdownEl.classList.add("show");
  sfxStart();
  const id = window.setInterval(() => {
    n -= 1;
    if (n <= 0) {
      window.clearInterval(id);
      countdownEl.classList.remove("show");
      counting = false;
      if (state) {
        state.running = true;
        startLoop();
      }
      return;
    }
    countdownEl.textContent = String(n);
    sfxStart();
  }, 650);
}

function leaveOnline(): void {
  if (online) netLeave();
  online = false;
  mySlot = 0;
  roomCode = "";
  clearRoomSession();
  paintRoomTag();
}

function backToMenu(): void {
  stopTimer();
  counting = false;
  ended = false;
  countdownEl.classList.remove("show");
  state = null;
  end.classList.remove("show");
  pauseMenu.classList.remove("show");
  lobby.classList.remove("show");
  leaveOnline();
  setup.classList.add("show");
  applySession();
  bindModeLabels();
  paintScores();
}

function showLobby(code: string, waiting: boolean, status?: string): void {
  roomCode = code;
  document.querySelector("#lobby-code")!.textContent = code;
  document.querySelector("#lobby-status")!.textContent =
    status ||
    (waiting
      ? "Arkadaşın bu kodu diğer telefona yazsın."
      : "İkiniz de bağlandınız. Maç başlıyor…");
  lobby.classList.add("show");
  setup.classList.remove("show");
  end.classList.remove("show");
  pauseMenu.classList.remove("show");
  paintRoomTag();
}

function enterPlay(): void {
  setup.classList.remove("show");
  lobby.classList.remove("show");
  fitCanvas();
}

function applyDir(dir: Dir, localSlot = 0): void {
  if (!state?.running || state.paused || counting) return;
  if (online) {
    netInput(dir);
    return;
  }
  setDir(state, localSlot, dir);
}

function syncMute(): void {
  muteBtn.textContent = isMuted() ? "🔇" : "🔊";
}

document.querySelectorAll('input[name="mode"]').forEach((el) => {
  el.addEventListener("change", () => {
    bindModeLabels();
    persistForm();
  });
});
document.querySelectorAll('input[name="wrap"], input[name="diff"]').forEach((el) => {
  el.addEventListener("change", persistForm);
});
document.querySelector("#name1")?.addEventListener("input", persistForm);
document.querySelector("#name2")?.addEventListener("input", persistForm);

function openPauseMenu(): void {
  if (!state || counting || ended || setup.classList.contains("show") || lobby.classList.contains("show")) {
    return;
  }
  if (online) {
    if (!state.paused) netPause(true);
    pauseMenu.classList.add("show");
    return;
  }
  if (!state.paused) togglePause(state);
  pauseMenu.classList.add("show");
}

function resumeGame(): void {
  pauseMenu.classList.remove("show");
  if (online) {
    netPause(false);
    return;
  }
  if (state?.paused) togglePause(state);
}

document.querySelector("#start")?.addEventListener("click", beginMatch);
document.querySelector("#again")?.addEventListener("click", beginMatch);
document.querySelector("#menu")?.addEventListener("click", backToMenu);
document.querySelector("#resume")?.addEventListener("click", resumeGame);
document.querySelector("#reset")?.addEventListener("click", beginMatch);
document.querySelector("#pause-home")?.addEventListener("click", backToMenu);
pauseBtn.addEventListener("click", () => {
  if (pauseMenu.classList.contains("show")) resumeGame();
  else openPauseMenu();
});
muteBtn.addEventListener("click", () => {
  const next = !isMuted();
  setMuted(next);
  savePrefs({ muted: next });
  syncMute();
});

document.querySelector("#create-room")?.addEventListener("click", () => {
  persistForm();
  showNetError("");
  const settings = readSettings();
  if (online) netLeave();
  showLobby("----", true, "Oda kuruluyor…");
  netCreate(settings.name1, settings.wrapWalls, settings.difficulty);
});

document.querySelector("#join-room")?.addEventListener("click", () => {
  persistForm();
  showNetError("");
  const code = joinCodeInput.value.trim();
  if (code.length < 4) {
    showNetError("4 haneli oda kodunu yaz.");
    return;
  }
  const settings = readSettings();
  if (online) netLeave();
  showLobby(code.toUpperCase(), true, "Odaya giriliyor…");
  netJoin(code, settings.name1);
});

joinCodeInput.addEventListener("input", () => {
  joinCodeInput.value = joinCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 4);
});
joinCodeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") document.querySelector<HTMLButtonElement>("#join-room")?.click();
});

document.querySelector("#lobby-copy")?.addEventListener("click", async () => {
  const code = document.querySelector("#lobby-code")?.textContent || "";
  try {
    await navigator.clipboard.writeText(code);
    document.querySelector("#lobby-copy")!.textContent = "Kopyalandı";
    window.setTimeout(() => {
      document.querySelector("#lobby-copy")!.textContent = "Kodu kopyala";
    }, 1200);
  } catch {
    flash(code);
  }
});

document.querySelector("#lobby-cancel")?.addEventListener("click", backToMenu);

const p1Keys: Record<string, Dir> = {
  w: "up",
  W: "up",
  a: "left",
  A: "left",
  s: "down",
  S: "down",
  d: "right",
  D: "right",
};
const p2Keys: Record<string, Dir> = {
  ArrowUp: "up",
  ArrowLeft: "left",
  ArrowDown: "down",
  ArrowRight: "right",
};

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (pauseMenu.classList.contains("show")) resumeGame();
    else openPauseMenu();
    return;
  }
  if (!state?.running || state.paused || counting) return;
  if (p1Keys[e.key]) {
    e.preventDefault();
    applyDir(p1Keys[e.key], 0);
  }
  if (p2Keys[e.key]) {
    e.preventDefault();
    if (online || state.settings.mode === "solo") applyDir(p2Keys[e.key], 0);
    else applyDir(p2Keys[e.key], 1);
  }
});

document.addEventListener("dblclick", (e) => e.preventDefault());

const SWIPE_MIN = 16;
let swipe: { x: number; y: number; player: number; locked: boolean } | null = null;

function swipePlayer(clientX: number): number {
  if (online) return mySlot;
  if (state?.settings.mode !== "duo") return 0;
  const rect = canvas.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * VIEW;
  return x < VIEW / 2 ? 0 : 1;
}

function startSwipe(clientX: number, clientY: number): void {
  if (!state?.running || state.paused || counting) return;
  swipe = { x: clientX, y: clientY, player: swipePlayer(clientX), locked: false };
}

function moveSwipe(clientX: number, clientY: number): void {
  if (!swipe || swipe.locked || !state?.running || state.paused) return;
  const dx = clientX - swipe.x;
  const dy = clientY - swipe.y;
  if (Math.hypot(dx, dy) < SWIPE_MIN) return;
  const dir: Dir = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : dy > 0 ? "down" : "up";
  applyDir(dir, swipe.player);
  swipe.locked = true;
}

function endSwipe(): void {
  swipe = null;
}

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  startSwipe(t.clientX, t.clientY);
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = e.changedTouches[0];
  moveSwipe(t.clientX, t.clientY);
}, { passive: false });

canvas.addEventListener("touchend", endSwipe);
canvas.addEventListener("touchcancel", endSwipe);

canvas.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") return;
  startSwipe(e.clientX, e.clientY);
});
canvas.addEventListener("pointermove", (e) => {
  if (e.pointerType === "touch" || !swipe) return;
  moveSwipe(e.clientX, e.clientY);
});
canvas.addEventListener("pointerup", endSwipe);
canvas.addEventListener("pointerleave", endSwipe);

connectNet({
  onConnect() {
    const saved = loadSession();
    if (saved?.room && saved.token) netReconnect(saved.room, saved.token);
  },
  onJoined(data) {
    online = true;
    mySlot = data.slot;
    roomCode = data.code;
    saveSession({ room: data.code, token: data.token, slot: data.slot, mode: "duo" });
    paintRoomTag();
    showNetError("");
    if (!counting && !state?.running && !ended) {
      showLobby(data.code, data.slot === 0);
    }
  },
  onLobby(data) {
    online = true;
    roomCode = data.code;
    paintRoomTag();
    if (counting || state?.running || ended) return;
    showLobby(data.code, data.waiting);
  },
  onCountdown(n) {
    enterPlay();
    end.classList.remove("show");
    pauseMenu.classList.remove("show");
    ended = false;
    if (n > 0) {
      counting = true;
      countdownEl.textContent = String(n);
      countdownEl.classList.add("show");
      sfxStart();
      return;
    }
    countdownEl.classList.remove("show");
    counting = false;
  },
  onState(game) {
    if (game.running || game.paused || game.over) enterPlay();
    applyRemote(game);
    if (game.paused) pauseMenu.classList.add("show");
    else if (!ended) pauseMenu.classList.remove("show");
  },
  onEvents(events) {
    handleEvents(events);
  },
  onEnded(game) {
    applyRemote(game);
    showEnd();
  },
  onPaused(paused) {
    if (paused) pauseMenu.classList.add("show");
    else pauseMenu.classList.remove("show");
  },
  onError(message) {
    showNetError(message);
    flash(message);
    if (!state) {
      online = false;
      lobby.classList.remove("show");
      setup.classList.add("show");
      clearRoomSession();
      paintRoomTag();
    }
  },
  onPeerLeft(message) {
    flash(message);
    online = false;
    backToMenu();
  },
});

const prefs = loadPrefs();
setMuted(prefs.muted);
applySession();
syncMute();
bindModeLabels();
paintScores();
fitCanvas();
window.addEventListener("resize", fitCanvas);
new ResizeObserver(fitCanvas).observe(stage);
drawFrame();
render(ctx, createGame(readSettings()), [], 0);

const session = loadSession();
if (session?.room && session.token) {
  online = true;
  roomCode = session.room;
  mySlot = session.slot ?? 0;
  paintRoomTag();
  showLobby(session.room, true);
  document.querySelector("#lobby-status")!.textContent = "Yeniden bağlanılıyor…";
}
