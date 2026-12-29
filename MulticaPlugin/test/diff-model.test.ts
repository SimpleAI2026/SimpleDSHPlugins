import assert from 'node:assert/strict';
import test from 'node:test';
import { noteAnchor, parseUnifiedDiff } from '../src/client/app/diff-model.ts';

test('line numbers follow both sides, and content that looks like a header stays content', () => {
  const lines = parseUnifiedDiff([
    'diff --git a/q.sql b/q.sql', 'index 1..2 100644', '--- a/q.sql', '+++ b/q.sql',
    '@@ -3,3 +3,3 @@ select', ' keep', '--- dropped comment', '+++ added', '\\ No newline at end of file', '',
  ].join('\n'));
  assert.deepEqual(lines.map((line) => [line.kind, line.oldNo, line.newNo, line.text]), [
    ['hunk', null, null, '@@ -3,3 +3,3 @@ select'],
    ['context', 3, 3, 'keep'],
    ['del', 4, null, '-- dropped comment'],
    ['add', null, 4, '++ added'],
    ['meta', null, null, 'No newline at end of file'],
  ]);
  assert.deepEqual(lines.map(noteAnchor), [null, { line: 3, side: 'new' }, { line: 4, side: 'old' }, { line: 4, side: 'new' }, null]);
});

test('renames are described and a second file section does not leak its header into the hunk', () => {
  const lines = parseUnifiedDiff('diff --git a/a b/b\nsimilarity index 100%\nrename from a\nrename to b\ndiff --git a/c b/c\n--- a/c\n+++ b/c\n@@ -0,0 +1 @@\n+x\n');
  assert.deepEqual(lines.map((line) => line.kind), ['meta', 'meta', 'meta', 'hunk', 'add']);
  assert.deepEqual(parseUnifiedDiff(''), []);
});
