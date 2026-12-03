# SprintGuard for Codegeist 2026

**Category** — Apps for Software Teams

## Devpost description

Before stand-up, an engineering lead needs to know which blocker merits the team's attention and what resolving it would change. SprintGuard turns Jira issue links into a rescue workflow. It ranks the blockers that reach the most open sprint work, shows the dependency chain and its evidence, and previews which issues could unblock after a proposed resolution. The team can review an editable recovery plan and post it to Jira as a comment.

SprintGuard uses Forge Custom UI and a Jira project page. Forge resolvers call Jira's board, sprint, issue search, permissions, and comment APIs as the signed-in user. The React client computes the what-if scenario from the normalized snapshot. The comment action checks the user's Jira permissions before posting.

Jira's Timeline and Plans already visualize dependencies across scheduled work. SprintGuard focuses on a narrower stand-up decision: which open blocker to address first, which gates would remain, and what to record on the issue. [Jira Timeline](https://support.atlassian.com/jira-software-cloud/docs/what-is-the-timeline-and-how-do-i-use-it/) · [Jira Plans dependencies](https://support.atlassian.com/jira-software-cloud/docs/view-and-manage-dependencies-in-advanced-roadmaps/)

## Demo storyboard

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:25 | Jira board or root issue | “A lead sees a blocked checkout task. The bigger question is which issue holds up the most of the sprint.” |
| 0:25–1:05 | Open SprintGuard in the installed Jira project and select the seeded release sprint | “These results come from live Jira links. Six sprint issues have open blockers. The gateway migration reaches three distinct issues.” |
| 1:05–1:55 | Trace the gateway, checkout and smoke-test edges. Open the table, risk factors and cycle warning briefly. | “SprintGuard counts each downstream issue once. The graph shows a second route to smoke tests, plus a blocker outside the sprint.” |
| 1:55–2:45 | Select Resolve Gateway and show the scenario | “Two issues could clear their blockers. Smoke tests still depends on checkout and the outside security issue. The total falls from six to four in this scenario.” |
| 2:45–3:20 | Edit the recovery comment, confirm it, then open the posted Jira comment | “The lead approves the exact comment. Jira posts it as that user.” |
| 3:20–4:20 | Refresh, switch to the quality sprint, then show the tests and any completed peer evidence | “Refresh shows actual Jira status. The comment captured the plan. Closing the gateway issue is a separate decision the team makes in Jira.” |

Record against live Jira on a clean test site. Keep the sample workspace available so judges can try the same flow immediately after installing.

## Peer validation

Ask three peers to identify the highest-impact blocker and list the remaining gate or gates. Give each person a comparable Jira-only and SprintGuard task, alternate the order, and use different but structurally similar datasets to reduce recall. Capture time to a correct answer, errors, and one piece of feedback. Any reported results should state the sample size and that the data is synthetic.

| Participant | Order | Jira time and correct answer? | SprintGuard time and correct answer? | Feedback |
| --- | --- | --- | --- | --- |
| 1 | | | | |
| 2 | | | | |
| 3 | | | | |

## Before submitting

- Verify the production installation on a second Jira site and document any permission or configuration steps.
- Upload the demo to YouTube as a public video under five minutes, using material you have permission to publish.
- Add the installation link, video URL, English testing instructions, category, and Forge implementation description to Devpost. Review the original-work and eligibility requirements as the entrant.
- Submit by **December 23, 2026 at 1:30 a.m. IST**, equivalent to December 22 at noon PST. [Official Codegeist rules](https://codegeist2026.devpost.com/rules)
