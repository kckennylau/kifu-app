import { BLACK, starPoints } from './core.js';

export function layout(canvas, cssSize, n) {
  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvas.height = Math.round(cssSize * dpr);
  canvas.style.width = canvas.style.height = cssSize + 'px';
  const cell = cssSize / (n + 0.1);
  return { cssSize, dpr, n, cell, m: cell * 0.55 };
}

// view: { board, last, target, targetColor, legal, branches, moving }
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
  view.board.forEach((c, p) => c && stone(p, c));
  if (view.last && view.last.p >= 0 && view.board[view.last.p]) {
    disc(view.last.p, cell * 0.24);
    g.strokeStyle = view.last.color === BLACK ? '#fff' : '#111'; g.lineWidth = 1.7; g.stroke();
  }
  // Other continuations already recorded from here.
  for (const p of view.branches || []) {
    if (p < 0) continue;
    disc(p, cell * 0.2); g.fillStyle = 'rgba(30,80,150,.75)'; g.fill();
  }
  if (view.moving >= 0) {
    g.globalAlpha = 0.45; stone(view.moving, view.targetColor); g.globalAlpha = 1;
  }
  if (view.target >= 0) {
    const [x, y] = xy(view.target);
    g.strokeStyle = view.legal ? '#a8321f' : '#77706a';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, y); g.lineTo(L.cssSize, y); g.moveTo(x, 0); g.lineTo(x, L.cssSize); g.stroke();
    if (view.legal) { stone(view.target, view.targetColor); disc(view.target, cell * 0.475); g.strokeStyle = '#a8321f'; g.lineWidth = 2; g.stroke(); }
  }
}
