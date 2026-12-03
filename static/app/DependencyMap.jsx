import React from 'react';
import { ArrowRight, ExternalLink, GitFork, LockKeyholeOpen, Network, Table2, TriangleAlert } from 'lucide-react';
import { reach } from '../../src/engine/graph.js';
import { issueUrl, openIssue } from './data.js';

const CARD_W = 144;
const CARD_H = 59;
const X_STEP = 192;
const Y_STEP = 88;

function chain(analysis, focus) {
  const { graph } = analysis;
  const downstream = reach(graph, focus);
  const upstream = reach(graph, focus, 'incoming');
  const keySet = new Set([focus, ...downstream.keys(), ...upstream.keys()]);
  for (const target of downstream.keys()) {
    for (const blocker of graph.incoming.get(target)) {
      if (graph.byKey.get(blocker).state === 'open') keySet.add(blocker);
    }
  }
  const edges = graph.edges.filter(({ from, to }) => keySet.has(from) && keySet.has(to));
  return { keys: [...keySet], edges, downstream, upstream };
}

function positionsFor({ keys, edges, downstream, upstream }, focus) {
  const preferred = [focus, ...[...keys].filter(key => key !== focus)];
  const display = new Set(preferred.slice(0, 16));
  const counts = new Map();
  const positions = new Map();
  for (const key of display) {
    let depth = key === focus ? 0 : (downstream.get(key) ?? -Math.min(upstream.get(key) ?? 0, 1));
    if (depth > 0 && edges.some(edge => edge.to === key && downstream.has(edge.from) && downstream.get(edge.from) <= depth)) {
      depth++;
    }
    depth = Math.max(-1, Math.min(depth, 3));
    const row = counts.get(depth) ?? 0;
    counts.set(depth, row + 1);
    positions.set(key, { depth, row });
  }
  const left = Math.min(...counts.keys());
  const right = Math.max(...counts.keys());
  const rows = Math.max(...counts.values());
  for (const position of positions.values()) {
    position.x = 20 + (position.depth - left) * X_STEP;
    position.y = 24 + position.row * Y_STEP + (rows - counts.get(position.depth)) * Y_STEP / 2;
  }
  return { positions, width: Math.max(530, 40 + (right - left) * X_STEP + CARD_W), height: Math.max(245, 48 + (rows - 1) * Y_STEP + CARD_H) };
}

function connector(start, end, self, positions, offset) {
  if (self) {
    return `M ${start.x + CARD_W - 12} ${start.y + 10} c 44 -36 44 64 0 36`;
  }
  const forward = end.x > start.x;
  const x1 = start.x + CARD_W, y1 = start.y + CARD_H / 2;
  const x2 = forward ? end.x : end.x + CARD_W + 2;
  const y2 = end.y + CARD_H / 2 + offset;
  if (end.depth - start.depth > 1) {
    const middle = [...positions.values()].filter(node => node.depth > start.depth && node.depth < end.depth);
    const candidates = middle.flatMap(node => [node.y - 8, node.y + CARD_H + 8]);
    const corridor = candidates.filter(y => middle.every(node => y <= node.y - 7 || y >= node.y + CARD_H + 7))
      .sort((a, b) => Math.abs(a - y2) - Math.abs(b - y2))[0];
    if (corridor != null) {
      return `M ${x1} ${y1} C ${x1 + 15} ${y1}, ${x1 + 15} ${corridor}, ${x1 + 30} ${corridor} L ${x2 - 30} ${corridor} C ${x2 - 15} ${corridor}, ${x2 - 15} ${y2}, ${x2} ${y2}`;
    }
  }
  const bend = forward ? (x2 - x1) * .48 : 32;
  return `M ${x1} ${y1} C ${x1 + bend} ${y1}, ${forward ? x2 - bend : x2 + bend} ${y2}, ${x2} ${y2}`;
}

function Graph({ info, analysis, focus, inspected, onInspect, scenario }) {
  const { positions, width, height } = positionsFor(info, focus);
  const unlocked = new Set(scenario.unlocked.map(issue => issue.key));
  const selected = new Set(scenario.selected);
  const visibleEdges = info.edges.filter(({ from, to }) => positions.has(from) && positions.has(to));
  const incoming = Map.groupBy(visibleEdges, edge => edge.to);
  return <div className="graph-scroll" tabIndex={0} aria-label="Scrollable dependency map">
    <div className="graph-stage" style={{ width, height }}>
      <svg width={width} height={height} className="connections" aria-hidden="true">
        <defs>
          <marker id="arrow" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="#8e82d9" /></marker>
          <marker id="arrow-muted" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L8 4L0 8Z" fill="#aaa8bb" /></marker>
        </defs>
        {visibleEdges.map(edge => {
          const { from, to } = edge;
          const start = positions.get(from), end = positions.get(to);
          const peers = incoming.get(to);
          const offset = (peers.indexOf(edge) - (peers.length - 1) / 2) * Math.min(12, 36 / peers.length);
          const muted = selected.has(from) || selected.has(to) || !analysis.graph.byKey.get(from).inSprint;
          return <path key={from + ':' + to} d={connector(start, end, from === to, positions, offset)} fill="none"
            stroke={muted ? '#aaa8bb' : '#8e82d9'} strokeWidth="1.5" strokeDasharray={muted ? '5 4' : undefined}
            markerEnd={muted ? 'url(#arrow-muted)' : 'url(#arrow)'} />;
        })}
      </svg>
      {[...positions].map(([key, position]) => {
        const issue = analysis.graph.byKey.get(key);
        const variant = selected.has(key) ? 'assumed' : unlocked.has(key) ? 'unlocked' : key === focus ? 'focus' : !issue.inSprint ? 'external' : 'default';
        return <button key={key} className={'map-node ' + variant} style={{ left: position.x, top: position.y }}
          aria-pressed={inspected === key} onClick={() => onInspect(key)} title={issue.summary}>
          <span className="map-key"><span className="node-symbol">{variant === 'unlocked' ? <LockKeyholeOpen size={12}/> : <GitFork size={12}/>}</span>{key}
            {!issue.inSprint && <span className="outside">Outside</span>}
          </span>
          <span className="map-summary">{issue.summary}</span>
        </button>;
      })}
    </div>
    {info.keys.length > positions.size && <p className="map-limit">Showing {positions.size} of {info.keys.length} issues. Open the table for all links.</p>}
  </div>;
}

export function IssueLink({ issueKey, siteUrl, commentId, children }) {
  const url = issueUrl(siteUrl, issueKey, commentId);
  if (!url) return <span className="issue-key">{children ?? issueKey}</span>;
  return <a className="issue-key issue-link" href={url} target="_blank" rel="noreferrer" onClick={event => openIssue(event, url)}>
    {children ?? issueKey}<ExternalLink size={12} aria-label="opens in a new tab"/>
  </a>;
}

export function DependencyMap({ analysis, focus, inspected, onInspect, view, onView, scenario, siteUrl }) {
  const info = focus ? chain(analysis, focus) : null;
  const issue = analysis.graph.byKey.get(inspected);
  const risk = analysis.risks.find(item => item.issue.key === inspected);
  return <section className="panel map-panel" aria-labelledby="map-title">
    <header className="panel-header map-header">
      <div><h2 id="map-title">Dependency map</h2><p>Trace which issues are holding up work.</p></div>
      <div className="segmented" aria-label="Dependency view">
        <button type="button" aria-pressed={view === 'graph'} onClick={() => onView('graph')}><Network size={15}/> Graph</button>
        <button type="button" aria-pressed={view === 'table'} onClick={() => onView('table')}><Table2 size={15}/> Table</button>
      </div>
    </header>
    {!info && <div className="map-empty"><span className="icon-box green"><Network size={21}/></span><h3>No active dependency chains</h3><p>Jira shows no visible open issue blocking work in this sprint.</p></div>}
    {info && (view === 'graph'
      ? <Graph info={info} analysis={analysis} focus={focus} inspected={inspected} onInspect={onInspect} scenario={scenario}/>
      : <div className="table-scroll"><table>
        <caption className="sr-only">Directed dependency links in the selected chain</caption>
        <thead><tr><th scope="col">Blocker</th><th scope="col">Blocks</th><th scope="col">Evidence</th></tr></thead>
        <tbody>{info.edges.map(({ from, to }) => <tr key={from + ':' + to}>
          <td><button className="table-issue" onClick={() => onInspect(from)}>{from}</button></td>
          <td><button className="table-issue" onClick={() => onInspect(to)}>{to}</button></td>
          <td>{!analysis.graph.byKey.get(from).inSprint ? 'Outside sprint' : 'Open dependency'}
            {scenario.selected.includes(from) ? ' · assumed resolved' : ''}</td>
        </tr>)}</tbody>
      </table></div>)}
    {info && view === 'graph' && <div className="legend">
      <span><i className="legend-square purple"/>Selected chain</span>
      <span><i className="legend-square dashed"/>Outside sprint</span>
      <span><i className="legend-square mint"/>Could unblock</span>
      <span className="legend-direction"><ArrowRight size={14}/> Blocks</span>
    </div>}
    {issue && <div className="issue-inspector" aria-live="polite">
      <div className="inspector-heading"><div><IssueLink issueKey={issue.key} siteUrl={siteUrl}/><h3>{issue.summary}</h3></div><span className="pill neutral">{issue.status}</span></div>
      <div className="issue-meta"><span>{issue.inSprint ? 'In sprint' : 'Outside sprint'}</span>
        <span>Due {issue.dueDate ?? 'unknown'}</span>
        <span>Estimate {issue.estimateSeconds == null ? 'unknown' : `${Number((issue.estimateSeconds / 3600).toFixed(1))}h`}</span>
      </div>
      {risk && <p className="issue-evidence">{risk.upstream.length ? `Open blockers: ${risk.upstream.join(', ')}.` : 'No known open upstream blockers.'}
        {risk.downstream.length > 0 && ` Reaches ${risk.downstream.length} open sprint ${risk.downstream.length === 1 ? 'issue' : 'issues'}.`}</p>}
      {risk && <details className="risk-detail">
        <summary>Risk factors <span>{risk.score}/100</span></summary>
        <dl>{risk.factors.map(factor => <div key={factor.name}><dt>{factor.name}</dt><dd>{factor.unknown ? 'Unknown' : `+${factor.points} / ${factor.max}`}</dd></div>)}</dl>
        <p>Heuristic score based on current issue evidence.</p>
      </details>}
    </div>}
    {analysis.cycles.length > 0 && <details className="cycle-note"><summary><TriangleAlert size={15}/>
      {analysis.cycles.length} circular {analysis.cycles.length === 1 ? 'dependency' : 'dependencies'} detected
    </summary><ul>{analysis.cycles.map(group => <li key={group.join(',')}>{group.join(', ')}</li>)}</ul>
      <p>These issues have no reliable dependency order within the cycle.</p></details>}
  </section>;
}
