import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createJiraService } from '../src/jira.js';
import { handler } from '../src/resolvers.js';

const blocks = { name: 'Blocks', outward: 'blocks', inward: 'is blocked by' };
const scope = { BROWSE_PROJECTS: { havePermission: true }, ADD_COMMENTS: { havePermission: true } };
const response = (data, status = 200, headers) => new Response(JSON.stringify(data), { status, headers });

function jiraIssue(key, issuelinks = [], state = 'new') {
  return { key, fields: { status: { name: 'Test status', statusCategory: { key: state } }, summary: key, issuelinks } };
}

test('Forge handler exposes the expected boundary and rejects an unapproved write', async () => {
  const call = { functionKey: 'postRecoveryComment', payload: { issueKey: 'APP-1', text: 'Plan' } };
  assert.deepEqual(await handler({ call, context: {} }), { error: 'Confirm the recovery comment before posting.' });
});

test('paginates project, board and sprint listings; deduplicates shared sprints', async () => {
  const requests = [];
  const jira = createJiraService(async path => {
    const url = new URL(path, 'https://jira.invalid');
    const start = Number(url.searchParams.get('startAt'));
    requests.push(url.pathname + ':' + start);
    if (url.pathname.endsWith('/project/search')) return response({
      values: [{ id: 10 + start, key: 'PRJ', name: 'Project' }], total: 2,
    });
    if (url.pathname.endsWith('/board')) return response({
      values: [{ id: 1 + start, name: 'Scrum' + start }], isLast: start === 1,
    });
    return response({
      values: [{ id: 72 + start, name: 'Sprint ' + start, state: 'active' }],
      isLast: start === 1,
    });
  });
  assert.equal((await jira.listProjects()).items.length, 2);
  const result = await jira.listSprints('10', '2');
  assert.deepEqual(result.items.map(sprint => [sprint.id, sprint.board]), [['72','Scrum1'], ['73','Scrum1']]);
  assert.equal(requests.length, 8);
});

test('normalizes both link ends, filters hidden linked issues and follows issue page tokens', async () => {
  const calls = [];
  const jira = createJiraService(async (path, options) => {
    const url = new URL(path, 'https://jira.invalid');
    calls.push(path);
    if (url.pathname.endsWith('/search/jql')) {
      assert.match(JSON.parse(options.body).jql, /OUT-2/);
      return response({ issues: [jiraIssue('OUT-2')], isLast: true });
    }
    if (url.searchParams.get('nextPageToken') === '2/+x') return response({ issues: [
      jiraIssue('APP-2', [{ type: blocks, inwardIssue: { key: 'APP-1' } }, { type: blocks, inwardIssue: { key: 'OUT-2' } }]),
    ], isLast: true });
    return response({
      issues: [jiraIssue('APP-1', [
        { type: blocks, outwardIssue: { key: 'APP-2' } },
        { type: blocks, inwardIssue: { key: 'HIDE-1' } },
        { type: { name: 'Relates', inward: 'relates to', outward: 'relates to' }, outwardIssue: { key: 'NO-1' } },
      ])], nextPageToken: '2/+x',
    });
  });
  const snapshot = await jira.analyzeSprint('99');
  assert.deepEqual(snapshot.edges, [{ from: 'APP-1', to: 'APP-2' }, { from: 'OUT-2', to: 'APP-2' }]);
  assert.equal(snapshot.issues.at(-1).inSprint, false);
  assert.deepEqual(snapshot.coverage, { truncated: false, unavailable: 1 });
  assert.equal(JSON.stringify(snapshot).includes('HIDE-1'), false);
  assert.match(calls[1], /nextPageToken=2%2F%2Bx/);
});

test('handles a short rate limit on reads, but never retries a comment POST', async () => {
  let readCalls = 0;
  let writes = 0;
  const jira = createJiraService(async path => {
    if (path.startsWith('/rest/api/3/project/search')) {
      return ++readCalls === 1 ? response({}, 429, { 'Retry-After': '1' }) : response({ values: [], isLast: true });
    }
    if (path.startsWith('/rest/api/3/mypermissions')) return response({ permissions: scope });
    writes++;
    return response({}, 429, { 'Retry-After': '1' });
  }, { wait: async ms => assert.equal(ms, 1000) });
  assert.deepEqual(await jira.listProjects(), { items: [], truncated: false });
  await assert.rejects(jira.postRecoveryComment({ issueKey: 'APP-1', text: 'Plan', confirmed: true }), /rate limiting/);
  assert.equal(writes, 1);
});

test('requires approval, valid identifiers, text, and issue-level permissions before writing', async () => {
  let reads = 0;
  const jira = createJiraService(async path => {
    assert.match(path, /mypermissions/);
    reads++;
    return response({ permissions: { ...scope, ADD_COMMENTS: { havePermission: false } } });
  });
  await assert.rejects(jira.analyzeSprint('1/../2'), /valid sprint/);
  await assert.rejects(jira.postRecoveryComment({ issueKey: 'APP-1', text: 'Plan' }), /Confirm/);
  await assert.rejects(jira.postRecoveryComment({ issueKey: 'APP-1', text: ' ', confirmed: true }), /Enter a comment/);
  await assert.rejects(jira.postRecoveryComment({ issueKey: '../x', text: 'Plan', confirmed: true }), /valid Jira issue/);
  assert.equal(reads, 0);
  await assert.rejects(jira.postRecoveryComment({ issueKey: 'APP-1', text: 'Plan', confirmed: true }), /permission/);
  assert.equal(reads, 1);
});

test('posts approved text as ADF and returns the Jira comment id', async () => {
  const jira = createJiraService(async (path, options) => {
    if (path.startsWith('/rest/api/3/mypermissions')) return response({ permissions: scope });
    assert.equal(path, '/rest/api/3/issue/APP-1/comment');
    assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body).body, { type: 'doc', version: 1, content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'Plan' }] },
      { type: 'paragraph', content: [] },
      { type: 'paragraph', content: [{ type: 'text', text: 'Next steps' }] },
    ] });
    return response({ id: 219 }, 201);
  });
  assert.deepEqual(await jira.postRecoveryComment({ issueKey: 'APP-1', text: 'Plan\r\n\r\nNext steps', confirmed: true }), { id: '219', issueKey: 'APP-1' });
});
