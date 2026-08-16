const KEY = "kalp-yilan-v1";

export type SavedScore = {
  name: string;
  target: string;
  score: number;
  difficulty: string;
  at: number;
};

type Save = {
  name1: string;
  name2: string;
  muted: boolean;
  scores: SavedScore[];
};

const empty: Save = {
  name1: "Cenk",
  name2: "Zerda",
  muted: false,
  scores: [],
};

function read(): Save {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...empty };
    return { ...empty, ...JSON.parse(raw) as Save };
  } catch {
    return { ...empty };
  }
}

function write(save: Save): void {
  localStorage.setItem(KEY, JSON.stringify(save));
}

export function loadPrefs(): Save {
  return read();
}

export function savePrefs(part: Partial<Save>): void {
  write({ ...read(), ...part });
}

export function addScore(entry: SavedScore): boolean {
  const save = read();
  const best = save.scores[0]?.score ?? 0;
  save.scores = [...save.scores, entry]
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
  write(save);
  return entry.score > best;
}

export function topScores(): SavedScore[] {
  return read().scores;
}

const SESSION_KEY = "kalp-yilan-session";

export type SessionSettings = {
  name1: string;
  name2: string;
  mode: string;
  wrap: string;
  difficulty: string;
  room?: string;
  token?: string;
  slot?: number;
};

export function loadSession(): SessionSettings | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as SessionSettings) : null;
  } catch {
    return null;
  }
}

export function saveSession(part: Partial<SessionSettings>): void {
  const cur = loadSession() || {
    name1: "Cenk",
    name2: "Zerda",
    mode: "solo",
    wrap: "no",
    difficulty: "normal",
  };
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...cur, ...part }));
}

export function clearRoomSession(): void {
  const cur = loadSession();
  if (!cur) return;
  const next = { ...cur };
  delete next.room;
  delete next.token;
  delete next.slot;
  sessionStorage.setItem(SESSION_KEY, JSON.stringify(next));
}
