# Issue tracker: GitHub

Issues, bug reports, and feature requests for Impulse live in GitHub Issues on `itedeptgct/impulse` (remote `origin`, default branch `master`). Use the `gh` CLI for all operations.

## Target repo safety

Before the first `gh issue create` of a session, confirm the target repository is `itedeptgct/impulse`:

```bash
gh repo view --json nameWithOwner
```

Never file issues into an upstream or third-party repository unless the owner explicitly asks.

## Conventions

- **Create an issue**: `gh issue create --title "..." --body "..." --label "..."`. Use a heredoc (`--body-file -`) for multi-line bodies.
- **Read an issue**: `gh issue view <number> --json number,title,body,labels,comments,state,assignees`.
- **List open issues**: `gh issue list --state open --json number,title,labels,assignees --jq '.[] | "#\(.number) [\([.labels[].name] | join(", "))] \(.title)"'` (filter with `--label`, `--assignee`, or `--search` as needed).
- **Sub-issues**: link a child issue to a parent with `gh issue create --parent <parent> ...` or `gh issue edit <parent> --add-sub-issue <child>` (`gh` 2.94+). On older `gh`, use `gh api --method POST repos/itedeptgct/impulse/issues/<parent>/sub_issues -F sub_issue_id=<child-db-id>` (numeric database `id` from `gh api repos/itedeptgct/impulse/issues/<n> --jq .id`, not `#number` or `node_id`). If sub-issues are unavailable, put `Part of #<parent>` on the first line of the child body.
- **Blocking dependencies**: use GitHub's native issue dependencies with `gh issue create --blocked-by <n>,<n> ...` or `gh issue edit <child> --add-blocked-by <blocker>` (`gh` 2.94+). On older `gh`, use `gh api --method POST repos/itedeptgct/impulse/issues/<child>/dependencies/blocked_by -F issue_id=<blocker-db-id>`. Fall back to `Blocked by: #<n>` at the top of the body if native dependencies are unavailable. Apply `Status: Blocked` while an open blocker exists.
- **Count open blockers**: `gh api repos/itedeptgct/impulse/issues/<n> --jq .issue_dependencies_summary.blocked_by` (`0` means startable).
- **Comment**: `gh issue comment <number> --body "..."`.
- **Labels**: `gh issue edit <number> --add-label "..." --remove-label "..."`. See `docs/agents/triage-labels.md` for valid labels.
- **Claim work**: assign yourself (`gh issue edit <number> --add-assignee @me`) and add `Status: In Progress`.
- **Close**: apply the matching `Resolution:*` label, post the explanation with `gh issue comment <number> --body "..."`, then run `gh issue close <number>` (use `--reason "not planned"` for `Resolution: Won't Fix`, `Resolution: Declined`, `Resolution: Duplicate`, `Resolution: Invalid`, `Resolution: Works As Intended`, or `Resolution: Obsolete`). Avoid `gh issue close --comment` on an already-closed issue because GitHub drops the comment while still exiting 0.

## Issue body template

Keep issue bodies concise and verifiable:

- **Summary**: one paragraph stating the problem or goal.
- **Platform / surface**: Android, Web, Supabase, or R2 worker (plus app version or build channel if reporting a bug).
- **Reproduction / acceptance criteria**: concrete steps or testable outcomes.
- **References**: file paths and symbol names (not brittle line numbers) when relevant.

## Pull requests as a triage surface

**PRs as a request surface: no.** External PRs are reviewed through the pull request workflow in `docs/agents/pull-requests.md`.

GitHub shares one number space across issues and PRs, so a bare `#42` may be either: check `gh pr view 42` and fall back to `gh issue view 42`.

## Skill hooks

- When a skill says **"publish to the issue tracker"**, create a GitHub issue in `itedeptgct/impulse` with appropriate labels from `docs/agents/triage-labels.md`.
- When a skill says **"fetch the relevant ticket"**, read it with `gh issue view <number> --json number,title,body,labels,comments,state,assignees`.
