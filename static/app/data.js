import { sampleProject, sampleSnapshot, sampleSprints } from '../../src/fixtures/sample.js';

export const inJira = window.parent !== window && typeof globalThis.__bridge?.callBridge === 'function';
const bridge = () => import('@forge/bridge');
export const context = async () => inJira ? (await bridge()).view.getContext() : {};

async function call(name, payload) {
  let result;
  try {
    result = await (await bridge()).invoke(name, payload);
  } catch {
    throw new Error(name === 'postRecoveryComment'
      ? 'Jira did not confirm the comment. Check the issue before trying again.'
      : 'SprintGuard could not reach Jira. Check the app authorization and try again.');
  }
  if (result?.error) throw new Error(result.error);
  return result.data;
}

export function dataSource(sample) {
  if (!sample) return {
    projects: () => call('listProjects'),
    sprints: projectId => call('listSprints', { projectId }),
    snapshot: sprintId => call('analyzeSprint', { sprintId }),
    comment: (issueKey, text) => call('postRecoveryComment', { issueKey, text, confirmed: true }),
  };
  return {
    projects: async () => ({ items: [sampleProject] }),
    sprints: async () => ({ items: sampleSprints }),
    snapshot: async sprintId => sampleSnapshot(sprintId),
    comment: async issueKey => ({ id: 'sample', issueKey }),
  };
}

export function issueUrl(siteUrl, issueKey, commentId) {
  if (!siteUrl || !issueKey) return null;
  const path = '/browse/' + encodeURIComponent(issueKey);
  return new URL(path + (commentId ? '?focusedCommentId=' + encodeURIComponent(commentId) : ''), siteUrl).href;
}

export function openIssue(event, url) {
  if (!url || !inJira || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
  event.preventDefault();
  bridge().then(({ router }) => router.open(url)).catch(() => window.open(url, '_blank', 'noopener,noreferrer'));
}
