import * as C from './core.js';
import { layout, draw, branchLetter } from './board.js';
import { drawTree } from './tree.js';
import { drawImage, movesIn } from './image.js';
import * as store from './store.js';
import { createLibrary } from './library.js';

const $ = (id) => document.getElementById(id);
const canvas = $('board');
const FIELDS = ['GN', 'PB', 'BR', 'PW', 'WR', 'KM', 'RU', 'EV', 'RO', 'PC', 'DT'];
const ERR = { occupied: 'There is already a stone there', ko: 'Ko: play elsewhere first', suicide: 'That move is suicide' };

let game;            // { id, root, free, folder, order }
let cur;             // current node
let pos;             // position at cur
let target = -1;     // point of the see-through stone, waiting for a second tap
let fixing = false;  // choosing a new point for the current move
let scoring = null;  // { dead: Set, area } while counting the score
let L;               // board layout
const opt = { sort: 'manual' };
try { Object.assign(opt, JSON.parse(localStorage.getItem('kifu-options'))); } catch { /* defaults */ }

const saveOpt = () => localStorage.setItem('kifu-options', JSON.stringify(opt));

// ---------- state helpers ----------
const prop = (k) => game.root.props[k]?.[0] || '';
const setProp = (k, v) => { if (v) game.root.props[k] = [v]; else delete game.root.props[k]; };
const size = () => C.sizeOf(game.root);
const handicapLeft = () => {
  if (cur !== game.root || cur.children.length || !game.free) return 0;
  return Math.max(0, (parseInt(prop('HA'), 10) || 0) - (cur.props.AB?.length || 0));
};
const finished = () => !!prop('RE');
// A finished game can still be branched, but its own last move is protected.
const locked = () => finished() && !cur.children.length && !C.branchStart(cur);
// The position that a new stone would be added to.
const base = () => (fixing ? C.positionAt(cur.parent) : pos);
const entryColor = () => (fixing ? C.moveOf(cur, size()).color : handicapLeft() ? C.BLACK : pos.toPlay);
function check(p) {
  const b = base();
  if (handicapLeft()) return b.board[p] ? 'occupied' : null;
  return C.play({ ...b, toPlay: entryColor() }, entryColor(), p).error;
}

function save() {
  const idx = [];
  for (let n = cur; n.parent; n = n.parent) idx.push(n.parent.children.indexOf(n));
  const rec = {
    id: game.id, sgf: C.writeSgf(game.root), cursor: idx.reverse(), free: !!game.free, updated: Date.now(),
    folder: game.folder, order: game.order, ...C.summaryOf(game.root),
  };
  localStorage.setItem('kifu-current', game.id);
  return store.put(rec).catch(() => toast('Could not save. Check that your iPhone has free space.'));
}
function load(rec) {
  const [root] = C.parseSgf(rec.sgf);
  game = { id: rec.id, root, free: rec.free, folder: rec.folder, order: rec.order };
  cur = root;
  for (const i of rec.cursor || []) {
    if (!cur.children[i]) break;
    cur.sel = i; cur = cur.children[i];
  }
  localStorage.setItem('kifu-current', rec.id);
  fixing = false; target = -1; scoring = null;
  resize();
}
function goto(node) {
  cur = node;
  for (let n = node; n.parent; n = n.parent) n.parent.sel = n.parent.children.indexOf(n);
  fixing = false; target = -1; scoring = null;
  render();
}

// ---------- drawing ----------
function resize() {
  // Whatever height the fixed rows do not need is available to the board.
  const others = [...document.querySelectorAll('#players,#status,#nav,#actions,#scoring')].reduce((h, e) => h + e.offsetHeight, 0);
  const main = document.querySelector('main');
  L = layout(canvas, Math.floor(Math.min(main.clientWidth, main.clientHeight - others)), size());
  render();
}
function countScore() {
  const rules = prop('RU');
  return C.score(pos, scoring.dead, {
    area: scoring.area, komi: parseFloat(prop('KM')) || 0,
    bonus: C.handicapBonus(rules, parseInt(prop('HA'), 10) || 0),
  });
}
function paintScore() {
  const s = countScore(), what = scoring.area ? 'stones' : 'prisoners';
  draw(canvas, L, { board: pos.board, dead: scoring.dead, owner: s.owner, target: -1, moving: -1 });
  const parts = (c) => `${s.territory[c]} territory + ${s.second[c]} ${what}`;
  const extra = Math.round((s.white - s.territory[C.WHITE] - s.second[C.WHITE]) * 100) / 100;
  const bonus = scoring.area && C.handicapBonus(prop('RU'), parseInt(prop('HA'), 10) || 0);
  $('scoreB').textContent = `Black ${s.black} = ${parts(C.BLACK)}`;
  $('scoreW').textContent = `White ${s.white} = ${parts(C.WHITE)} + ${extra} komi${bonus ? ' & handicap' : ''}`;
  $('scoreMethod').textContent = scoring.area ? 'Area' : 'Territory';
  $('scoreSave').textContent = `Save ${s.result === '0' ? 'draw' : s.result}`;
  $('status').textContent = 'Tap dead stones to remove them';
  $('status').classList.remove('warn');
}
function paint() {
  for (const id of ['nav', 'actions']) $(id).hidden = !!scoring;
  $('scoring').hidden = !scoring;
  if (scoring) return paintScore();
  const s = size(), b = base(), m = C.moveOf(cur, s);
  draw(canvas, L, {
    board: b.board, last: b.last, target, targetColor: entryColor(),
    branches: !fixing && cur.children.length > 1 ? cur.children.map((c) => C.moveOf(c, s)?.p ?? -1) : [],
    moving: fixing ? m.p : -1,
  });
  const st = $('status'), left = handicapLeft();
  let text;
  if (target >= 0) text = `${C.label(target, s)}: tap again to place`;
  else if (fixing) text = `Move ${pos.moveNumber} (${C.label(m.p, s)}): choose the correct point`;
  else if (pos.error) text = `Move ${pos.moveNumber} at ${C.label(m.p, s)} is illegal. Tap Fix move.`;
  else if (left) text = `Place ${left} more handicap stone${left > 1 ? 's' : ''}`;
  else text = (pos.moveNumber ? `Move ${pos.moveNumber}${m ? ' · ' + C.label(m.p, s) : ''}` : 'Start of game')
    + (C.branchStart(cur) ? ' · in a branch' : finished() ? ` · Result ${prop('RE')}` : '')
    + (cur.children.length > 1 ? ` · tap ${cur.children.map((_, i) => branchLetter(i)).join('/')}` : '');
  st.textContent = text;
  st.classList.toggle('warn', !!pos.error || fixing);
}
function render() {
  pos = C.positionAt(cur);
  const line = C.lineThrough(cur), at = C.pathTo(cur).length - 1;
  $('title').textContent = C.titleOf(game.root.props);
  for (const [id, n, r, c] of [['pb', 'PB', 'BR', C.BLACK], ['pw', 'PW', 'WR', C.WHITE]]) {
    const el = $(id);
    el.querySelector('.name').textContent = [prop(n) || (c === C.BLACK ? 'Black' : 'White'), prop(r)].filter(Boolean).join(' ');
    el.querySelector('.cap').textContent = `${pos.captures[c]} cap.`;
    el.classList.toggle('turn', !locked() && entryColor() === c);
  }
  for (const id of ['first', 'back10', 'prev']) $(id).disabled = at === 0;
  for (const id of ['next', 'fwd10', 'last']) $(id).disabled = at === line.length - 1;
  const m = C.moveOf(cur, size());
  $('undo').textContent = fixing ? 'Cancel' : 'Undo';
  $('undo').disabled = !fixing && (locked() || cur.children.length > 0 || (!m && !(game.free && cur.props.AB?.length)));
  $('fix').disabled = fixing || !m || m.p < 0;
  $('pass').disabled = fixing || locked() || handicapLeft() > 0;
  $('tree').disabled = fixing;
  $('end').disabled = fixing;
  $('end').textContent = finished() ? 'Reopen' : 'Finish';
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
  if (fixing) return applyFix(p);
  if (handicapLeft()) (cur.props.AB ||= []).push(C.toSgf(p, size()));
  else advance(p);
  render(); save();
}
function advance(p) {
  const had = cur.children.length, before = cur;
  cur = C.addMove(cur, pos.toPlay, p);
  if (had && before.children.length > had) toast('New branch started. Tap Tree to switch between branches.');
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

// The first tap shows a see-through stone, a second tap on it places the move.
// Tapping or sliding elsewhere moves it; sliding off the board clears it.
function pointAt(e) {
  const r = canvas.getBoundingClientRect(), n = L.n;
  const x = (e.clientX - r.left - L.m) / L.cell, y = (e.clientY - r.top - L.m) / L.cell;
  if (x < -1.5 || y < -1.5 || x > n + 0.5 || y > n + 0.5) return -1;
  const c = (v) => Math.max(0, Math.min(n - 1, Math.round(v)));
  return c(y) * n + c(x);
}
let pointer = null, confirming = false;
canvas.addEventListener('pointerdown', (e) => {
  if (pointer !== null || e.button > 0) return;
  if (scoring) {
    const p = pointAt(e);
    if (p < 0 || !pos.board[p]) return;
    const dead = !scoring.dead.has(p);
    for (const q of C.regionStones(pos.board, p, size())) scoring.dead[dead ? 'add' : 'delete'](q);
    return paint();
  }
  if (locked() && !fixing) return toast('Game finished. Go back to try a branch, or tap Reopen.');
  pointer = e.pointerId;
  canvas.setPointerCapture(pointer);
  const p = pointAt(e);
  confirming = p >= 0 && p === target;
  target = p; paint();
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId !== pointer) return;
  const p = pointAt(e);
  if (p !== target) { target = p; confirming = false; paint(); }
});
canvas.addEventListener('pointerup', (e) => {
  if (e.pointerId !== pointer) return;
  pointer = null;
  if (target < 0) return;
  if (!fixing && cur.children.length > 1) { // lettered continuations need only one tap
    const next = cur.children.find((c) => C.moveOf(c, size())?.p === target);
    if (next) { goto(next); save(); return; }
  }
  if (confirming) return commit(target);
  const err = check(target);
  if (err) { target = -1; toast(ERR[err]); paint(); }
});
canvas.addEventListener('pointercancel', (e) => {
  if (e.pointerId === pointer) { pointer = null; target = -1; paint(); }
});
for (const t of ['touchstart', 'touchmove', 'touchend']) canvas.addEventListener(t, (e) => e.preventDefault(), { passive: false });
// iOS zooms on double tap and pinch unless told not to, in more than one way.
for (const t of ['dblclick', 'gesturestart']) document.addEventListener(t, (e) => e.preventDefault(), { passive: false });

$('pass').onclick = () => {
  const two = pos.last?.p === -1 && !finished();
  advance(-1); target = -1; render(); save();
  if (two && !C.branchStart(cur)) $('endDlg').showModal();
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
function showTree() {
  const branch = C.branchStart(cur);
  $('treeHint').textContent = branch ? 'You are in a branch. Tap any move to go there.' : 'You are on the main line. Tap any move to go there.';
  $('mainLine').disabled = $('delBranch').disabled = !branch;
  if (!$('treeDlg').open) $('treeDlg').showModal();
  drawTree($('treeBox'), cur, (node) => { goto(node); save(); $('treeDlg').close(); });
}
$('tree').onclick = showTree;
$('mainLine').onclick = () => {
  if (finished() && !confirm('This replaces the recorded game line with this branch. The old line is kept as a branch. Continue?')) return;
  C.makeMain(cur); goto(cur); save(); showTree();
};
$('delBranch').onclick = () => {
  const start = C.branchStart(cur), n = C.countMoves(start);
  if (!confirm(`Delete this branch (${n} move${n === 1 ? '' : 's'})? This cannot be undone.`)) return;
  goto(C.removeNode(start)); save(); showTree();
};
$('fix').onclick = () => { fixing = true; target = -1; render(); };
$('end').onclick = () => {
  if (!finished()) return $('endDlg').showModal();
  setProp('RE', ''); render(); save();
};
function finish(re) {
  setProp('RE', re); $('endDlg').close();
  target = -1; scoring = null;
  render(); save();
}
$('endDlg').addEventListener('click', (e) => { if (e.target.dataset?.re) finish(e.target.dataset.re); });
$('scoreForm').elements.winner.onchange = (e) => { $('scoreForm').elements.points.disabled = e.target.value === '0'; };
$('scoreForm').elements.points.oninput = (e) => e.target.setCustomValidity('');
$('scoreForm').onsubmit = (e) => {
  e.preventDefault();
  const { winner, points } = e.target.elements;
  if (winner.value === '0') return finish('0');
  const text = points.value.trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(text) || !(+text > 0)) {
    points.setCustomValidity('Enter the winning margin, such as 3.5');
    return points.reportValidity();
  }
  finish(`${winner.value}+${+text}`);
};
$('count').onclick = () => {
  $('endDlg').close();
  // The result belongs to the recorded game, so count where that ends.
  let end = game.root;
  while (end.children.length) end = end.children[0];
  goto(end);
  scoring = { dead: new Set(), area: C.usesArea(prop('RU')) };
  paint();
};
$('scoreCancel').onclick = () => { scoring = null; render(); };
$('scoreMethod').onclick = () => { scoring.area = !scoring.area; paint(); };
$('scoreSave').onclick = () => finish(countScore().result);
for (const [id, by] of [['first', -Infinity], ['back10', -10], ['prev', -1], ['next', 1], ['fwd10', 10], ['last', Infinity]])
  $(id).onclick = () => {
    const line = C.lineThrough(cur), at = C.pathTo(cur).length - 1;
    goto(line[Math.max(0, Math.min(line.length - 1, at + by))]);
    save();
  };
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || e.target.tagName === 'INPUT') return;
  if (e.key === 'ArrowLeft') $('prev').click();
  if (e.key === 'ArrowRight') $('next').click();
});

// ---------- game details ----------
let creating = false;
const today = () => {
  const d = new Date();
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-');
};
function showInfo(isNew) {
  creating = isNew;
  const f = $('infoDlg').querySelector('form');
  $('infoTitle').textContent = isNew ? 'New game' : 'Game details';
  $('infoOk').textContent = isNew ? 'Start' : 'Save';
  $('newOnly').hidden = !isNew;
  f.reset();
  for (const k of FIELDS) f.elements[k].value = isNew ? '' : prop(k);
  if (isNew) {
    f.elements.KM.value = '6.5';
    f.elements.DT.value = today();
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
    game = { id: store.newId(), root, free: v.free.checked, folder: library.folder(), order: -Date.now() };
    cur = root; fixing = false; target = -1; scoring = null;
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
const library = createLibrary({
  opt, saveOpt,
  currentId: () => game.id,
  openGame: load,
  async updateGame(rec, name, folder) {
    const move = folder === (rec.folder || null) ? {} : { folder, order: -Date.now() };
    if (rec.id === game.id) {
      setProp('GN', name); Object.assign(game, move); render();
      return save();
    }
    const [root] = C.parseSgf(rec.sgf);
    if (name) root.props.GN = [name]; else delete root.props.GN;
    return store.patchGames([[rec.id, { sgf: C.writeSgf(root), ...C.summaryOf(root), ...move }]]);
  },
  async deleteGame(rec) {
    await store.remove(rec.id);
    if (rec.id !== game.id) return;
    const rest = await store.all();
    if (rest.length) load(rest[0]); else await firstGame();
  },
  // The open game is saved whole, so it must know its new place too.
  reordered(list) { for (const [id, { order }] of list) if (id === game.id) game.order = order; },
});
$('games').onclick = async () => {
  await save();
  library.show(game.folder);
};
$('new').onclick = () => showInfo(true);

async function importTexts(items) {
  let last = null, count = 0; const failed = [];
  for (const { name, text } of items) {
    try {
      for (const root of C.parseSgf(text)) {
        root.props.CA = ['UTF-8']; // we always write UTF-8
        last = {
          id: store.newId(), sgf: C.writeSgf(root), cursor: [], updated: Date.now() + count,
          folder: library.folder(), order: count - Date.now(), ...C.summaryOf(root),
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
const fileName = (ext) => {
  const p = game.root.props;
  return (p.GN?.[0]?.trim() || [p.DT?.[0], p.PB?.[0] || 'Black', 'vs', p.PW?.[0] || 'White'].filter(Boolean).join(' '))
    .replace(/[\\/:*?"<>|\n]/g, '-') + ext;
};
// Opens the share sheet, trying each file type in turn, or downloads instead.
async function share(data, name, types) {
  for (const type of types) {
    const files = [new File([data], name, { type })];
    if (!navigator.canShare?.({ files })) continue;
    try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; break; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([data], { type: types[0] }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
$('shareSgf').onclick = () => share(C.writeSgf(game.root), fileName('.sgf'), ['application/x-go-sgf', 'text/plain']);

// The image is made before Share is tapped: iOS only allows sharing right after a tap.
let image = null, imageJob = 0;
// The line on screen: the whole game, or the branch being viewed.
const imageLine = () => {
  if (C.branchStart(cur)) return C.lineThrough(cur);
  let end = game.root;
  while (end.children.length) end = end.children[0];
  return C.pathTo(end);
};
async function makeImage() {
  const job = ++imageJob, line = imageLine(), last = movesIn(line, size());
  const read = (id, fallback) => Math.max(1, Math.min(last, parseInt($(id).value, 10) || fallback));
  const from = read('imgFrom', 1), to = Math.max(from, read('imgTo', last));
  $('shareImg').disabled = true;
  try {
    const blob = await drawImage(game.root, line, size(), from, to);
    if (job !== imageJob) return;
    image = blob;
    URL.revokeObjectURL($('preview').src);
    $('preview').src = URL.createObjectURL(blob);
    $('shareImg').disabled = false;
  } catch (e) { $('imageHint').textContent = e.message; }
}
$('share').onclick = () => {
  const last = movesIn(imageLine(), size()), ready = finished() && last > 0;
  $('imagePart').hidden = !ready;
  $('imageHint').textContent = !finished() ? 'Available once the game is finished. Tap Finish first.'
    : !last ? 'This game has no moves.' : C.branchStart(cur) ? 'Showing the branch you are in.' : 'Showing the main line.';
  $('imgFrom').value = 1; $('imgTo').value = last;
  $('exportDlg').showModal();
  if (ready) makeImage();
};
for (const id of ['imgFrom', 'imgTo']) $(id).oninput = makeImage;
$('shareImg').onclick = () => image && share(image, fileName('.png'), ['image/png']);
for (const b of document.querySelectorAll('.close')) b.onclick = () => b.closest('dialog').close();

// ---------- start ----------
async function firstGame() {
  const root = C.makeNode(null, { GM: ['1'], FF: ['4'], CA: ['UTF-8'], AP: ['Kifu'], SZ: ['19'], KM: ['6.5'], DT: [today()] });
  game = { id: store.newId(), root, folder: null, order: -Date.now() }; cur = root;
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
