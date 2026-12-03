# Demo setup in Jira

## Built-in sample

From the installed Forge project page, choose **Try sample data**. This loads two synthetic sprints and a sample-only comment confirmation. It requires no issue creation on the judge's site. Use **Return to live Jira** to read the installed site's own sprints and post an approved comment.

## Seed a disposable site

Use an empty company-managed Scrum project with a Task issue type, a default project board, and a second project with a Task issue type for the outside blocker. The seeding user needs to create and link issues, transition tasks, and manage the target board's sprints. Enable issue linking with the standard English `blocks / is blocked by` labels.

```sh
npm run seed:jira
```

The default command prints the plan. For the live run, set the target and account variables in your shell. Enter the Jira API token with your shell's hidden-input prompt or load it from a password manager.

```sh
export JIRA_SITE=https://YOUR-SITE.atlassian.net
export JIRA_PROJECT=ORB
export JIRA_EXTERNAL_PROJECT=SEC
export JIRA_BOARD_ID=1
export JIRA_EMAIL=YOUR-ATLASSIAN-EMAIL
# In zsh, reads the token without echoing it.
read -rs 'JIRA_API_TOKEN?Jira API token: '
export JIRA_API_TOKEN
npm run seed:jira -- --apply
unset JIRA_API_TOKEN
```

The script prints the mapping from sample to live Jira keys. It creates two future sprints with 20 issues each and one cross-project blocker, then prints both sprint IDs. Start the release sprint from the board. If your workflow prevents a direct Done transition, move the listed issues to Done in Jira before validating the counts. Optionally set a near-term due date on the auth gateway issue to exercise that score factor. Live scores depend on Jira's timestamps and dates.

Keep the run label printed by the script. If seeding stops partway through, search Jira with `labels = "<run label>"` and inspect the numbered output before creating any missing items. A new run creates fresh issues.

## Verify the live rescue

1. Switch to Live Jira and select the release sprint. Find the auth gateway blocker alongside the dependency cycle and the cross-project issue.
2. Hypothesize that the auth gateway issue is resolved. Expect six blocked issues to fall to four. Check that the checkout callback and mobile sign-in would clear their open blockers. The smoke test remains gated by the checkout callback and the outside security issue.
3. Preview the recovery text. Confirm once and open **View Jira comment**. Verify the exact text on the root issue and verify its status is still open.
4. Return to SprintGuard and refresh. The actual blocked count should still be six. To test a real change, transition the gateway issue to Done in Jira and refresh again. The actual blocked count should now be four.
5. Switch to the quality sprint and confirm zero known blocked issues. Add and link a new task to the live sprint, refresh, and confirm the app incorporates it.
6. Repeat with a user who can browse but cannot add comments. The user should still be able to analyze the visible sprint. Posting should show a Jira permission message.

### Fast manual alternative

Create a sprint with four open tasks in the main project and one open task in a second project. Link **Gateway → Checkout**, **Gateway → Mobile**, **Gateway → Smoke tests**, **Checkout → Smoke tests**, and **Security → Smoke tests**. An arrow means **blocks**. Start the sprint. Resolving Gateway hypothetically changes the blocked count from three to one while Smoke tests stays blocked by Checkout and Security.
