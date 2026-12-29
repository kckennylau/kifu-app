// The branch tree: moves run downwards, each branch gets its own column.
import { moveOf, sizeOf, rootOf, BLACK } from './core.js';

const chain = (n) => { const r = [n]; while (n.children.length) r.push((n = n.children[0])); return r; };

// Returns [{ node, row, col, number }] with the main line in column 0.
export function layoutTree(root) {
  const out = [], used = [], size = sizeOf(root); // used[row] = rightmost column taken
  function place(start, row, col, number) {
    const line = chain(start), numbers = [];
    line.forEach((node, i) => {
      if (moveOf(node, size)) number++;
      numbers.push(number);
      out.push({ node, row: row + i, col, number });
      used[row + i] = Math.max(used[row + i] ?? 0, col);
    });
    // Deepest fork first, so that lines to outer branches never cross inner ones.
    for (let i = line.length - 1; i >= 0; i--)
      for (const child of line[i].children.slice(1)) {
        const top = row + i, end = top + chain(child).length;
        let c = col;
        for (let r = top; r <= end; r++) c = Math.max(c, used[r] ?? 0);
        used[top] = c + 1; // the connecting line takes space in this row too
        place(child, top + 1, c + 1, numbers[i]);
      }
  }
  place(root, 0, 0, 0);
  return out;
}

const NS = 'http://www.w3.org/2000/svg', ROW = 38, COL = 44, PAD = 26, R = 15;
const el = (tag, attrs, text) => {
  const e = document.createElementNS(NS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  if (text !== undefined) e.textContent = text;
  return e;
};

export function drawTree(box, current, onPick) {
  const root = rootOf(current), size = sizeOf(root), items = layoutTree(root);
  const at = new Map(items.map((i) => [i.node, i]));
  const X = (i) => PAD + i.col * COL, Y = (i) => PAD + i.row * ROW;
  const w = 2 * PAD + COL * items.reduce((m, i) => Math.max(m, i.col), 0);
  const h = 2 * PAD + ROW * items.reduce((m, i) => Math.max(m, i.row), 0);
  const svg = el('svg', { width: w, height: h, viewBox: `0 0 ${w} ${h}` });
  let d = '';
  for (const i of items) {
    const p = at.get(i.node.parent);
    if (p) d += `M${X(p)} ${Y(p)}H${X(i)}V${Y(i)}`;
  }
  svg.append(el('path', { d, class: 'links' }));
  for (const i of items) {
    const m = moveOf(i.node, size), x = X(i), y = Y(i);
    const g = el('g', { class: 'node ' + (!m ? 'start' : m.color === BLACK ? 'b' : 'w') + (i.node === current ? ' current' : '') });
    // The invisible square makes the whole cell tappable.
    g.append(el('rect', { x: x - COL / 2, y: y - ROW / 2, width: COL, height: ROW, class: 'hit' }),
      el('circle', { cx: x, cy: y, r: m ? R : 6 }));
    if (m) g.append(el('text', { x, y: y + 4.5 }, m.p < 0 ? 'P' : i.number));
    g.onclick = () => onPick(i.node);
    svg.append(g);
  }
  box.replaceChildren(svg);
  const c = at.get(current);
  box.scrollTo(X(c) - box.clientWidth / 2, Y(c) - box.clientHeight / 2);
}
