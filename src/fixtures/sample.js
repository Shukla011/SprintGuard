export const sampleProject = { id: 'sample', key: 'ORB', name: 'Orbit Platform' };

export const sampleSprints = [
  { id: '27', name: 'Sprint 27 · Release readiness', state: 'active', board: 'Orbit Delivery' },
  { id: '28', name: 'Sprint 28 · Quality pass', state: 'future', board: 'Orbit Delivery' },
];

const release = [
  ['Resolve auth gateway migration', 'In Progress', -5, 1],
  ['Integrate checkout callback', 'To Do', -2, 2],
  ['Validate mobile sign-in', 'To Do', -1, 3],
  ['Run production smoke tests', 'To Do', -1, 4],
  ['Update release runbook', 'To Do', -4, 5],
  ['Validate rollback procedure', 'To Do', -3, 5],
  ['Reconcile contract fixtures', 'In Progress', -1],
  ['Sync integration mocks', 'In Progress', -1],
  ['Verify edge cache headers', 'Done', -1],
  ['Publish dashboard defaults', 'In Progress', -1],
  ['Check invoice number format', 'Done', -1],
  ['Document callback payload', 'Done', -1],
  ['Review tracing coverage', 'To Do', -1],
  ['Fix retry telemetry labels', 'In Progress', -1],
  ['Audit test accounts', 'Done', -1],
  ['Update rollout checklist', 'Done', -1],
  ['Review copy for error states', 'To Do', -1],
  ['Check translation coverage', 'To Do', -1],
  ['Confirm on-call handoff', 'Done', -1],
  ['Archive staging artifacts', 'To Do', -1],
];

const quality = [
  'Triage release feedback', 'Check empty state copy', 'Audit keyboard shortcuts', 'Retest session expiry',
  'Update QA checklist', 'Document sandbox reset', 'Review chart labels', 'Validate contrast tokens',
  'Verify upload limits', 'Tune integration retries', 'Review support macros', 'Clean temporary fixtures',
  'Update test matrix', 'Review API examples', 'Verify focus order', 'Validate notification preferences',
  'Prune unused feature flags', 'Confirm mobile spacing', 'Review breadcrumbs', 'Archive test runs',
].map((summary, index) => [summary, index < 4 ? 'Done' : 'To Do', -1]);

export const sampleEdges = [
  ['ORB-101', 'ORB-102'], ['ORB-101', 'ORB-103'], ['ORB-101', 'ORB-104'],
  ['ORB-102', 'ORB-104'], ['SEC-201', 'ORB-104'],
  ['ORB-105', 'ORB-106'], ['ORB-107', 'ORB-108'], ['ORB-108', 'ORB-107'],
  ['ORB-109', 'ORB-110'],
].map(([from, to]) => ({ from, to }));

export function sampleSnapshot(sprintId = '27', now = new Date()) {
  const releaseSprint = sprintId === '27';
  const offset = (days, dateOnly = false) => {
    const timestamp = new Date(now.getTime() + days * 86_400_000).toISOString();
    return dateOnly ? timestamp.slice(0, 10) : timestamp;
  };
  function issue(key, inSprint, [summary, status, updated, due]) {
    return {
      key, summary, status, state: status === 'Done' ? 'done' : 'open', inSprint,
      dueDate: due == null ? null : offset(due, true), updated: offset(updated),
      estimateSeconds: null,
    };
  }
  const issues = (releaseSprint ? release : quality).map((row, index) =>
    issue(`ORB-${index + (releaseSprint ? 101 : 121)}`, true, row));
  if (releaseSprint) issues.push(issue('SEC-201', false, ['Approve production security policy', 'In Progress', -2, 2]));
  return {
    issues, edges: releaseSprint ? sampleEdges : [], capturedAt: now.toISOString(),
    coverage: { unavailable: 0, truncated: false },
  };
}
