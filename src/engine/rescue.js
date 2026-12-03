import { canBlock, createGraph, findCycles, reach } from './graph.js';

const DAY = 86_400_000;

function score(issue, upstream, descendants, now) {
  const due = Date.parse(issue.dueDate);
  const updated = Date.parse(issue.updated);
  const knownDue = Number.isFinite(due);
  const knownAge = Number.isFinite(updated);
  const today = Math.floor(now / DAY);
  return [
    { name: 'Upstream dependency', points: upstream.length ? 40 : 0, max: 40 },
    { name: 'Downstream reach', points: Math.min(descendants.length * 6, 30), max: 30 },
    { name: 'Due within 2 days', points: knownDue && Math.floor(due / DAY) <= today + 2 ? 20 : 0, max: 20, unknown: !knownDue },
    { name: 'Unchanged for 3 days', points: knownAge && now - updated >= 3 * DAY ? 10 : 0, max: 10, unknown: !knownAge },
  ];
}

export function analyzeSnapshot(snapshot) {
  const graph = createGraph(snapshot.issues, snapshot.edges);
  const now = Date.parse(snapshot.capturedAt);
  const cycles = findCycles(graph);
  const cycleKeys = new Set(cycles.flat());
  const open = snapshot.issues.filter(canBlock);
  const risks = open.map(issue => {
    const upstream = [...graph.incoming.get(issue.key)].filter(key => canBlock(graph.byKey.get(key))).sort();
    const downstream = [...reach(graph, issue.key)].filter(([key]) => graph.byKey.get(key).inSprint);
    const factors = score(issue, upstream, downstream, now);
    return {
      issue, upstream, downstream, factors,
      score: factors.reduce((sum, factor) => sum + factor.points, 0),
      root: upstream.length === 0,
      inCycle: cycleKeys.has(issue.key),
    };
  });
  const ranked = risks.filter(risk => risk.downstream.length).sort((a, b) =>
    Number(b.root) - Number(a.root)
    || b.downstream.length - a.downstream.length
    || b.score - a.score
    || a.issue.key.localeCompare(b.issue.key, undefined, { numeric: true }));
  return {
    graph, cycles, risks, ranked,
    sprintIssues: snapshot.issues.filter(issue => issue.inSprint),
    openCount: open.filter(issue => issue.inSprint).length,
    unknownCount: snapshot.issues.filter(issue => issue.state === 'unknown').length,
  };
}

export function simulate(analysis, selectedKeys = []) {
  const selected = new Set(selectedKeys.filter(key => analysis.graph.byKey.get(key)?.state === 'open'));
  const blocked = analysis.risks.filter(risk => risk.issue.inSprint && risk.upstream.length);
  const after = blocked.filter(risk => !selected.has(risk.issue.key) && risk.upstream.some(key => !selected.has(key)));
  const unlocked = blocked.filter(risk => !selected.has(risk.issue.key) && risk.upstream.every(key => selected.has(key)));
  return {
    selected: [...selected], before: blocked.length, after: after.length,
    unlocked: unlocked.map(risk => risk.issue),
    stillBlocked: after.map(risk => ({ issue: risk.issue, blockers: risk.upstream.filter(key => !selected.has(key)) })),
    resolved: blocked.filter(risk => selected.has(risk.issue.key)).map(risk => risk.issue),
  };
}

export function draftRecovery(sprint, analysis, scenario, target) {
  const scope = new Set([target, ...reach(analysis.graph, target).keys()]);
  const still = scenario.stillBlocked.filter(({ issue }) => scope.has(issue.key));
  const list = (items, limit = 15) => {
    if (!items.length) return 'none';
    const reference = items.slice(0, limit).join(', ');
    return items.length > limit ? `${reference} (+${items.length - limit} more)` : reference;
  };
  return [
    `SprintGuard recovery plan for ${sprint}`,
    `Proposed resolution: ${list(scenario.selected)}.`,
    `In-sprint issues with open blockers: ${scenario.before} → ${scenario.after} if the proposed issues are resolved.`,
    `Issues that could clear their known blockers: ${list(scenario.unlocked.map(issue => issue.key))}.`,
    `In this dependency chain, still blocked: ${list(still.map(({ issue, blockers }) => `${issue.key} (by ${list(blockers, 4)})`), 8)}.`,
    'Next step: Confirm ownership and an ETA for the proposed resolution, then refresh the sprint after updating Jira.',
  ].join('\n');
}
