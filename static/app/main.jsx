import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Activity, ArrowRight, ArrowUpRight, CalendarDays, Check, ChevronDown,
  CircleHelp, CircleCheck, Clock3, FlaskConical, FolderKanban, GitBranch, Layers3,
  Link2, ListChecks, LockKeyholeOpen, MessageSquareText, RefreshCw, RotateCcw,
  ShieldAlert, TriangleAlert, X,
} from 'lucide-react';
import { analyzeSnapshot, draftRecovery, simulate } from '../../src/engine/rescue.js';
import { context, dataSource, inJira } from './data.js';
import { DependencyMap, IssueLink } from './DependencyMap.jsx';
import './styles.css';

function useLoad(key, load) {
  const [state, setState] = useState({});
  useEffect(() => {
    if (key == null) return;
    let current = true;
    load().then(
      data => { if (current) setState({ key, data }); },
      error => { if (current) setState({ key, error: error.message }); },
    );
    return () => { current = false; };
  }, [key, load]);
  return key != null && state.key === key ? state : { loading: key != null };
}

function Select({ icon: Icon, label, value, onChange, children, disabled }) {
  return <div className="select-wrap"><Icon size={17} aria-hidden="true"/>
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)} disabled={disabled}>{children}</select>
    <ChevronDown className="select-chevron" size={15} aria-hidden="true"/></div>;
}

function ErrorState({ message, retry, action }) {
  return <div className="panel state" role="alert"><span className="icon-box amber"><TriangleAlert size={21}/></span>
    <h2>Jira data is unavailable</h2><p>{message}</p>
    <div className="state-actions"><button className="button secondary" onClick={retry}><RefreshCw size={16}/> Try again</button>{action}</div>
  </div>;
}

function Stat({ icon: Icon, label, value, color, detail }) {
  return <div className="panel stat"><span className={'icon-box ' + color}><Icon size={20}/></span>
    <div className="stat-content"><p>{label}</p><strong>{value}</strong><span>{detail}</span></div>
  </div>;
}

function Blockers({ ranked, focus, onFocus }) {
  const [expanded, setExpanded] = useState(false);
  return <section className="panel blockers" aria-labelledby="blocker-title">
    <header className="panel-header"><div><h2 id="blocker-title">Blocker ranking</h2><p>Root blockers first, then by reach.</p></div></header>
    <div className="rank-list">
      {!ranked.length && <p className="no-ranking"><CircleCheck size={18}/> No open blockers found.</p>}
      {(expanded ? ranked : ranked.slice(0, 5)).map(({ issue, downstream, root, inCycle }) =>
        <button key={issue.key} className="blocker-row" aria-pressed={focus === issue.key} onClick={() => onFocus(issue.key)}>
          <span className="blocker-content">
            <span className="blocker-id">{issue.key}
              <span className={'pill ' + (inCycle ? 'warn' : root ? 'violet' : 'neutral')}>{inCycle ? 'Cycle' : root ? 'Root' : 'Downstream'}</span>
              {!issue.inSprint && <span className="pill neutral">Outside</span>}
            </span>
            <strong>{issue.summary}</strong>
            <span className="blocker-reach"><GitBranch size={13}/> {downstream.length} downstream {downstream.length === 1 ? 'issue' : 'issues'}</span>
          </span>
          <ArrowRight className="rank-arrow" size={15}/>
        </button>)}
    </div>
    {ranked.length > 5 && <button className="text-button rank-more" onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Show fewer blockers' : `View all ${ranked.length} blockers`} <ChevronDown size={14}/></button>}
  </section>;
}

function RecoveryDialog({ sample, draft, target, onClose, onPost }) {
  const dialog = useRef(null);
  const posting = useRef(false);
  const [text, setText] = useState(draft);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);

  async function post(event) {
    event.preventDefault();
    if (posting.current || !text.trim()) return;
    posting.current = true;
    setSending(true);
    setError('');
    try {
      await onPost(target, text.trim());
    } catch (error) {
      setError(error.message);
      posting.current = false;
      setSending(false);
    }
  }

  return <dialog ref={dialog} className="recovery-dialog" aria-labelledby="recovery-title" onCancel={event => {
    event.preventDefault();
    if (!posting.current) onClose();
  }}>
    <form onSubmit={post}>
      <div className="dialog-title"><span className="icon-box purple"><MessageSquareText size={20}/></span>
        <button type="button" className="icon-button" onClick={onClose} disabled={sending} aria-label="Close preview"><X size={19}/></button></div>
      <h2 id="recovery-title">Review recovery comment</h2>
      <p>{sample ? 'Practice mode. This comment stays in the sample workflow.' : `Post this comment on ${target} as your Jira user.`}</p>
      <label htmlFor="comment-text">Comment for {target}</label>
      <textarea id="comment-text" value={text} onChange={event => setText(event.target.value)} rows={10} maxLength={12000} disabled={sending} autoFocus required/>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={onClose} disabled={sending}>Cancel</button>
        <button className="button primary" type="submit" disabled={sending || !text.trim()}>
          {sending ? 'Posting…' : sample ? 'Confirm sample comment' : 'Confirm and post to Jira'}
        </button>
      </div>
    </form>
  </dialog>;
}

function Simulator({ ranked, focus, scenario, toggle, reset, preview, posted, siteUrl, sample }) {
  const hasScenario = scenario.selected.length > 0;
  const focusedSelected = scenario.selected.includes(focus);
  const example = scenario.stillBlocked.find(({ issue }) => ranked.find(risk => risk.issue.key === focus)?.downstream.some(([key]) => key === issue.key));
  return <section className="panel simulator" aria-labelledby="sim-title">
    <header className="panel-header simulator-heading">
      <span className="icon-box purple"><FlaskConical size={19}/></span>
      <div><h2 id="sim-title">Rescue simulator</h2><p>Preview a blocker resolution.</p></div>
    </header>
    <div className="sim-content">
      {focus && <label className={'sim-toggle' + (focusedSelected ? ' selected' : '')}>
        <input type="checkbox" checked={focusedSelected} onChange={() => toggle(focus)}/>
        <span><strong>Resolve {focus}</strong><small>Assume this issue is resolved</small></span>
      </label>}
      <div className="sim-comparison" aria-live="polite">
        <div><span>Blocked now</span><strong>{scenario.before}</strong></div>
        <ArrowRight size={18}/>
        <div><span>After resolution</span><strong className={hasScenario ? 'sim-after' : ''}>{hasScenario ? scenario.after : '—'}</strong></div>
      </div>
      {hasScenario ? <>
        <div className="selection-list" aria-label="Resolution assumptions">{scenario.selected.map(key =>
          <button key={key} onClick={() => toggle(key)} className="chip-button" aria-label={`Remove ${key} assumption`}>{key}<X size={13}/></button>)}</div>
        <div className="outcome" aria-live="polite">
          <LockKeyholeOpen size={18}/><div><strong>{scenario.unlocked.length} {scenario.unlocked.length === 1 ? 'issue' : 'issues'} could unblock</strong>
            <p>{scenario.unlocked.length ? scenario.unlocked.map(issue => issue.key).join(', ') : 'All affected work still has an open dependency or is in the resolution plan.'}</p>
          </div></div>
        {scenario.resolved.length > 0 && <p className="remaining">{scenario.resolved.length} previously blocked {scenario.resolved.length === 1 ? 'issue is' : 'issues are'} assumed resolved in this plan.</p>}
        {example && <p className="remaining"><strong>{example.issue.key}</strong> stays blocked by {example.blockers.join(', ')}.</p>}
        <details className="remaining-list"><summary>Inspect {scenario.after} still blocked</summary>
          {scenario.stillBlocked.length ? <ul>{scenario.stillBlocked.map(({ issue, blockers }) =>
            <li key={issue.key}><strong>{issue.key}</strong> · {blockers.join(', ')}</li>)}</ul> : <p>No known blocked issues remain.</p>}
        </details>
      </> : <p className="sim-hint">{focus ? 'Select a resolution above to see which issues could clear their known blockers.' : 'Select a sprint with open dependency links to build a resolution plan.'}</p>}
      <div className="sim-actions">
        <button className="button primary full" onClick={preview} disabled={!hasScenario}>
          <MessageSquareText size={16}/> Preview recovery comment
        </button>
        {hasScenario && <button className="text-button reset" onClick={reset}><RotateCcw size={14}/> Reset simulation</button>}
      </div>
      {posted && <div className="posted" role="status"><CircleCheck size={17}/><div>
        <strong>{sample ? 'Sample comment confirmed' : 'Comment posted'}</strong>
        {sample ? <p>Jira data is unchanged.</p> : <p><IssueLink siteUrl={siteUrl} issueKey={posted.issueKey} commentId={posted.id}>View Jira comment</IssueLink></p>}
      </div></div>}
    </div>
  </section>;
}

function SprintAnalysis({ snapshot, sprint, siteUrl, sample, source }) {
  const analysis = useMemo(() => analyzeSnapshot(snapshot), [snapshot]);
  const defaultFocus = analysis.ranked[0]?.issue.key;
  const [focus, setFocus] = useState(defaultFocus);
  const [inspected, setInspected] = useState(defaultFocus);
  const [view, setView] = useState('graph');
  const [selected, setSelected] = useState([]);
  const [draft, setDraft] = useState(null);
  const [posted, setPosted] = useState(null);
  const scenario = useMemo(() => simulate(analysis, selected), [analysis, selected]);
  const rootCount = analysis.ranked.filter(risk => risk.root).length;
  const coverage = snapshot.coverage;
  const uncertain = coverage.unavailable || coverage.truncated || analysis.unknownCount;
  function toggle(key) {
    setSelected(keys => keys.includes(key) ? keys.filter(item => item !== key) : [...keys, key]);
  }
  function preview() {
    const target = scenario.selected.includes(focus) ? focus : scenario.selected[0];
    setDraft({ target, text: draftRecovery(sprint.name, analysis, scenario, target) });
  }
  async function post(target, text) {
    setPosted(await source.comment(target, text));
    setDraft(null);
  }

  return <>
    <div className="status-row"><h2>Sprint overview</h2><span><Clock3 size={14}/> Last refreshed <time dateTime={snapshot.capturedAt}>
      {new Date(snapshot.capturedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}
    </time></span></div>
    <div className="stats-grid">
      <Stat icon={Layers3} color="blue" label="Sprint issues" value={analysis.sprintIssues.length} detail={`${analysis.openCount} open`}/>
      <Stat icon={ShieldAlert} color="amber" label="Blocked issues" value={scenario.before} detail="With a known open blocker"/>
      <Stat icon={GitBranch} color="purple" label="Root blockers" value={rootCount} detail="No known open predecessors"/>
      <Stat icon={Link2} color={analysis.cycles.length ? 'rose' : 'green'} label="Dependency cycles" value={analysis.cycles.length} detail={analysis.cycles.length ? 'Review circular links' : 'No circular links detected'}/>
    </div>
    {uncertain > 0 && <div className="coverage" role="status"><TriangleAlert size={17}/>
      <span>Partial dependency evidence. {[
        coverage.truncated && 'This sprint exceeds the 500-issue analysis limit.',
        coverage.unavailable && `${coverage.unavailable} linked issues or links could not be verified.`,
        analysis.unknownCount && `${analysis.unknownCount} issue statuses are unknown.`,
      ].filter(Boolean).join(' ')} Impact figures reflect known open dependencies.</span></div>}
    {!analysis.sprintIssues.length && <div className="panel state"><span className="icon-box blue"><ListChecks size={21}/></span>
      <h2>No visible issues in this sprint</h2><p>Add sprint issues in Jira or choose another sprint, then refresh.</p></div>}
    {analysis.sprintIssues.length > 0 && <div className="work-grid">
      <Blockers ranked={analysis.ranked} focus={focus} onFocus={key => { setFocus(key); setInspected(key); }}/>
      <DependencyMap analysis={analysis} focus={focus} inspected={inspected} onInspect={setInspected} view={view} onView={setView} scenario={scenario} siteUrl={siteUrl}/>
      <Simulator ranked={analysis.ranked} focus={focus} scenario={scenario} toggle={toggle}
        reset={() => { setSelected([]); setPosted(null); }} preview={preview} posted={posted} siteUrl={siteUrl} sample={sample}/>
    </div>}
    {draft && <RecoveryDialog sample={sample} target={draft.target} draft={draft.text} onClose={() => setDraft(null)} onPost={post}/>}
  </>;
}

function Workspace({ sample, toSample, jiraContext }) {
  const source = useMemo(() => dataSource(sample), [sample]);
  const [projectId, setProject] = useState('');
  const [sprintId, setSprint] = useState('');
  const [revision, setRevision] = useState(0);
  const projects = useLoad(revision, source.projects);
  const projectOptions = projects.data?.items ?? [];
  const project = projectOptions.find(item => item.id === projectId)
    ?? projectOptions.find(item => item.id === String(jiraContext.extension?.project?.id)) ?? projectOptions[0];
  const loadSprints = React.useCallback(() => source.sprints(project?.id), [project?.id, source]);
  const sprints = useLoad(project ? project.id + ':' + revision : null, loadSprints);
  const sprintOptions = sprints.data?.items ?? [];
  const sprint = sprintOptions.find(item => item.id === sprintId) ?? sprintOptions[0];
  const loadSnapshot = React.useCallback(() => source.snapshot(sprint?.id), [sprint?.id, source]);
  const snapshot = useLoad(sprint ? sprint.id + ':' + revision : null, loadSnapshot);
  const busy = projects.loading || sprints.loading || snapshot.loading;
  const error = projects.error || sprints.error || snapshot.error;
  const refresh = () => setRevision(count => count + 1);
  return <main className="workspace" id="main-content">
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero-grid" aria-hidden="true"/>
      <div className="hero-content"><span className="hero-label"><Activity size={15}/> SPRINT TRIAGE</span>
        <h1 id="hero-title">Sprint rescue</h1>
        <p>Find the blocker that matters. See what resolving it could unlock.</p>
      </div>
      <div className="hero-art" aria-hidden="true">
        <svg width="280" height="120" viewBox="0 0 280 120">
          <path d="M42 61h56c25 0 20-39 49-39h78M42 61h131m-75 0c25 0 20 39 49 39h78" fill="none" stroke="#8274f6" strokeWidth="1.5" strokeOpacity=".6"/>
          <circle cx="43" cy="61" r="25" fill="none" stroke="#9b88ff" strokeOpacity=".21"/>
          <circle cx="43" cy="61" r="16" fill="#6f53f5"/><path d="m44 52-6 10h5l-1 8 7-11h-5Z" fill="#fff"/>
          {[['225','22'],['173','61'],['225','100']].map(([x,y]) => <g key={y}><circle cx={x} cy={y} r="11" fill="#423282" stroke="#9f87ff"/><circle cx={x} cy={y} r="3" fill="#c4b6ff"/></g>)}
          <circle cx="99" cy="61" r="3" fill="#ad9bff"/>
        </svg>
      </div>
    </section>
    <div className="toolbar" aria-label="Sprint selection">
      <div className="filters">
        <Select icon={FolderKanban} label="Jira project" value={project?.id ?? ''} disabled={!projectOptions.length}
          onChange={id => { setProject(id); setSprint(''); }}>
          {!projectOptions.length && <option value="">{projects.loading ? 'Loading projects…' : 'No software projects'}</option>}
          {projectOptions.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </Select>
        <Select icon={CalendarDays} label="Sprint" value={sprint?.id ?? ''} disabled={!sprintOptions.length} onChange={setSprint}>
          {!sprintOptions.length && <option value="">{sprints.loading ? 'Loading sprints…' : 'No active or future sprints'}</option>}
          {sprintOptions.map(item => <option key={item.id} value={item.id}>{item.name}{item.board && !sample ? ` · ${item.board}` : ''}</option>)}
        </Select>
        {sprint && <span className={'pill sprint-state ' + (sprint.state === 'active' ? 'success' : 'neutral')}><i/>{sprint.state === 'active' ? 'Active sprint' : 'Future sprint'}</span>}
      </div>
      <button className="button secondary refresh" onClick={refresh} disabled={busy}><RefreshCw size={16} className={busy ? 'spin' : ''}/> Refresh</button>
    </div>
    {(projects.data?.truncated || sprints.data?.truncated || sprints.data?.skippedBoards > 0) &&
      <div className="coverage" role="status"><TriangleAlert size={16}/> Some projects, boards or sprints could not be listed within the access or loading limits.</div>}
    {error ? <ErrorState message={error} retry={refresh} action={!sample && <button className="button secondary" onClick={toSample}>Open sample workspace</button>}/>
      : busy ? <div className="panel state" role="status"><RefreshCw className="spin" size={25}/><h2>Reading {sample ? 'sample data' : 'Jira'}</h2><p>Building the sprint dependency graph.</p></div>
      : snapshot.data ? <SprintAnalysis key={project.id + ':' + sprint.id + ':' + revision} snapshot={snapshot.data}
        sprint={sprint} sample={sample} siteUrl={sample ? null : jiraContext.siteUrl} source={source}/>
      : <div className="panel state"><span className="icon-box blue"><CalendarDays size={21}/></span>
        <h2>{project ? 'No active or future sprints' : 'No visible software projects'}</h2>
        <p>{project ? 'Create a sprint on a Scrum board in Jira, or choose another project.' : 'Open a Jira Software project that you can browse.'}</p>
        {!sample && <button className="button secondary" onClick={toSample}><FlaskConical size={16}/> Explore sample workspace</button>}
      </div>}
    <footer><ShieldAlert size={14}/> {sample ? 'Synthetic workspace' : 'Jira issue links'}<span>·</span> Simulations use current evidence and leave issue status unchanged.</footer>
  </main>;
}

function App() {
  const [sample, setSample] = useState(!inJira);
  const [jiraContext, setContext] = useState(inJira ? null : {});
  useEffect(() => {
    let current = true;
    context().then(
      value => { if (current) setContext(value); },
      () => { if (current) setContext({}); },
    );
    return () => { current = false; };
  }, []);
  return <>
    <a className="skip-link" href="#main-content">Skip to sprint rescue</a>
    <header className="app-header"><div className="topbar">
      <div className="brand"><img src="./icon.svg" width="37" height="37" alt=""/><span>SprintGuard</span></div>
      <div className="topbar-right">
        <span className={'mode-label ' + (sample ? 'sample' : 'live')}><i/>{sample ? 'Sample workspace' : 'Live Jira'}</span>
        {inJira && <button className="button secondary mode-toggle" onClick={() => setSample(!sample)}>
          {sample ? <ArrowUpRight size={15}/> : <FlaskConical size={15}/>} {sample ? 'Return to live Jira' : 'Try sample data'}
        </button>}
        <details className="help"><summary aria-label="About SprintGuard"><CircleHelp size={19}/></summary>
          <div><h2>Reading the evidence</h2><p>Arrows point from blockers to the issues they block. Rankings count unique downstream open sprint issues.</p>
          <p>Simulations remove the selected issue gates. Other open blockers remain in force.</p></div>
        </details>
      </div>
    </div></header>
    {sample || jiraContext ? <Workspace key={String(sample)} sample={sample} toSample={() => setSample(true)} jiraContext={jiraContext ?? {}}/>
      : <main id="main-content" className="workspace"><div className="panel state" role="status">
        <RefreshCw className="spin" size={25}/><h1>Connecting to Jira</h1>
      </div></main>}
  </>;
}

createRoot(document.getElementById('root')).render(<App/>);
