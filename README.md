# SprintGuard

SprintGuard helps engineering leads find which Jira blockers threaten the most sprint work, test a resolution, and agree on a recovery action before stand-up. It runs inside a Jira Software project page on Atlassian Forge.

## Run it locally

Use a supported Node.js 24 release. Forge CLI 16 requires Node.js 24.22.1 or later in the 24 series.

```sh
npm ci
npm test
npm run dev
```

Open the local URL Vite prints. The browser opens a sample workspace with two synthetic 20-issue sprints. Choose **Sprint 27 · Release readiness**, then select **Resolve ORB-101** in the simulator. Three sprint issues are reachable from this blocker, and the current sprint has six issues with open blockers. The scenario reduces that to four. ORB-102 and ORB-103 could clear their known blockers. ORB-104 still depends on ORB-102 and the cross-project issue SEC-201. Use **Preview recovery comment** to rehearse the confirmation flow.

## Install in Jira

1. Create a [Jira Cloud developer site](https://developer.atlassian.com/platform/forge/build-a-custom-ui-app-in-jira/) with your Atlassian account. Use a test site where you can install apps.
2. From this project directory, install the Forge CLI, sign in and register SprintGuard once. Registration writes your assigned app ID into `manifest.yml`.

   ```sh
   npm install -g @forge/cli@16.0.0
   forge login
   forge register SprintGuard
   ```

3. Build and install into your development site. Substitute your site's hostname in the final command.

   ```sh
   npm ci
   npm test
   npm run build
   forge lint
   forge deploy -e development
   forge install -e development --site YOUR-SITE.atlassian.net --product jira
   ```

4. In a Jira Software project, open **SprintGuard** in the project navigation. Approve the user authorization prompt when Jira shows it. Select a project and an active or future sprint. Use **Try sample data** to explore the built-in fixtures or follow the [sample site guide](docs/JIRA-DEMO.md) for live data.
5. For judges, deploy with `forge deploy -e production`. In the Atlassian Developer Console, open the app's Distribution settings, enable **Sharing**, select Jira, and copy the installation link. Verify it from a second Jira site before submitting. [Atlassian Forge distribution guide](https://developer.atlassian.com/platform/forge/distribute-your-apps/#start-sharing-your-app)

## How it works

```mermaid
flowchart LR
    U[React project page] -->|Forge bridge| R[Forge resolver]
    R -->|Signed-in Jira user| J[Jira Cloud APIs]
    J --> R
    R -->|Normalized snapshot| U
    U --> G[Dependency graph and local simulation]
    U -->|Approved comment| R
```

- An arrow goes from the **blocker** to the **blocked issue**. Open root blockers rank by unique reachable open sprint issues, with risk score and issue key breaking ties. Completed issues break dependency paths. Cycle groups come from strongly connected components.
- The heuristic gives up to 40 points for an open upstream blocker, 30 for downstream reach (6 per issue), 20 for a due date within two UTC calendar days or overdue, and 10 for three days without updates. Missing date fields score zero and appear as unknown.
- A simulation removes the selected issues from the set of open blockers. An issue clears its dependencies only if every known blocker is removed. A selected issue that was itself blocked is counted separately from issues that could unblock. The next Jira refresh reads actual status again.
- The resolver uses token pagination for issue searches and offset pagination for project metadata. It reads up to 500 sprint issues and 100 directly linked outside issues, and reports partial evidence when it reaches a limit or cannot verify linked issues. Jira may omit inaccessible links entirely, so coverage is bounded by what the signed-in user can see.
- The app has no scheduled jobs, issue storage, external AI calls, or app credentials. Jira authorizes reads and writes as the signed-in user. The comment action checks issue-level browse and comment permissions, requires approval, and returns Jira's comment ID after creation. A timed-out write is never automatically retried.

API references cover the [Forge project page](https://developer.atlassian.com/platform/forge/manifest-reference/modules/jira-project-page/), [boards](https://developer.atlassian.com/cloud/jira/software/rest/api-group-board/), [sprints](https://developer.atlassian.com/cloud/jira/software/rest/api-group-sprint/), [link directions](https://developer.atlassian.com/cloud/jira/platform/issue-linking-model/), and [comments](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/).

## Codegeist

The [submission kit](docs/CODEGEIST.md) contains the Apps for Software Teams pitch, 4:20 demo storyboard, and live judging checklist.
