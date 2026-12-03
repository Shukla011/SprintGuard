import { asUser, assumeTrustedRoute } from '@forge/api';
import { makeResolver } from '@forge/resolver';
import { createJiraService, JiraError } from './jira.js';

// Paths come from fixed endpoints, validated IDs and encoded query parameters.
const jira = createJiraService((path, options) => asUser().requestJira(assumeTrustedRoute(path), options));

function resolve(operation) {
  return async ({ payload, context }) => {
    try {
      return { data: await operation(payload ?? {}, context) };
    } catch (error) {
      // Forge needs to see this to present the OAuth consent UI.
      if (error?.name === 'NEEDS_AUTHENTICATION_ERR' || error?.name === 'AuthenticationError') throw error;
      const inputMessage = error instanceof Error && error.constructor === Error ? error.message : null;
      if (inputMessage && /^(Select|Confirm|Enter|Jira |You need|Authorize)/.test(inputMessage)) return { error: inputMessage };
      if (error instanceof JiraError) return { error: error.message };
      return { error: 'SprintGuard could not reach Jira. Try again from the project page.' };
    }
  };
}

export const handler = makeResolver({
  listProjects: resolve(() => jira.listProjects()),
  listSprints: resolve(({ projectId }, context) => {
    const extension = context?.extension;
    const board = String(projectId) === String(extension?.project?.id) && extension?.board?.type === 'scrum'
      ? String(extension.board.id) : undefined;
    return jira.listSprints(projectId, board);
  }),
  analyzeSprint: resolve(({ sprintId }) => jira.analyzeSprint(sprintId)),
  postRecoveryComment: resolve(payload => jira.postRecoveryComment(payload)),
});
