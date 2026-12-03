export function createGraph(issues, links) {
  const byKey = new Map(issues.map(issue => [issue.key, issue]));
  const outgoing = new Map(issues.map(issue => [issue.key, new Set()]));
  const incoming = new Map(issues.map(issue => [issue.key, new Set()]));
  const edges = [];
  for (const { from, to } of links) {
    if (!byKey.has(from) || !byKey.has(to) || outgoing.get(from).has(to)) continue;
    outgoing.get(from).add(to);
    incoming.get(to).add(from);
    edges.push({ from, to });
  }
  return { byKey, outgoing, incoming, edges };
}

export function canBlock(issue) {
  return issue.state === 'open';
}

export function reach(graph, start, direction = 'outgoing') {
  const distances = new Map([[start, 0]]);
  const queue = [start];
  for (const key of queue) {
    for (const next of graph[direction].get(key) ?? []) {
      if (distances.has(next) || !canBlock(graph.byKey.get(next))) continue;
      distances.set(next, distances.get(key) + 1);
      queue.push(next);
    }
  }
  distances.delete(start);
  return distances;
}

// Tarjan SCCs identify distinct cycles, including a self-link.
export function findCycles(graph) {
  const index = new Map();
  const low = new Map();
  const stack = [];
  const active = new Set();
  const cycles = [];

  function visit(key) {
    index.set(key, index.size);
    low.set(key, index.get(key));
    stack.push(key);
    active.add(key);

    for (const next of graph.outgoing.get(key)) {
      if (!canBlock(graph.byKey.get(next))) continue;
      if (!index.has(next)) {
        visit(next);
        low.set(key, Math.min(low.get(key), low.get(next)));
      } else if (active.has(next)) {
        low.set(key, Math.min(low.get(key), index.get(next)));
      }
    }
    if (low.get(key) !== index.get(key)) return;
    const group = [];
    let next;
    do {
      next = stack.pop();
      active.delete(next);
      group.push(next);
    } while (next !== key);
    if (group.length > 1 || graph.outgoing.get(key).has(key)) cycles.push(group.sort());
  }

  for (const issue of graph.byKey.values()) {
    if (canBlock(issue) && !index.has(issue.key)) visit(issue.key);
  }
  return cycles;
}
