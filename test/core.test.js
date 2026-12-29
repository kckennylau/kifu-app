import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../docs/js/core.js';
import { layoutTree } from '../docs/js/tree.js';
import { diagram } from '../docs/js/image.js';

const game = (size = 9) => C.makeNode(null, { GM: ['1'], SZ: [String(size)] });
const at = (x, y, s = 9) => y * s + x;
const seq = (root, pts) => pts.reduce((n, p) => C.addMove(n, C.positionAt(n).toPlay, p), root);

test('capture in the corner', () => {
  const pos = C.positionAt(seq(game(), [at(1, 0), at(0, 0), at(0, 1)]));
  assert.equal(pos.board[0], 0);
  assert.equal(pos.captures[C.BLACK], 1);
});
test('ko is banned at once and allowed after an exchange', () => {
  const r = game();
  const n = seq(r, [at(1,0), at(2,0), at(0,1), at(3,1), at(1,2), at(2,2), at(8,8), at(1,1), at(2,1)]);
  const pos = C.positionAt(n);
  assert.equal(pos.captures[C.BLACK], 1);
  assert.equal(C.play(pos, C.WHITE, at(1,1)).error, 'ko');
  const later = C.positionAt(seq(n, [at(7,7), at(6,6)]));
  assert.equal(C.play(later, C.WHITE, at(1,1)).error, null);
});
test('suicide and occupied points are illegal', () => {
  const pos = C.positionAt(seq(game(), [at(1,0), at(5,5), at(0,1)]));
  assert.equal(C.play(pos, C.WHITE, 0).error, 'suicide');
  assert.equal(C.play(pos, C.WHITE, at(1,0)).error, 'occupied');
});
test('same move reuses the branch, a different one starts a new branch', () => {
  const r = game(), a = C.addMove(r, 1, 0);
  assert.equal(C.addMove(r, 1, 0), a);
  C.addMove(r, 1, 5);
  assert.equal(r.children.length, 2);
  assert.equal(r.children[0], a);
});
test('fixing an earlier move keeps later moves and reports conflicts', () => {
  const r = game(), end = seq(r, [10, 20, 30, 40]);
  const first = r.children[0];
  C.relocate(first, 11);
  assert.equal(C.findConflict(first), null);
  assert.equal(C.positionAt(end).board[11], C.BLACK);
  assert.equal(C.positionAt(end).moveNumber, 4);
  C.relocate(first, 30);
  assert.equal(C.findConflict(first).moveNumber, 3);
});
test('handicap: count, uniqueness, white first', () => {
  for (const s of [9, 13, 19]) for (let n = 2; n <= 9; n++)
    assert.equal(new Set(C.handicapPoints(s, n)).size, n);
  const r = game(19); r.props.AB = C.handicapPoints(19, 4).map((p) => C.toSgf(p, 19));
  assert.equal(C.positionAt(r).toPlay, C.WHITE);
  assert.equal(C.label(C.handicapPoints(19, 2)[0], 19), 'Q16');
});
test('SGF round trip keeps branches, escapes and unknown properties', () => {
  const src = '(;GM[1]SZ[19]PB[A\\]b\\\\c]EV[棋聖戦]XX[1][2];B[pd]C[hi: there](;W[dd];B[])(;W[dp]))';
  const [r] = C.parseSgf(src), [again] = C.parseSgf(C.writeSgf(r));
  assert.equal(C.writeSgf(again), C.writeSgf(r));
  assert.equal(again.props.PB[0], 'A]b\\c');
  assert.deepEqual(again.props.XX, ['1', '2']);
  assert.equal(again.children[0].children.length, 2);
  assert.equal(C.moveOf(again.children[0].children[0].children[0], 19).p, -1);
});
test('SGF oddities', () => {
  assert.equal(C.parseSgf('junk (;SZ[9];B[tt]) (;SZ[9])').length, 2);
  assert.equal(C.expandPoints(['aa:cb'], 9).length, 6);
  assert.throws(() => C.parseSgf('hello'));
  assert.throws(() => C.parseSgf('(;GM[2])'));
  const gb = Buffer.concat([Buffer.from('(;PB['), Buffer.from([0xb9, 0xc5, 0xc1, 0xa6]), Buffer.from('])')]);
  assert.equal(C.parseSgf(C.decodeSgf(gb))[0].props.PB[0], '古力');
});
test('long games do not overflow the stack', () => {
  const r = game(19); let n = r;
  for (let i = 0; i < 20000; i++) n = C.makeNode(n, { B: [''] });
  assert.equal(C.lineThrough(C.parseSgf(C.writeSgf(r))[0]).length, 20001);
});
test('tree layout never overlaps, and connecting lines never cross a move', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 40; round++) {
    const all = [game()];
    for (let i = 0; i < 60; i++) all.push(C.makeNode(all[rnd(3) ? all.length - 1 : rnd(all.length)], { B: ['aa'] }));
    const items = layoutTree(all[0]), cells = new Set(items.map((i) => `${i.row},${i.col}`));
    assert.equal(items.length, 61);
    assert.equal(cells.size, 61);
    const at = new Map(items.map((i) => [i.node, i]));
    for (const i of items) {
      const p = at.get(i.node.parent);
      if (!p) continue;
      assert.equal(i.row, p.row + 1);
      assert.equal(i.number, p.number + 1);
      for (let c = p.col + 1; c <= i.col; c++) assert.ok(!cells.has(`${p.row},${c}`));
    }
  }
});
test('branches: find, promote, delete', () => {
  const r = game(), end = seq(r, [10, 20, 30]), fork = r.children[0];
  const alt = seq(fork, [40, 50]);
  assert.equal(C.branchStart(end), null);
  assert.equal(C.branchStart(alt), fork.children[1]);
  assert.equal(C.countMoves(C.branchStart(alt)), 2);
  C.makeMain(alt);
  assert.equal(C.branchStart(alt), null);
  assert.equal(C.branchStart(end), fork.children[1]);
  assert.equal(C.removeNode(C.branchStart(end)), fork);
  assert.equal(fork.children.length, 1);
});
// Black wall on column d, White wall on column f, one dead white stone at a9.
const walls = () => {
  const r = game(), col = (c) => [...'abcdefghi'].map((y) => c + y);
  r.props.AB = col('d'); r.props.AW = [...col('f'), 'aa'];
  return C.positionAt(r);
};
test('territory and area scoring', () => {
  const pos = walls();
  assert.equal(C.score(pos, new Set(), { komi: 6.5 }).black, 0); // not surrounded until aa is dead
  const dead = new Set(C.regionStones(pos.board, 0, 9));
  assert.deepEqual([...dead], [0]);
  const t = C.score(pos, dead, { komi: 6.5 });
  assert.deepEqual([t.black, t.white, t.result], [28, 33.5, 'W+5.5']);
  assert.equal(t.owner[4], 0); // dame
  const a = C.score(pos, dead, { area: true, komi: 6.5, bonus: 2 });
  assert.deepEqual([a.black, a.white, a.result], [36, 44.5, 'W+8.5']);
  const cap = { ...pos, captures: [0, 7, 0] };
  assert.equal(C.score(cap, dead, { komi: 6.5 }).result, 'B+1.5');
  assert.equal(C.score(pos, dead, { komi: 1 }).result, '0');
});
test('rule names', () => {
  assert.ok(C.usesArea('Chinese') && C.usesArea('AGA') && !C.usesArea('Japanese') && !C.usesArea(''));
  assert.deepEqual([C.handicapBonus('Chinese', 3), C.handicapBonus('AGA', 3), C.handicapBonus('Japanese', 3), C.handicapBonus('Chinese', 0)], [3, 2, 0, 0]);
});
test('numbered diagram: captured stones stay, retaken points become notes', () => {
  const r = game();
  // White takes the ko with 8, Black exchanges 9-10 elsewhere and retakes with 11.
  let n = r;
  for (const [c, x, y] of [[1,1,0],[2,2,0],[1,0,1],[2,3,1],[1,1,2],[2,2,2],[1,2,1],[2,1,1],[1,8,8],[2,7,7],[1,2,1]]) n = C.addMove(n, c, at(x, y));
  n = C.addMove(n, 2, -1);
  assert.equal(C.findConflict(r), null);
  const line = C.lineThrough(r), all = diagram(line, 9, 1, 12);
  assert.equal(all.stones.get(at(2, 1)).number, 7);
  assert.equal(all.stones.get(at(1, 1)).number, 8);
  assert.deepEqual(all.notes, ['11 at 7', '12 pass']);
  const part = diagram(line, 9, 9, 10);
  assert.equal(part.stones.has(at(2, 1)), false); // already captured when the diagram starts
  assert.equal(part.stones.get(at(1, 1)).number, undefined);
  assert.equal(part.stones.get(at(7, 7)).number, 10);
  assert.deepEqual(part.notes, []);
  assert.deepEqual(diagram(line, 9, 11, 11).stones.get(at(2, 1)), { color: 1, number: 11 });
});
