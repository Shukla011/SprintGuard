import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeSnapshot, draftRecovery, simulate } from '../src/engine/rescue.js';
import { sampleSnapshot } from '../src/fixtures/sample.js';

function makeAnalysis(edges, states = {}, external = []) {
  const keys = new Set(edges.flat());
  return analyzeSnapshot({
    capturedAt: '2026-12-04T14:00:00Z',
    issues: [...keys].map(key => ({ key, state: states[key] ?? 'open', inSprint: !external.includes(key) })),
    edges: edges.map(([from, to]) => ({ from, to })),
  });
}

test('ranks root blockers by unique unresolved sprint descendants across converging paths', () => {
  const analysis = makeAnalysis([['A','B'], ['B','C'], ['A','C'], ['A','C'], ['A','D'], ['D','E']], { D: 'done' });
  assert.deepEqual(analysis.ranked.map(risk => [risk.issue.key, risk.downstream.map(([key]) => key).sort()]), [
    ['A', ['B', 'C']], ['B', ['C']],
  ]);
  assert.equal(analysis.ranked[1].score, 46);
  assert.equal(analysis.ranked[0].factors[2].unknown, true);
});

test('resolving the root lifts only direct blockers and keeps alternate and downstream gates', () => {
  const analysis = makeAnalysis([['A','B'], ['A','C'], ['B','D'], ['X','C']], {}, ['X']);
  const result = simulate(analysis, ['A']);
  assert.deepEqual([result.before, result.after], [3, 2]);
  assert.deepEqual(result.unlocked.map(issue => issue.key), ['B']);
  assert.deepEqual(result.stillBlocked.map(item => item.blockers), [['X'], ['B']]);
  assert.equal(simulate(analysis, ['A', 'X']).after, 1);
  assert.equal(simulate(analysis).before, 3);
});

test('distinct cycles and self-links are reported without self-counting downstream impact', () => {
  const analysis = makeAnalysis([['A','B'], ['B','A'], ['B','C'], ['X','X']]);
  assert.deepEqual(analysis.cycles, [['A','B'], ['X']]);
  assert.deepEqual(analysis.ranked[0].downstream.map(([key]) => key), ['B','C']);
  const result = simulate(analysis, ['A']);
  assert.deepEqual(result.unlocked.map(issue => issue.key), ['B']);
  assert.deepEqual(result.resolved.map(issue => issue.key), ['A']);
  assert.equal(simulate(analysis, ['X']).unlocked.length, 0);
});

test('done and unknown issues do not count as confirmed blockers', () => {
  const analysis = makeAnalysis([['A','B'], ['X','B']], { A: 'done', X: 'unknown' });
  assert.equal(analysis.unknownCount, 1);
  assert.equal(analysis.ranked.length, 0);
  assert.deepEqual(simulate(analysis, ['A', 'X', 'UNKNOWN']).selected, []);
});

test('release data demonstrates partial rescue and the healthy sprint has no blockers', () => {
  const release = analyzeSnapshot(sampleSnapshot('27', new Date('2026-12-04T15:00:00Z')));
  assert.equal(release.sprintIssues.length, 20);
  assert.equal(release.ranked[0].issue.key, 'ORB-101');
  assert.equal(release.ranked[0].score, 48);
  const result = simulate(release, ['ORB-101']);
  assert.deepEqual([result.before, result.after], [6, 4]);
  assert.deepEqual(result.unlocked.map(issue => issue.key), ['ORB-102','ORB-103']);
  assert.match(draftRecovery('Release', release, result, 'ORB-101'), /ORB-104 \(by ORB-102, SEC-201\)/);
  const quality = analyzeSnapshot(sampleSnapshot('28'));
  assert.equal(quality.sprintIssues.length, 20);
  assert.equal(simulate(quality).before, 0);
});
