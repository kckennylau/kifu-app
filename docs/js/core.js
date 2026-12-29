// Go rules, game tree and SGF. No DOM in here, so it can be tested with Node.
// A node is { parent, children, props, sel }: props holds SGF properties as
// { KEY: [values] }, sel is the index of the child last visited.

const A = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';
export const BLACK = 1, WHITE = 2;

export const toSgf = (p, size) => (p < 0 ? '' : A[p % size] + A[Math.floor(p / size)]);
export function fromSgf(s, size) {
  if (!s || s.length < 2 || (s === 'tt' && size <= 19)) return -1;
  const x = A.indexOf(s[0]), y = A.indexOf(s[1]);
  return x < 0 || y < 0 || x >= size || y >= size ? -1 : y * size + x;
}
export const label = (p, size) =>
  p < 0 ? 'Pass' : LETTERS[p % size] + (size - Math.floor(p / size));

export function makeNode(parent, props = {}) {
  const n = { parent, children: [], props, sel: 0 };
  if (parent) parent.children.push(n);
  return n;
}

export const sizeOf = (root) => {
  const n = parseInt(root.props.SZ?.[0], 10);
  return n >= 2 && n <= 25 ? n : 19;
};
export const rootOf = (n) => { while (n.parent) n = n.parent; return n; };
export const pathTo = (n) => { const r = []; for (; n; n = n.parent) r.push(n); return r.reverse(); };
// Root -> node -> onwards through the most recently visited children.
export function lineThrough(node) {
  const line = pathTo(node);
  let n = node;
  while (n.children.length) line.push((n = n.children[n.sel] || n.children[0]));
  return line;
}
export function moveOf(node, size) {
  if (node.props.B) return { color: BLACK, p: fromSgf(node.props.B[0], size) };
  if (node.props.W) return { color: WHITE, p: fromSgf(node.props.W[0], size) };
  return null;
}

function neighbours(p, size) {
  const r = [], x = p % size;
  if (x > 0) r.push(p - 1);
  if (x < size - 1) r.push(p + 1);
  if (p >= size) r.push(p - size);
  if (p < size * (size - 1)) r.push(p + size);
  return r;
}
function group(board, start, size) {
  const color = board[start], seen = new Set([start]), stones = [start], libs = new Set();
  for (let i = 0; i < stones.length; i++)
    for (const q of neighbours(stones[i], size)) {
      if (!board[q]) libs.add(q);
      else if (board[q] === color && !seen.has(q)) { seen.add(q); stones.push(q); }
    }
  return { stones, libs };
}

export const emptyPosition = (size) => ({
  size, board: new Uint8Array(size * size), toPlay: BLACK, ko: -1,
  captures: [0, 0, 0], moveNumber: 0, last: null, error: null,
});

// Returns a new position. `error` is set if the move breaks the rules; the move
// is still applied, so that a flawed record can be shown and repaired.
export function play(pos, color, p) {
  const { size } = pos, board = pos.board.slice(), captures = pos.captures.slice();
  const opp = 3 - color;
  const next = {
    size, board, captures, toPlay: opp, ko: -1,
    moveNumber: pos.moveNumber + 1, last: { color, p }, error: null,
  };
  if (p < 0) return next;
  if (board[p]) next.error = 'occupied';
  else if (p === pos.ko && color === pos.toPlay) next.error = 'ko';
  board[p] = color;
  let taken = [];
  for (const q of neighbours(p, size))
    if (board[q] === opp) {
      const g = group(board, q, size);
      if (!g.libs.size) { for (const s of g.stones) board[s] = 0; taken = taken.concat(g.stones); }
    }
  captures[color] += taken.length;
  const own = group(board, p, size);
  if (!own.libs.size) {
    next.error ||= 'suicide';
    for (const s of own.stones) board[s] = 0;
    captures[opp] += own.stones.length;
  } else if (taken.length === 1 && own.stones.length === 1 && own.libs.size === 1) next.ko = taken[0];
  return next;
}

export function expandPoints(values, size) {
  const out = [];
  for (const v of values || []) {
    const [a, b] = v.split(':').map((s) => fromSgf(s, size));
    if (a < 0) continue;
    if (b === undefined || b < 0) { out.push(a); continue; }
    for (let y = Math.floor(a / size); y <= Math.floor(b / size); y++)
      for (let x = a % size; x <= b % size; x++) out.push(y * size + x);
  }
  return out;
}

export function step(pos, node) {
  const { size } = pos, pr = node.props;
  if (pr.AB || pr.AW || pr.AE) {
    pos = { ...pos, board: pos.board.slice(), ko: -1, last: null, error: null };
    for (const [k, c] of [['AB', BLACK], ['AW', WHITE], ['AE', 0]])
      for (const p of expandPoints(pr[k], size)) pos.board[p] = c;
    if (!node.parent && pr.AB && !pr.AW) pos.toPlay = WHITE;
  }
  const m = moveOf(node, size);
  if (m) pos = play(pos, m.color, m.p);
  if (pr.PL) pos = { ...pos, toPlay: /^[wW2]/.test(pr.PL[0]) ? WHITE : BLACK };
  return pos;
}
export function positionAt(node) {
  const path = pathTo(node);
  return path.reduce(step, emptyPosition(sizeOf(path[0])));
}

// Adds a move after `node`, or returns the existing child with that move.
export function addMove(node, color, p) {
  const size = sizeOf(rootOf(node)), key = color === BLACK ? 'B' : 'W';
  let i = node.children.findIndex((c) => {
    const m = moveOf(c, size);
    return m && m.color === color && m.p === p;
  });
  if (i < 0) { makeNode(node, { [key]: [toSgf(p, size)] }); i = node.children.length - 1; }
  node.sel = i;
  return node.children[i];
}
export function removeNode(node) {
  const par = node.parent;
  par.children.splice(par.children.indexOf(node), 1);
  par.sel = 0;
  return par;
}
// The first node of the innermost branch holding `node`, or null on the main line.
export function branchStart(node) {
  for (let n = node; n.parent; n = n.parent) if (n.parent.children[0] !== n) return n;
  return null;
}
// Reorders children so that `node` lies on the main line.
export function makeMain(node) {
  for (let n = node; n.parent; n = n.parent) {
    const kids = n.parent.children;
    kids.unshift(...kids.splice(kids.indexOf(n), 1));
    n.parent.sel = 0;
  }
}
export function countMoves(node) {
  let count = 0;
  for (const stack = [node]; stack.length; count++) stack.push(...stack.pop().children);
  return count;
}
export function relocate(node, p) {
  const key = node.props.B ? 'B' : 'W';
  node.props[key] = [toSgf(p, sizeOf(rootOf(node)))];
}
// First rule violation at or below `node`, or null.
export function findConflict(node) {
  const stack = [[node, node.parent ? positionAt(node.parent) : emptyPosition(sizeOf(node))]];
  while (stack.length) {
    const [n, before] = stack.pop(), pos = step(before, n);
    if (pos.error) return { node: n, error: pos.error, moveNumber: pos.moveNumber };
    for (let i = n.children.length - 1; i >= 0; i--) stack.push([n.children[i], pos]);
  }
  return null;
}

export function starPoints(size) {
  if (size < 7) return [];
  const e = size < 13 ? 2 : 3, f = size - 1 - e, m = (size - 1) / 2;
  const pts = [[f, e], [e, f], [f, f], [e, e]];
  if (size % 2) { pts.push([m, m]); if (size > 13) pts.push([e, m], [f, m], [m, e], [m, f]); }
  return pts.map(([x, y]) => y * size + x);
}
export function handicapPoints(size, n) {
  const e = size < 13 ? 2 : 3, f = size - 1 - e, m = (size - 1) / 2;
  const corners = [[f, e], [e, f], [f, f], [e, e]], sides = [[e, m], [f, m], [m, e], [m, f]];
  let pts;
  if (n <= 4) pts = corners.slice(0, n);
  else {
    pts = corners.concat(sides.slice(0, (n - 4) & ~1));
    if (n % 2) pts.push([m, m]);
  }
  return pts.map(([x, y]) => y * size + x);
}

// ---------- scoring ----------
// Points reachable from `start` through its own colour and empty points: the
// stones that live or die together in a finished position.
export function regionStones(board, start, size) {
  const color = board[start], seen = new Set([start]), todo = [start], stones = [];
  while (todo.length) {
    const p = todo.pop();
    if (board[p]) stones.push(p);
    for (const q of neighbours(p, size))
      if (!seen.has(q) && (!board[q] || board[q] === color)) { seen.add(q); todo.push(q); }
  }
  return stones;
}
export const usesArea = (rules) => /chin|aga|nz|zealand|ing\b|area|tromp/i.test(rules);
// Extra points White gets for handicap stones under area scoring.
export const handicapBonus = (rules, ha) =>
  ha < 2 ? 0 : /aga/i.test(rules) ? ha - 1 : /chin/i.test(rules) ? ha : 0;

// dead: Set of points. Returns owner of each point and both totals.
export function score(pos, dead, { area, komi = 0, bonus = 0 }) {
  const { size } = pos, board = pos.board.slice(), owner = new Uint8Array(size * size);
  const stones = [0, 0, 0], territory = [0, 0, 0], prisoners = pos.captures.slice();
  for (const p of dead) { prisoners[3 - board[p]]++; board[p] = 0; }
  const seen = new Set();
  for (let p = 0; p < board.length; p++) {
    if (board[p]) { stones[board[p]]++; continue; }
    if (seen.has(p)) continue;
    const region = [p];
    let borders = 0;
    seen.add(p);
    for (let i = 0; i < region.length; i++)
      for (const q of neighbours(region[i], size)) {
        if (board[q]) borders |= board[q];
        else if (!seen.has(q)) { seen.add(q); region.push(q); }
      }
    if (borders === BLACK || borders === WHITE) {
      territory[borders] += region.length;
      for (const q of region) owner[q] = borders;
    }
  }
  const second = area ? stones : prisoners;
  const black = territory[BLACK] + second[BLACK];
  const white = territory[WHITE] + second[WHITE] + komi + (area ? bonus : 0);
  return { owner, territory, second, black, white, result: resultText(black - white) };
}
export const resultText = (margin) =>
  margin === 0 ? '0' : `${margin > 0 ? 'B' : 'W'}+${Math.round(Math.abs(margin) * 100) / 100}`;

// ---------- names ----------
export const playersOf = (props) =>
  props.PB?.[0] || props.PW?.[0] ? `${props.PB?.[0] || 'Black'} – ${props.PW?.[0] || 'White'}` : '';
export const titleOf = (props) => props.GN?.[0]?.trim() || playersOf(props) || 'Untitled game';
// What the game list needs to know, kept beside the SGF so it need not be parsed.
export function summaryOf({ props }) {
  const gameName = props.GN?.[0]?.trim() || '';
  return {
    name: titleOf(props), gameName, players: gameName ? playersOf(props) : '',
    event: props.EV?.[0] || '', date: props.DT?.[0] || '', result: props.RE?.[0] || '',
  };
}

// ---------- SGF ----------
const esc = (v) => String(v).replace(/[\\\]]/g, '\\$&');
export function writeSgf(root) {
  let out = '';
  const stack = [root];
  while (stack.length) {
    const n = stack.pop();
    if (typeof n === 'string') { out += n; continue; }
    const branch = !n.parent || n.parent.children.length > 1;
    out += (branch ? '\n(' : '') + ';';
    for (const [k, vals] of Object.entries(n.props))
      out += k + vals.map((v) => `[${esc(v)}]`).join('');
    if (branch) stack.push(')');
    for (let i = n.children.length - 1; i >= 0; i--) stack.push(n.children[i]);
  }
  return out.trim() + '\n';
}

export function parseSgf(text) {
  const roots = [], stack = [];
  let cur = null, i = text.search(/\(\s*;/);
  if (i < 0) throw new Error('This is not an SGF file');
  while (i < text.length) {
    const c = text[i];
    if (c === '(') { stack.push(cur); i++; }
    else if (c === ')') { if (!stack.length) break; cur = stack.pop(); i++; }
    else if (c === ';') {
      if (!stack.length) { i++; continue; }
      cur = makeNode(cur);
      if (!cur.parent) roots.push(cur);
      i++;
    } else if (/[A-Za-z]/.test(c)) {
      let key = '';
      while (i < text.length && /[A-Za-z]/.test(text[i])) key += text[i++];
      key = key.replace(/[a-z]/g, ''); // old files write "Black" for "B"
      const vals = [];
      for (;;) {
        while (i < text.length && /\s/.test(text[i])) i++;
        if (text[i] !== '[') break;
        let v = '';
        for (i++; i < text.length && text[i] !== ']'; i++) {
          if (text[i] !== '\\') { v += text[i]; continue; }
          i++;
          if (text[i] === '\r' && text[i + 1] === '\n') i++;
          else if (text[i] !== '\n' && text[i] !== '\r') v += text[i] ?? '';
        }
        i++;
        vals.push(v);
      }
      if (cur && key && vals.length) cur.props[key] = (cur.props[key] || []).concat(vals);
    } else i++;
  }
  const go = roots.filter((r) => !r.props.GM || r.props.GM[0].trim() === '1');
  if (!go.length) throw new Error('No Go game found in this file');
  for (const r of go) {
    const sz = r.props.SZ?.[0];
    if (sz && !(Number(sz) >= 2 && Number(sz) <= 25)) throw new Error(`Board size ${sz} is not supported`);
  }
  return go;
}

// Older Asian SGF files are often not UTF-8, so honour CA[] and then guess.
export function decodeSgf(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { /* not UTF-8 */ }
  const ca = /CA\s*\[([^\]]+)\]/.exec(new TextDecoder('latin1').decode(bytes))?.[1].trim();
  if (ca && !/^utf-?8$/i.test(ca)) try { return new TextDecoder(ca).decode(bytes); } catch { /* unknown */ }
  return new TextDecoder('gb18030').decode(bytes);
}
