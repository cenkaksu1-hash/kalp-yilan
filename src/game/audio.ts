let ctx: AudioContext | null = null;
let muted = false;

function audio(): AudioContext | null {
  if (muted) return null;
  const AC = window.AudioContext || (window as typeof window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function setMuted(value: boolean): void {
  muted = value;
}

export function isMuted(): boolean {
  return muted;
}

function beep(freq: number, dur: number, type: OscillatorType, gain = 0.05): void {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const g = ac.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  g.gain.value = gain;
  g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + dur);
  osc.connect(g).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + dur);
}

export function sfxCollect(): void {
  beep(660, 0.08, "triangle", 0.04);
  beep(990, 0.12, "sine", 0.03);
}

export function sfxHit(): void {
  beep(140, 0.18, "sawtooth", 0.06);
}

export function sfxWin(): void {
  beep(523, 0.12, "triangle");
  setTimeout(() => beep(659, 0.12, "triangle"), 90);
  setTimeout(() => beep(784, 0.22, "triangle"), 180);
}

export function sfxLose(): void {
  beep(220, 0.2, "square", 0.04);
  setTimeout(() => beep(160, 0.28, "sawtooth", 0.05), 120);
}

export function sfxPower(): void {
  beep(880, 0.1, "sine", 0.04);
  beep(1320, 0.14, "triangle", 0.03);
}

export function sfxStart(): void {
  beep(440, 0.08, "sine", 0.03);
}
