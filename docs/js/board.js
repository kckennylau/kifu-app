import { BLACK, starPoints } from './core.js';

export const branchLetter = (i) => String.fromCharCode(65 + (i % 26));

export function layout(canvas, cssSize, n) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.height = Math.round(cssSize * dpr);
  canvas.style.width = canvas.style.height = cssSize + 'px';
  const cell = cssSize / (n + 0.1);
  return { cssSize, dpr, n, cell, m: cell * 0.55 };
}

// view: { board, last, target, targetColor, branches, moving }
export function draw(canvas, L, view) {
  const g = canvas.getContext('2d'), { cell, m, n } = L;
  const xy = (p) => [m + (p % n) * cell, m + Math.floor(p / n) * cell];
  const disc = (p, r) => { const [x, y] = xy(p); g.beginPath(); g.arc(x, y, r, 0, 7); };
  g.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
  g.fillStyle = '#e2b867';
  g.fillRect(0, 0, L.cssSize, L.cssSize);
  g.strokeStyle = '#5a4320';
  g.lineWidth = 0.75;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = m + i * cell, end = m + (n - 1) * cell;
    g.moveTo(m, a); g.lineTo(end, a); g.moveTo(a, m); g.lineTo(a, end);
  }
  g.stroke();
  g.fillStyle = '#4a3618';
  for (const p of starPoints(n)) { disc(p, Math.max(1.8, cell * 0.1)); g.fill(); }

  const stone = (p, c) => {
    disc(p, cell * 0.475);
    g.fillStyle = c === BLACK ? '#1b1b1b' : '#fdfcf8'; g.fill();
    g.strokeStyle = c === BLACK ? '#000' : '#55504a'; g.lineWidth = 0.8; g.stroke();
  };
  view.board.forEach((c, p) => {
    if (!c) return;
    g.globalAlpha = view.dead?.has(p) ? 0.4 : 1;
    stone(p, c);
    g.globalAlpha = 1;
  });
  (view.owner || []).forEach((c, p) => {
    if (!c) return;
    const [x, y] = xy(p), r = cell * 0.17;
    g.fillStyle = c === BLACK ? '#1b1b1b' : '#fff'; g.fillRect(x - r, y - r, 2 * r, 2 * r);
    g.strokeStyle = '#55504a'; g.lineWidth = 0.7; g.strokeRect(x - r, y - r, 2 * r, 2 * r);
  });
  if (view.last && view.last.p >= 0 && view.board[view.last.p]) {
    disc(view.last.p, cell * 0.24);
    g.strokeStyle = view.last.color === BLACK ? '#fff' : '#111'; g.lineWidth = 1.7; g.stroke();
  }
  // Where lines split, each recorded continuation gets a letter.
  (view.branches || []).forEach((p, i) => {
    if (p < 0) return;
    const [x, y] = xy(p);
    disc(p, cell * 0.46); g.fillStyle = '#1f5596'; g.fill();
    g.fillStyle = '#fff'; g.font = `bold ${cell * 0.66}px -apple-system, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(branchLetter(i), x, y + cell * 0.04);
  });
  // The stone being corrected keeps a red ring until its new point is confirmed.
  if (view.moving >= 0) {
    g.globalAlpha = 0.45; stone(view.moving, view.targetColor); g.globalAlpha = 1;
    disc(view.moving, cell * 0.475);
    g.strokeStyle = '#a8321f'; g.lineWidth = 2; g.stroke();
  }
  if (view.target >= 0) { g.globalAlpha = 0.55; stone(view.target, view.targetColor); g.globalAlpha = 1; }
}
