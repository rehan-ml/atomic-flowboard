import test from "node:test";
import assert from "node:assert/strict";
import {
  demoState,
  validateState,
  moveCard,
  stats,
  boardContext,
} from "../model.js";
test("demo data obeys the persisted schema", () => {
  const s = demoState();
  assert.equal(validateState(s), s);
  assert.equal(stats(s.boards[0]).total, 6);
});
test("moving between lists preserves card details and uniqueness", () => {
  const b = demoState().boards[0],
    c = b.lists[0].cards[0],
    t = b.lists[1];
  assert.ok(moveCard(b, c.id, t.id));
  assert.equal(t.cards.at(-1), c);
  assert.equal(stats(b).total, 6);
  assert.ok(!b.lists[0].cards.includes(c));
});
test("reordering cards before an anchor and at end", () => {
  const b = demoState().boards[0],
    l = b.lists[0],
    [a, c] = l.cards;
  moveCard(b, c.id, l.id, a.id);
  assert.deepEqual(l.cards, [c, a]);
  moveCard(b, c.id, l.id);
  assert.deepEqual(l.cards, [a, c]);
});
test("invalid moves leave board unchanged", () => {
  const b = demoState().boards[0],
    before = JSON.stringify(b),
    id = b.lists[0].cards[0].id;
  assert.equal(moveCard(b, id, "missing"), false);
  assert.equal(moveCard(b, id, b.lists[1].id, "missing"), false);
  assert.equal(moveCard(b, id, b.lists[0].id, id), false);
  assert.equal(JSON.stringify(b), before);
});
test("completion derives from explicit stage, not list name", () => {
  const b = demoState().boards[0];
  b.lists[3].name = "Shipped";
  assert.equal(stats(b).done, 1);
  b.lists[3].kind = "review";
  assert.equal(stats(b).done, 0);
});
test("overdue excludes completed cards", () => {
  const b = demoState().boards[0];
  b.lists[0].cards[0].due = "2000-01-01";
  b.lists[3].cards[0].due = "2000-01-01";
  assert.equal(stats(b).overdue, 1);
});
test("backup rejects malformed and duplicate IDs", () => {
  for (const patch of [
    (s) => (s.boards[0].lists[0].cards[0].priority = "urgent"),
    (s) => (s.boards[0].lists[0].id = s.boards[0].id),
    (s) => (s.activeBoardId = "missing"),
    (s) => (s.boards[0].lists[0].cards[0].checklist = null),
  ]) {
    const s = demoState();
    patch(s);
    assert.throws(() => validateState(s));
  }
});
test("empty workspace is restorable", () =>
  assert.ok(validateState({ version: 1, boards: [], activeBoardId: null })));
test("summary context is bounded and flags truncation", () => {
  const b = demoState().boards[0];
  b.lists[0].cards = Array.from({ length: 50 }, () => ({
    ...b.lists[0].cards[0],
    description: "a".repeat(500),
  }));
  const ctx = boardContext(b);
  assert.equal(ctx.text.length, 3600);
  assert.equal(ctx.truncated, true);
});
