import { COLS } from "./engine";
import type { Dir, GameState, PowerKind } from "./types";

export const VIEW = 560;

export type Particle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  color: string;
  size: number;
};

export function burst(list: Particle[], x: number, y: number, color: string, n = 12): void {
  for (let i = 0; i < n; i++) {
    const a = (Math.PI * 2 * i) / n + Math.random();
    const sp = 1.2 + Math.random() * 2.4;
    list.push({
      x,
      y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: 1,
      max: 1,
      color,
      size: 2 + Math.random() * 3,
    });
  }
}

function drawHeart(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(size / 16, size / 16);
  ctx.shadowColor = color;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(0, 5);
  ctx.bezierCurveTo(-9, -2, -8, -10, 0, -7);
  ctx.bezierCurveTo(8, -10, 9, -2, 0, 5);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function powerColor(kind: PowerKind): string {
  if (kind === "shield") return "#7ad7ff";
  if (kind === "star") return "#ffd36a";
  return "#c4b5fd";
}

function powerGlyph(kind: PowerKind): string {
  if (kind === "shield") return "🛡";
  if (kind === "star") return "★";
  return "⏱";
}

function eyeOffset(dir: Dir): { x: number; y: number } {
  if (dir === "up") return { x: 0, y: -3 };
  if (dir === "down") return { x: 0, y: 3 };
  if (dir === "left") return { x: -3, y: 0 };
  return { x: 3, y: 0 };
}

export function render(
  ctx: CanvasRenderingContext2D,
  state: GameState,
  particles: Particle[],
  shake = 0,
): void {
  const cell = VIEW / COLS;
  const t = performance.now() / 1000;
  ctx.save();
  if (shake > 0) {
    ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
  }

  ctx.fillStyle = "#23151d";
  ctx.fillRect(0, 0, VIEW, VIEW);

  ctx.strokeStyle = "rgba(255,255,255,0.11)";
  ctx.lineWidth = 1;
  for (let i = 1; i < COLS; i++) {
    ctx.beginPath();
    ctx.moveTo(i * cell, 0);
    ctx.lineTo(i * cell, VIEW);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i * cell);
    ctx.lineTo(VIEW, i * cell);
    ctx.stroke();
  }

  for (const o of state.obstacles) {
    const x = o.x * cell;
    const y = o.y * cell;
    ctx.fillStyle = "#3d2a34";
    ctx.beginPath();
    ctx.roundRect(x + 3, y + 3, cell - 6, cell - 6, 6);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(x + 6, y + 6, cell - 18, 4);
  }

  for (const h of state.hearts) {
    const pulse = 1 + Math.sin(t * 5 + h.x) * 0.08;
    const color = h.forPlayer === 0 ? "#7ad7ff" : "#ff7aa8";
    const cx = h.x * cell + cell / 2;
    const cy = h.y * cell + cell / 2 + 1;
    drawHeart(ctx, cx, cy, cell * 1.12 * pulse, color);
    ctx.fillStyle = "#1a0c12";
    ctx.font = `800 ${Math.floor(cell * 0.62)}px Outfit, system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(h.letter, cx, cy - 1);
  }

  for (const u of state.powerUps) {
    const cx = u.x * cell + cell / 2;
    const cy = u.y * cell + cell / 2 + Math.sin(t * 4) * 2;
    ctx.fillStyle = powerColor(u.kind);
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.42, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#1a0c12";
    ctx.font = `${Math.floor(cell * 0.52)}px system-ui`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(powerGlyph(u.kind), cx, cy + 1);
  }

  for (const e of state.enemies) {
    const cx = e.x * cell + cell / 2;
    const cy = e.y * cell + cell / 2 + Math.sin(t * 6 + e.x) * 1.5;
    ctx.shadowColor = "#c9a227";
    ctx.shadowBlur = 10;
    ctx.fillStyle = "#e2b63a";
    ctx.beginPath();
    ctx.roundRect(cx - cell * 0.34, cy - cell * 0.34, cell * 0.68, cell * 0.68, 8);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = "#2a1a08";
    ctx.beginPath();
    ctx.arc(cx - 5, cy - 3, 2.6, 0, Math.PI * 2);
    ctx.arc(cx + 5, cy - 3, 2.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#2a1a08";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy + 6);
    ctx.quadraticCurveTo(cx, cy + 11, cx + 6, cy + 6);
    ctx.stroke();
  }

  for (const p of state.players) {
    if (p.invuln > 0 && Math.floor(t * 12) % 2 === 0) continue;
    p.body.forEach((part, i) => {
      const pad = i === 0 ? 2 : 4;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = i === 0 ? 14 : 0;
      ctx.fillStyle = i === 0 ? p.head : p.color;
      ctx.globalAlpha = i === 0 ? 1 : 0.92;
      ctx.beginPath();
      ctx.roundRect(
        part.x * cell + pad,
        part.y * cell + pad,
        cell - pad * 2,
        cell - pad * 2,
        7,
      );
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.shadowBlur = 0;
      if (i === 0) {
        const look = eyeOffset(p.dir);
        ctx.fillStyle = "#102018";
        ctx.beginPath();
        ctx.arc(part.x * cell + cell / 2 - 4 + look.x, part.y * cell + cell / 2 - 2 + look.y, 2.1, 0, Math.PI * 2);
        ctx.arc(part.x * cell + cell / 2 + 4 + look.x, part.y * cell + cell / 2 - 2 + look.y, 2.1, 0, Math.PI * 2);
        ctx.fill();
        if (p.shield) {
          ctx.strokeStyle = "rgba(122,215,255,0.85)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(part.x * cell + cell / 2, part.y * cell + cell / 2, cell * 0.46, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    });
  }

  for (const pt of particles) {
    ctx.globalAlpha = Math.max(0, pt.life);
    ctx.fillStyle = pt.color;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, pt.size * pt.life, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (state.paused) {
    ctx.fillStyle = "rgba(10,6,8,0.45)";
    ctx.fillRect(0, 0, VIEW, VIEW);
  }

  ctx.restore();
}

export function stepParticles(list: Particle[]): Particle[] {
  return list
    .map((p) => ({
      ...p,
      x: p.x + p.vx,
      y: p.y + p.vy,
      vy: p.vy + 0.05,
      life: p.life - 0.03,
    }))
    .filter((p) => p.life > 0);
}

export function cellCenter(x: number, y: number): { x: number; y: number } {
  const cell = VIEW / COLS;
  return { x: x * cell + cell / 2, y: y * cell + cell / 2 };
}
