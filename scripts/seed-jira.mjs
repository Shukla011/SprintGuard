import { sampleSnapshot } from '../src/fixtures/sample.js';

const day = 86_400_000;
const now = new Date();
const release = sampleSnapshot('27', now);
const quality = sampleSnapshot('28', now);
const issues = [...release.issues, ...quality.issues];
const apply = process.argv.includes('--apply');

async function main() {
  if (process.argv.slice(2).some(arg => arg !== '--apply')) throw new Error('Usage: npm run seed:jira [-- --apply]');
  if (!apply) {
    console.log('Dry run. Two sprints (20 issues each), one outside blocker, and nine dependency links.');
    for (const issue of issues) console.log(`${issue.key}  ${issue.status.padEnd(12)} ${issue.summary}`);
    return;
  }

  const { JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN, JIRA_PROJECT, JIRA_EXTERNAL_PROJECT, JIRA_BOARD_ID } = process.env;
  if (![JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN, JIRA_PROJECT, JIRA_EXTERNAL_PROJECT, JIRA_BOARD_ID].every(Boolean)) {
    throw new Error('Set JIRA_SITE, JIRA_EMAIL, JIRA_API_TOKEN, JIRA_PROJECT, JIRA_EXTERNAL_PROJECT and JIRA_BOARD_ID.');
  }
  const site = new URL(JIRA_SITE);
  if (site.protocol !== 'https:' || !/^[a-z0-9-]+\.atlassian\.net$/.test(site.hostname) || site.port || site.username || site.password || site.pathname !== '/') {
    throw new Error('Use the HTTPS atlassian.net origin of your disposable Jira Cloud site.');
  }
  const projectKey = /^[A-Z][A-Z0-9_]{0,39}$/;
  if (!projectKey.test(JIRA_PROJECT) || !projectKey.test(JIRA_EXTERNAL_PROJECT) || JIRA_PROJECT === JIRA_EXTERNAL_PROJECT || !/^[1-9]\d{0,14}$/.test(JIRA_BOARD_ID)) {
    throw new Error('Use two distinct Jira project keys and one numeric Scrum board ID.');
  }

  const headers = {
    Authorization: 'Basic ' + Buffer.from(`${JIRA_EMAIL}:${JIRA_API_TOKEN}`).toString('base64'),
    Accept: 'application/json', 'Content-Type': 'application/json',
  };
  async function request(path, body, method = body == null ? 'GET' : 'POST') {
    const response = await fetch(new URL(path, site), {
      method, headers, body: body == null ? undefined : JSON.stringify(body),
      redirect: 'error', signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`${method} ${path} returned HTTP ${response.status}. ${(await response.text()).slice(0, 550)}`);
    if (response.headers.get('content-type')?.includes('application/json')) {
      const text = await response.text();
      return text ? JSON.parse(text) : null;
    }
    return null;
  }

  const [board, project, externalProject, linkTypes] = await Promise.all([
    request(`/rest/agile/1.0/board/${JIRA_BOARD_ID}`),
    request(`/rest/api/3/project/${JIRA_PROJECT}`),
    request(`/rest/api/3/project/${JIRA_EXTERNAL_PROJECT}`),
    request('/rest/api/3/issueLinkType'),
  ]);
  if (board.type !== 'scrum' || board.location?.projectKey !== JIRA_PROJECT) throw new Error('Use a Scrum board located in the target project.');
  const linkType = linkTypes.issueLinkTypes.find(type => type.outward.toLowerCase() === 'blocks' && type.inward.toLowerCase() === 'is blocked by');
  const task = project.issueTypes?.find(type => type.name === 'Task' && !type.subtask);
  const externalTask = externalProject.issueTypes?.find(type => type.name === 'Task' && !type.subtask);
  if (!task || !externalTask || !linkType) throw new Error('Both projects need the Task issue type, and the site needs the default Blocks link type.');

  const run = now.toISOString().replace(/[-:TZ.]/g, '').slice(0, 14);
  const label = 'sprintguard-demo-' + run;
  console.log(`Creating sample issues on ${site.hostname}, board ${board.name}. Run label: ${label}`);
  const keys = new Map();
  const done = [];
  for (const issue of issues) {
    const fields = {
      project: { id: issue.inSprint ? project.id : externalProject.id },
      issuetype: { id: issue.inSprint ? task.id : externalTask.id },
      summary: issue.summary,
      labels: [label],
    };
    // The due date field is optional on Jira create screens. Leave it unset for portability.
    const { key } = await request('/rest/api/3/issue', { fields });
    keys.set(issue.key, key);
    if (issue.state === 'done') done.push(key);
    console.log(`${issue.key} -> ${key}`);
  }

  for (const { from, to } of release.edges) await request('/rest/api/3/issueLink', {
    type: { name: linkType.name },
    outwardIssue: { key: keys.get(from) }, inwardIssue: { key: keys.get(to) },
  });

  const pendingDone = [];
  for (const key of done) {
    const retryPath = `/rest/api/3/issue/${key}/transitions`;
    const { transitions } = await request(retryPath);
    const transition = transitions.find(item => item.to?.statusCategory?.key === 'done');
    if (transition) await request(retryPath, { transition: { id: transition.id } });
    else pendingDone.push(key);
  }

  const plans = [
    { snapshot: release, name: `SprintGuard release ${run}`, start: now, end: new Date(now.getTime() + 7 * day) },
    { snapshot: quality, name: `SprintGuard quality ${run}`, start: new Date(now.getTime() + 8 * day), end: new Date(now.getTime() + 15 * day) },
  ];
  for (const plan of plans) {
    const sprint = await request('/rest/agile/1.0/sprint', {
      name: plan.name, originBoardId: Number(JIRA_BOARD_ID),
      startDate: plan.start.toISOString(), endDate: plan.end.toISOString(),
    });
    await request(`/rest/agile/1.0/sprint/${sprint.id}/issue`, {
      issues: plan.snapshot.issues.filter(issue => issue.inSprint).map(issue => keys.get(issue.key)),
    });
    console.log(`Sprint ${sprint.id}: ${sprint.name}`);
  }
  if (pendingDone.length) console.log('Move these issues to Done using the board workflow: ' + pendingDone.join(', '));
  console.log(`Start the release sprint in Jira when ready. Set a near-term due date on ${keys.get('ORB-101')} to show that score factor.`);
}

main().catch(error => {
  console.error(error.message);
  if (apply) console.error('Check terminal output and Jira for partial writes before starting another seed run.');
  process.exitCode = 1;
});
