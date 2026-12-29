// Printable kifu: one board with numbered stones, game details and notes.
import { BLACK, emptyPosition, expandPoints, label, moveOf, playersOf, starPoints, step } from './core.js';

export const movesIn = (line, size) => line.filter((n) => moveOf(n, size)).length;

// Shows moves from..to of a line as numbered stones. As in a paper kifu, captured
// stones stay on the board, and a move on a taken point becomes a note.
export function diagram(line, size, from, to) {
  const stones = new Map(), notes = [];
  let pos = emptyPosition(size), number = 0, started = false;
  const start = () => {
    started = true;
    pos.board.forEach((color, p) => color && stones.set(p, { color }));
  };
  for (const node of line) {
    const m = moveOf(node, size);
    if (m && number + 1 > to) break;
    if (m && !started && number + 1 >= from) start();
    if (started) {
      for (const [k, color] of [['AB', 1], ['AW', 2]])
        for (const p of expandPoints(node.props[k], size)) stones.set(p, { color });
      for (const p of expandPoints(node.props.AE, size)) stones.delete(p);
    }
    pos = step(pos, node);
    if (!m) continue;
    number++;
    if (!started) continue;
    if (m.p < 0) notes.push(`${number} pass`);
    else if (stones.has(m.p)) notes.push(`${number} at ${stones.get(m.p).number ?? label(m.p, size)}`);
    else stones.set(m.p, { color: m.color, number });
  }
  if (!started) start();
  return { stones, notes };
}

const FONT = '-apple-system, "Helvetica Neue", "Segoe UI", sans-serif';
function wrap(g, text, width) {
  const lines = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const next = cur ? `${cur} ${word}` : word;
    if (cur && g.measureText(next).width > width) { lines.push(cur); cur = word; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function drawImage(root, line, size, from, to) {
  const { stones, notes } = diagram(line, size, from, to), W = 1600, M = 60;
  const one = (k) => root.props[k]?.[0]?.trim() || '';
  const player = (n, r, side) => `${side}: ${[one(n) || '–', one(r)].filter(Boolean).join(' ')}`;
  const text = []; // [string, font size, bold]
  const title = one('GN') || one('EV') || playersOf(root.props);
  if (title) text.push([title, 52, true]);
  text.push([`${player('PB', 'BR', 'Black')}     ${player('PW', 'WR', 'White')}`, 38]);
  const facts = [one('GN') && one('EV'), one('RO') && `Round ${one('RO')}`, one('PC'), one('DT')].filter(Boolean).join(' · ');
  if (facts) text.push([facts, 34]);
  const terms = [one('HA') && `Handicap ${one('HA')}`, one('KM') && `Komi ${one('KM')}`, one('RU'),
    one('RE') && `Result ${one('RE') === '0' ? 'Draw' : one('RE')}`, `Moves ${from}–${to}`].filter(Boolean).join(' · ');
  text.push([terms, 34]);

  const canvas = document.createElement('canvas'), g = canvas.getContext('2d');
  const setFont = (px, bold) => { g.font = `${bold ? 'bold ' : ''}${px}px ${FONT}`; };
  const rows = (list) => list.flatMap(([s, px, bold]) => { setFont(px, bold); return wrap(g, s, W - 2 * M).map((t) => [t, px, bold]); });
  const head = rows(text), foot = rows(notes.length ? [[notes.join(',  '), 34]] : []);
  const height = (list) => list.reduce((h, r) => h + r[1] * 1.4, 0);
  const top = M + height(head) + 24;
  canvas.width = W;
  canvas.height = Math.ceil(top + W + (foot.length ? height(foot) + M : 0));

  g.fillStyle = '#fff'; g.fillRect(0, 0, W, canvas.height);
  const write = (list, y) => {
    g.fillStyle = '#111'; g.textAlign = 'left'; g.textBaseline = 'top';
    for (const [s, px, bold] of list) { setFont(px, bold); g.fillText(s, M, y, W - 2 * M); y += px * 1.4; }
  };
  write(head, M);
  write(foot, top + W);

  const cell = W / (size + 1.6), m = cell * 1.3;
  const X = (p) => m + (p % size) * cell, Y = (p) => top + m + Math.floor(p / size) * cell;
  const end = (size - 1) * cell;
  g.strokeStyle = '#111';
  for (let i = 0; i < size; i++) {
    g.lineWidth = i === 0 || i === size - 1 ? 4 : 2;
    g.beginPath();
    g.moveTo(m, top + m + i * cell); g.lineTo(m + end, top + m + i * cell);
    g.moveTo(m + i * cell, top + m); g.lineTo(m + i * cell, top + m + end);
    g.stroke();
  }
  const disc = (p, r) => { g.beginPath(); g.arc(X(p), Y(p), r, 0, 7); };
  g.fillStyle = '#111';
  for (const p of starPoints(size)) { disc(p, cell * 0.09); g.fill(); }
  g.textAlign = 'center'; g.textBaseline = 'middle';
  setFont(cell * 0.36);
  for (let i = 0; i < size; i++) {
    const col = label(i, size)[0], row = String(size - i), at = m + i * cell, off = cell * 0.88;
    g.fillText(col, at, top + m - off); g.fillText(col, at, top + m + end + off);
    g.fillText(row, m - off, top + at); g.fillText(row, m + end + off, top + at);
  }
  for (const [p, { color, number }] of stones) {
    disc(p, cell * 0.47);
    g.fillStyle = color === BLACK ? '#111' : '#fff'; g.fill();
    g.strokeStyle = '#111'; g.lineWidth = 2.5; g.stroke();
    if (!number) continue;
    g.fillStyle = color === BLACK ? '#fff' : '#111';
    setFont(cell * (number > 99 ? 0.44 : 0.54), true);
    g.fillText(number, X(p), Y(p) + cell * 0.03);
  }
  return new Promise((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Could not make the image'))), 'image/png'));
}
