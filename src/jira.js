export const issueFields = ['summary', 'status', 'resolution', 'issuelinks', 'duedate', 'updated', 'timeoriginalestimate'];
const issueKeyPattern = /^[A-Z][A-Z0-9_]{0,39}-[1-9][0-9]{0,15}$/;
const sprintIssueLimit = 500;
const linkedIssueLimit = 100;
const commentLimit = 12_000;

export class JiraError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function endpoint(path, params) {
  return `${path}?${new URLSearchParams(params)}`;
}

function id(value, name) {
  if ((typeof value !== 'string' && !Number.isSafeInteger(value)) || !/^[1-9][0-9]{0,15}$/.test(String(value))) {
    throw new Error(`Select a valid ${name}.`);
  }
  return String(value);
}

function messageFor(status, write) {
  if (status === 429) return 'Jira is rate limiting requests. Wait a moment and try again.';
  if (status === 401) return 'Authorize SprintGuard in Jira, then try again.';
  if (status === 403) return 'Jira denied access. Check your Jira permissions and the app installation scopes.';
  if (status === 404) return 'Jira could not find this item or you do not have access.';
  if (write && status >= 500) return 'Jira did not confirm the comment. Check the issue before trying again.';
  return `Jira could not complete the request (HTTP ${status}).`;
}

export function createJiraService(request, { wait = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  async function json(path, { body, write = false, expected } = {}) {
    const options = { headers: { Accept: 'application/json' } };
    if (body) {
      options.method = 'POST';
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
    let response;
    try {
      response = await request(path, options);
      const retryAfter = response.headers.get('Retry-After');
      const seconds = Number(retryAfter);
      if (!write && response.status === 429 && retryAfter !== null && seconds >= 0 && seconds <= 2) {
        await wait(seconds * 1000);
        response = await request(path, options);
      }
    } catch (error) {
      // Forge propagates this exception to render its user-consent prompt.
      if (error?.name === 'NEEDS_AUTHENTICATION_ERR' || error?.name === 'AuthenticationError') throw error;
      if (write) throw new Error('Jira did not confirm the comment. Check the issue before trying again.');
      throw error;
    }
    if (!response.ok) throw new JiraError(response.status, messageFor(response.status, write));
    if (expected && response.status !== expected) throw new Error('Jira did not confirm the comment. Check the issue before trying again.');
    try {
      return await response.json();
    } catch (error) {
      if (write) throw new Error('Jira did not confirm the comment. Check the issue before trying again.');
      throw error;
    }
  }

  async function offsetPages(path, params, limit) {
    const items = [];
    let startAt = 0;
    while (items.length < limit) {
      const page = await json(endpoint(path, { ...params, startAt, maxResults: 50 }));
      if (!Array.isArray(page.values)) throw new Error('Jira returned an invalid listing.');
      items.push(...page.values);
      startAt += page.values.length;
      if (!page.values.length || page.isLast === true || (Number.isInteger(page.total) && startAt >= page.total)) {
        return { items: items.slice(0, limit), truncated: items.length > limit };
      }
    }
    return { items: items.slice(0, limit), truncated: true };
  }

  async function tokenPages(load, limit) {
    const byKey = new Map();
    const seen = new Set();
    let token;
    for (let pageIndex = 0; pageIndex < 50; pageIndex++) {
      const page = await load(token);
      if (!Array.isArray(page.issues)) throw new Error('Jira returned an invalid issue listing.');
      for (const issue of page.issues) byKey.set(issue.key, issue);
      const items = [...byKey.values()];
      if (!page.nextPageToken) {
        if (page.isLast === false) throw new Error('Jira omitted the next issue page. Refresh to try again.');
        return { items: items.slice(0, limit), truncated: items.length > limit };
      }
      if (items.length >= limit) return { items: items.slice(0, limit), truncated: true };
      token = page.nextPageToken;
      if (seen.has(token)) throw new Error('Jira repeated an issue page. Refresh to try again.');
      seen.add(token);
    }
    return { items: [...byKey.values()], truncated: true };
  }

  async function listProjects() {
    const { items, truncated } = await offsetPages('/rest/api/3/project/search', { typeKey: 'software' }, 500);
    return { items: items.map(({ id, key, name }) => ({ id: String(id), key, name })), truncated };
  }

  async function listSprints(projectId, currentBoardId) {
    const project = id(projectId, 'project');
    const boards = await offsetPages('/rest/agile/1.0/board', { projectKeyOrId: project, type: 'scrum' }, 25);
    const ordered = [...boards.items].sort((a, b) => Number(String(b.id) === currentBoardId) - Number(String(a.id) === currentBoardId));
    const sprints = new Map();
    let truncated = boards.truncated;
    let skippedBoards = 0;
    for (let index = 0; index < ordered.length; index += 5) {
      const group = ordered.slice(index, index + 5);
      const results = await Promise.all(group.map(async board => {
        try {
          const result = await offsetPages(`/rest/agile/1.0/board/${id(board.id, 'board')}/sprint`, { state: 'active,future' }, 100);
          return { ...result, board: board.name };
        } catch (error) {
          if (error instanceof JiraError && [403, 404].includes(error.status)) return null;
          throw error;
        }
      }));
      for (const result of results) {
        if (!result) {
          skippedBoards++;
          continue;
        }
        truncated ||= result.truncated;
        for (const sprint of result.items) {
          const sprintId = String(sprint.id);
          if (sprints.has(sprintId)) continue;
          sprints.set(sprintId, {
            id: sprintId, name: sprint.name, state: sprint.state,
            endDate: sprint.endDate ?? null, board: result.board,
          });
        }
      }
    }
    return {
      items: [...sprints.values()].sort((a, b) => a.state.localeCompare(b.state) || a.name.localeCompare(b.name, undefined, { numeric: true })),
      truncated, skippedBoards,
    };
  }

  async function analyzeSprint(sprintId) {
    const sprint = id(sprintId, 'sprint');
    const { items, truncated } = await tokenPages(token => json(endpoint(`/rest/software/1.0/sprint/${sprint}/issue`, {
      fields: issueFields.join(','), maxResults: 50, ...(token ? { nextPageToken: token } : {}),
    })), sprintIssueLimit);
    const sprintKeys = new Set(items.map(issue => issue.key));
    const links = new Map();
    const externalKeys = new Set();
    let missingLinks = 0;
    for (const issue of items) {
      for (const link of issue.fields?.issuelinks ?? []) {
        const direction = blockingDirection(link.type);
        if (direction === 0) continue;
        const candidates = [[link.outwardIssue, direction], [link.inwardIssue, -direction]];
        for (const [linked, sign] of candidates) {
          if (!issueKeyPattern.test(linked?.key ?? '')) continue;
          const [from, to] = sign === 1 ? [issue.key, linked.key] : [linked.key, issue.key];
          links.set(`${from}:${to}`, { from, to });
          if (!sprintKeys.has(linked.key)) externalKeys.add(linked.key);
        }
        if (!candidates.some(([linked]) => issueKeyPattern.test(linked?.key ?? ''))) missingLinks++;
      }
    }
    const requested = [...externalKeys].slice(0, linkedIssueLimit);
    let external = [];
    if (requested.length) {
      const result = await tokenPages(token => json('/rest/api/3/search/jql', { body: {
        jql: `key in (${requested.map(key => `"${key}"`).join(', ')})`,
        fields: issueFields.filter(field => field !== 'issuelinks'), maxResults: 50,
        ...(token ? { nextPageToken: token } : {}),
      } }), linkedIssueLimit);
      external = result.items.filter(issue => externalKeys.has(issue.key));
    }
    const visible = new Set([...sprintKeys, ...external.map(issue => issue.key)]);
    return {
      capturedAt: new Date().toISOString(),
      issues: [...items.map(issue => normalizeIssue(issue, true)), ...external.map(issue => normalizeIssue(issue, false))],
      edges: [...links.values()].filter(({ from, to }) => visible.has(from) && visible.has(to)),
      coverage: { truncated, unavailable: externalKeys.size - external.length + missingLinks },
    };
  }

  async function postRecoveryComment({ issueKey, text, confirmed }) {
    if (confirmed !== true) throw new Error('Confirm the recovery comment before posting.');
    if (typeof issueKey !== 'string' || !issueKeyPattern.test(issueKey)) throw new Error('Select a valid Jira issue.');
    const trimmed = typeof text === 'string' ? text.trim() : '';
    if (!trimmed || trimmed.length > commentLimit) throw new Error('Enter a comment of 1 to 12,000 characters.');
    const permissions = await json(endpoint('/rest/api/3/mypermissions', {
      issueKey, permissions: 'BROWSE_PROJECTS,ADD_COMMENTS',
    }));
    if (!permissions.permissions?.BROWSE_PROJECTS?.havePermission || !permissions.permissions?.ADD_COMMENTS?.havePermission) {
      throw new Error('You need permission to browse and add comments on this Jira issue.');
    }
    const body = { type: 'doc', version: 1, content: trimmed.split(/\r?\n/).map(line => ({
      type: 'paragraph', content: line ? [{ type: 'text', text: line }] : [],
    })) };
    const comment = await json(`/rest/api/3/issue/${issueKey}/comment`, { body: { body }, write: true, expected: 201 });
    if (!comment?.id) throw new Error('Jira did not confirm the comment. Check the issue before trying again.');
    return { id: String(comment.id), issueKey };
  }

  return { listProjects, listSprints, analyzeSprint, postRecoveryComment };
}

function blockingDirection(type) {
  const outward = type?.outward?.trim().toLowerCase();
  const inward = type?.inward?.trim().toLowerCase();
  if (outward === 'blocks' || inward === 'is blocked by') return 1;
  if (inward === 'blocks' || outward === 'is blocked by') return -1;
  return 0;
}

function normalizeIssue(issue, inSprint) {
  const fields = issue.fields ?? {};
  const category = fields.status?.statusCategory?.key;
  let state = 'unknown';
  if (category === 'done' || fields.resolution?.id) state = 'done';
  else if (category === 'new' || category === 'indeterminate' || (fields.status?.name && fields.resolution === null)) state = 'open';
  return {
    key: issue.key, summary: fields.summary ?? 'Untitled issue', status: fields.status?.name ?? 'Unknown',
    state, inSprint, dueDate: fields.duedate ?? null, updated: fields.updated ?? null,
    estimateSeconds: fields.timeoriginalestimate ?? null,
  };
}
