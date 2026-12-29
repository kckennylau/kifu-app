import * as C from './core.js';
import { layout, draw } from './board.js';
import * as store from './store.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const FIELDS = ['PB', 'BR', 'PW', 'WR', 'KM', 'RU', 'EV', 'RO', 'PC', 'DT'];
const ERR = { occupied: 'There is already a stone there', ko: 'Ko: play elsewhere first', suicide: 'That move is suicide' };

let game;            // { id, root }
let cur;             // current node
let pos;             // position at cur
let target = -1;     // crosshair point
let fixing = false;  // choosing a new point for the current move
let L;               // board layout
const opt = { above: true, confirm: false };
try { Object.assign(opt, JSON.parse(localStorage.getItem('kifu-options'))); } catch { /* defaults */ }

// ---------- state helpers ----------
const prop = (k) => game.root.props[k]?.[0] || '';
const setProp = (k, v) => { if (v) game.root.props[k] = [v]; else delete game.root.props[k]; };
const size = () => C.sizeOf(game.root);
const handicapLeft = () => {
  if (cur !== game.root || cur.children.length || !game.free) return 0;
  return Math.max(0, (parseInt(prop('HA'), 10) || 0) - (cur.props.AB?.length || 0));
};
const finished = () => !!prop('RE');
// The position that a new stone would be added to.
const base = () => (fixing ? C.positionAt(cur.parent) : pos);
const entryColor = () => (fixing ? C.moveOf(cur, size()).color : handicapLeft() ? C.BLACK : pos.toPlay);
function check(p) {
  const b = base();
  if (handicapLeft()) return b.board[p] ? 'occupied' : null;
  return C.play({ ...b, toPlay: entryColor() }, entryColor(), p).error;
}

const nameOf = (props) => `${props.PB?.[0] || 'Black'} – ${props.PW?.[0] || 'White'}`;
function save() {
  const idx = [];
  for (let n = cur; n.parent; n = n.parent) idx.push(n.parent.children.indexOf(n));
  const { props } = game.root;
  const rec = {
    id: game.id, sgf: C.writeSgf(game.root), cursor: idx.reverse(), free: !!game.free, updated: Date.now(),
    name: nameOf(props), event: props.EV?.[0] || '', date: props.DT?.[0] || '', result: props.RE?.[0] || '',
  };
  localStorage.setItem('kifu-current', game.id);
  return store.put(rec).catch(() => toast('Could not save. Check that your iPhone has free space.'));
}
function load(rec) {
  const [root] = C.parseSgf(rec.sgf);
  game = { id: rec.id, root, free: rec.free };
  cur = root;
  for (const i of rec.cursor || []) {
    if (!cur.children[i]) break;
    cur.sel = i; cur = cur.children[i];
  }
  localStorage.setItem('kifu-current', rec.id);
  fixing = false; target = -1;
  resize();
}
function goto(node) {
  cur = node;
  for (let n = node; n.parent; n = n.parent) n.parent.sel = n.parent.children.indexOf(n);
  fixing = false; target = -1;
  render();
}

// ---------- drawing ----------
function resize() {
  // Whatever height the fixed rows do not need is available to the board.
  const others = [...document.querySelectorAll('#players,#status,#nav,#actions')].reduce((h, e) => h + e.offsetHeight, 0);
  const main = document.querySelector('main');
  L = layout(canvas, Math.floor(Math.min(main.clientWidth, main.clientHeight - others)), size());
  render();
}
function paint() {
  const s = size(), b = base(), m = C.moveOf(cur, s);
  const err = target >= 0 ? check(target) : null;
  draw(canvas, L, {
    board: b.board, last: b.last, target, targetColor: entryColor(), legal: !err,
    branches: !fixing && cur.children.length > 1 ? cur.children.map((c) => C.moveOf(c, s)?.p ?? -1) : [],
    moving: fixing ? m.p : -1,
  });
  const st = $('status'), left = handicapLeft();
  let text;
  if (target >= 0) text = err ? `${C.label(target, s)}: ${ERR[err]}` : C.label(target, s);
  else if (fixing) text = `Move ${pos.moveNumber} (${C.label(m.p, s)}): choose the correct point`;
  else if (pos.error) text = `Move ${pos.moveNumber} at ${C.label(m.p, s)} is illegal. Tap Fix move.`;
  else if (left) text = `Place ${left} more handicap stone${left > 1 ? 's' : ''}`;
  else text = (pos.moveNumber ? `Move ${pos.moveNumber}${m ? ' · ' + C.label(m.p, s) : ''}` : 'Start of game')
    + (finished() ? ` · Result ${prop('RE')}` : '');
  st.textContent = text;
  st.classList.toggle('warn', !!err || !!pos.error || fixing);
  $('place').disabled = target < 0 || !!err;
}
function render() {
  pos = C.positionAt(cur);
  const line = C.lineThrough(cur), at = C.pathTo(cur).length - 1;
  $('title').textContent = prop('EV') || (prop('PB') || prop('PW') ? nameOf(game.root.props) : 'Untitled game');
  for (const [id, n, r, c] of [['pb', 'PB', 'BR', C.BLACK], ['pw', 'PW', 'WR', C.WHITE]]) {
    const el = $(id);
    el.querySelector('.name').textContent = [prop(n) || (c === C.BLACK ? 'Black' : 'White'), prop(r)].filter(Boolean).join(' ');
    el.querySelector('.cap').textContent = `${pos.captures[c]} cap.`;
    el.classList.toggle('turn', !finished() && entryColor() === c);
  }
  $('slider').max = line.length - 1;
  $('slider').value = at;
  $('prev').disabled = !cur.parent;
  $('next').disabled = !cur.children.length;
  const m = C.moveOf(cur, size());
  $('undo').textContent = fixing ? 'Cancel' : 'Undo';
  $('undo').disabled = !fixing && (finished() || cur.children.length > 0 || (!m && !(game.free && cur.props.AB?.length)));
  $('fix').disabled = fixing || !m || m.p < 0;
  $('pass').disabled = fixing || finished() || handicapLeft() > 0;
  $('end').disabled = fixing;
  $('end').textContent = finished() ? 'Reopen' : 'End';
  $('place').hidden = !opt.confirm;
  paint();
}

let toastTimer;
function toast(msg, action, fn) {
  const t = $('toast'), b = t.querySelector('button');
  t.querySelector('span').textContent = msg;
  b.hidden = !action; b.textContent = action || '';
  b.onclick = () => { t.hidden = true; fn(); };
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 8000 : 2600);
}

// ---------- entering moves ----------
function commit(p) {
  target = -1;
  const err = check(p);
  if (err) { toast(ERR[err]); paint(); return; }
  if (fixing) return applyFix(p);
  if (handicapLeft()) (cur.props.AB ||= []).push(C.toSgf(p, size()));
  else advance(p);
  render(); save();
}
function advance(p) {
  const had = cur.children.length, before = cur;
  cur = C.addMove(cur, pos.toPlay, p);
  if (had && before.children.length > had) toast('Started a new branch. The original line is kept.');
}
function applyFix(p) {
  const old = C.moveOf(cur, size()).p, number = pos.moveNumber;
  C.relocate(cur, p);
  fixing = false;
  const bad = C.findConflict(cur);
  render(); save();
  const undo = () => { C.relocate(node, old); render(); save(); }, node = cur;
  if (bad) toast(`Move ${bad.moveNumber} is now illegal, so it may need fixing too.`, 'Undo', undo);
  else toast(`Move ${number} is now ${C.label(p, size())}`, 'Undo', undo);
}

function pointAt(e) {
  const r = canvas.getBoundingClientRect();
  const lift = opt.above && e.pointerType !== 'mouse' ? 56 : 0;
  const x = (e.clientX - r.left - L.m) / L.cell, y = (e.clientY - r.top - lift - L.m) / L.cell, n = L.n;
  // Sliding well off the board cancels.
  if (x < -1.5 || y < -1.5 || x > n + 0.5 || y > n + 0.5) return -1;
  const c = (v) => Math.max(0, Math.min(n - 1, Math.round(v)));
  return c(y) * n + c(x);
}
let pointer = null;
canvas.addEventListener('pointerdown', (e) => {
  if (pointer !== null || e.button > 0) return;
  if (finished() && !fixing) return toast('This game is finished. Tap Reopen to add moves.');
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  target = pointAt(e); paint();
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointer) return;
  const p = pointAt(e);
  if (p !== target) { target = p; paint(); }
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== pointer) return;
  pointer = null;
  if (target >= 0 && !opt.confirm) commit(target); else paint();
});
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId === pointer) { pointer = null; target = -1; paint(); }
});
for (const t of ['touchstart', 'touchmove']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });

$('place').onclick = () => target >= 0 && commit(target);
$('pass').onclick = () => {
  const two = pos.last?.p === -1;
  advance(-1); target = -1; render(); save();
  if (two) $('endDlg').showModal();
};
$('undo').onclick = () => {
  if (fixing) { fixing = false; target = -1; return render(); }
  if (C.moveOf(cur, size())) goto(C.removeNode(cur));
  else {
    cur.props.AB.pop();
    if (!cur.props.AB.length) delete cur.props.AB;
    target = -1; render();
  }
  save();
};
$('fix').onclick = () => { fixing = true; target = -1; render(); };
$('end').onclick = () => {
  if (!finished()) return $('endDlg').showModal();
  setProp('RE', ''); render(); save();
};
$('endDlg').addEventListener('click', (e) => {
  const re = e.target.dataset?.re;
  if (re) { setProp('RE', re); $('endDlg').close(); target = -1; render(); save(); }
});
$('prev').onclick = () => { if (cur.parent) { goto(cur.parent); save(); } };
$('next').onclick = () => { if (cur.children.length) { goto(cur.children[cur.sel] || cur.children[0]); save(); } };
$('slider').oninput = (e) => goto(C.lineThrough(cur)[+e.target.value]);
$('slider').onchange = () => save();
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowLeft') $('prev').click();
  if (e.key === 'ArrowRight') $('next').click();
});

// ---------- game details ----------
let creating = false;
function showInfo(isNew) {
  creating = isNew;
  const f = $('infoDlg').querySelector('form'), d = new Date();
  $('infoTitle').textContent = isNew ? 'New game' : 'Game details';
  $('infoOk').textContent = isNew ? 'Start' : 'Save';
  $('newOnly').hidden = !isNew;
  f.reset();
  for (const k of FIELDS) f.elements[k].value = isNew ? '' : prop(k);
  if (isNew) {
    f.elements.KM.value = '6.5';
    f.elements.DT.value = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
  }
  $('infoDlg').showModal();
}
$('infoDlg').querySelector('[name=HA]').onchange = (e) => {
  const km = $('infoDlg').querySelector('[name=KM]');
  if (e.target.value !== '0' && km.value === '6.5') km.value = '0.5';
  if (e.target.value === '0' && km.value === '0.5') km.value = '6.5';
};
$('infoDlg').querySelector('form').onsubmit = (e) => {
  const v = e.target.elements;
  if (creating) {
    const root = C.makeNode(null, { GM: ['1'], FF: ['4'], CA: ['UTF-8'], AP: ['Kifu'], SZ: [v.SZ.value] });
    game = { id: store.newId(), root, free: v.free.checked };
    cur = root; fixing = false; target = -1;
    const ha = +v.HA.value;
    if (ha) {
      root.props.HA = [String(ha)];
      if (!game.free) root.props.AB = C.handicapPoints(size(), ha).map((p) => C.toSgf(p, size()));
    }
    $('gamesDlg').close();
  }
  for (const k of FIELDS) setProp(k, v[k].value.trim());
  resize(); save();
};
$('title').onclick = () => showInfo(false);

// ---------- game list, import, export ----------
async function showGames() {
  const list = $('list');
  list.replaceChildren(...(await store.all()).map((g) => {
    const li = document.createElement('li'), open = document.createElement('button'), del = document.createElement('button');
    const b = document.createElement('b'), s = document.createElement('small');
    b.textContent = g.name;
    s.textContent = [g.event, g.date, g.result || 'In progress'].filter(Boolean).join(' · ');
    open.className = 'open'; open.append(b, s);
    open.onclick = () => { load(g); $('gamesDlg').close(); };
    del.className = 'del'; del.textContent = 'Delete';
    del.onclick = async () => {
      if (!confirm(`Delete ${g.name}? This cannot be undone.`)) return;
      await store.remove(g.id);
      const rest = await store.all();
      if (g.id === game.id) { if (rest.length) load(rest[0]); else await firstGame(); }
      showGames();
    };
    li.classList.toggle('current', g.id === game.id);
    li.append(open, del);
    return li;
  }));
  $('optAbove').checked = opt.above; $('optConfirm').checked = opt.confirm;
  if (!$('gamesDlg').open) $('gamesDlg').showModal();
}
$('games').onclick = async () => { await save(); showGames(); };
$('new').onclick = () => showInfo(true);
for (const [id, k] of [['optAbove', 'above'], ['optConfirm', 'confirm']])
  $(id).onchange = (e) => { opt[k] = e.target.checked; localStorage.setItem('kifu-options', JSON.stringify(opt)); target = -1; render(); };

async function importTexts(items) {
  let last = null, count = 0; const failed = [];
  for (const { name, text } of items) {
    try {
      for (const root of C.parseSgf(text)) {
        root.props.CA = ['UTF-8']; // we always write UTF-8
        const { props } = root;
        last = {
          id: store.newId(), sgf: C.writeSgf(root), cursor: [], updated: Date.now() + count, name: nameOf(props),
          event: props.EV?.[0] || '', date: props.DT?.[0] || '', result: props.RE?.[0] || '',
        };
        await store.put(last); count++;
      }
    } catch (err) { failed.push(`${name}: ${err.message}`); }
  }
  if (failed.length) alert(`Could not import:\n${failed.join('\n')}`);
  if (last) { load(last); $('gamesDlg').close(); toast(`Imported ${count} game${count > 1 ? 's' : ''}`); }
}
$('import').onclick = () => $('file').click();
$('file').onchange = async (e) => {
  const files = [...e.target.files];
  const items = await Promise.all(files.map(async (f) => ({ name: f.name, text: C.decodeSgf(await f.arrayBuffer()) })));
  e.target.value = '';
  importTexts(items);
};
$('paste').onclick = async () => {
  let text;
  try { text = await navigator.clipboard.readText(); } catch { text = prompt('Paste the SGF text here'); }
  if (text) importTexts([{ name: 'Pasted text', text }]);
};
$('share').onclick = async () => {
  const p = game.root.props, sgf = C.writeSgf(game.root);
  const name = [p.DT?.[0], p.PB?.[0] || 'Black', 'vs', p.PW?.[0] || 'White'].filter(Boolean).join(' ').replace(/[\\/:*?"<>|\n]/g, '-') + '.sgf';
  for (const type of ['application/x-go-sgf', 'text/plain']) {
    const files = [new File([sgf], name, { type })];
    if (!navigator.canShare?.({ files })) continue;
    try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; break; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([sgf], { type: 'application/x-go-sgf' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
};
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();

// ---------- start ----------
async function firstGame() {
  const root = C.makeNode(null, { GM: ['1'], FF: ['4'], CA: ['UTF-8'], AP: ['Kifu'], SZ: ['19'], KM: ['6.5'] });
  game = { id: store.newId(), root }; cur = root;
  resize(); await save();
}
async function start() {
  const id = localStorage.getItem('kifu-current');
  const rec = (id && await store.get(id)) || (await store.all())[0];
  if (rec) load(rec); else await firstGame();
  addEventListener('resize', resize);
  navigator.storage?.persist?.();
}
start().catch((e) => { alert(`Kifu could not start: ${e.message}`); });

if ('serviceWorker' in navigator) {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (had) toast('Kifu has been updated', 'Reload', () => location.reload());
  });
}
