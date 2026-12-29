import test from 'node:test';
import assert from 'node:assert/strict';
import * as C from '../docs/js/core.js';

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
