# Pull requests

All code changes to `itedeptgct/impulse` land through pull requests targeting `master` using the `gh` CLI. When opening a PR or drafting its title and body, use `.agents/skills/pr/SKILL.md` (the repo's own `pr` skill) alongside this guide.

## Steps

1. Run `git status --porcelain`, `git branch --show-current`, and `gh pr view --json url,state`. Stop and report if there are uncommitted changes, if `master` or `stable` is checked out, or if this branch already has an open PR.
2. Run the local CI gates before pushing:
   ```bash
   bun run fmt:check
   bun run lint
   bun run typecheck
   ```
   Also run `bunx expo-doctor` if Expo or React Native dependencies changed. Confirm no secrets, `.env*`, `google-services.json`, `impulse-*.json`, `wrangler.toml`, scratch files, or test files (`*.test.*`, `*.spec.*`) are staged or committed unless explicitly requested.
3. **Base**: `master`, unless the branch stacks on an unmerged branch. For a stacked PR, set `--base <parent-branch>` and add `Stacked on #<n>` to the body. Never target `stable` unless explicitly preparing an owner-approved release or hotfix.
4. **Title**: Conventional Commits (`type(scope): subject`), matching `commitlint.config.ts`. Copy existing scopes from `gh pr list --state merged --limit 10` and `git log --oneline -10` (for example: `messages`, `posts`, `guilds`, `notifications`, `dispatch`, `auth`, `admin`). Name what the change does for the user or reader, not the mechanism, in at most 72 characters.
5. **Body**: follow the [Body](#body) template below. If asked only for the title or body, print them and stop.
6. **Public-repo check**: before pushing, read the body as a stranger would. `itedeptgct/impulse` is public — strip any credentials, personal data, local paths outside the repo, or internal links.
7. **Push and create**: push with `git push -u origin HEAD`, write the body to a temp file (`f=$(mktemp)`), create the PR with `gh pr create --base <base> --title '...' --body-file "$f"`, then `rm "$f"`. Use `--draft` only when the work is incomplete or the user asks for a draft.
8. **Labels**: apply matching labels from `docs/agents/triage-labels.md` with `gh pr edit <n> --add-label 'a,b'`.
9. **Never merge** or push directly to `master` or `stable` unless the owner explicitly asks.
10. **Report**: return the PR URL and the labels applied.

## Labels

Apply only labels that exist in `docs/agents/triage-labels.md`:

- **Type**: `Type: Enhancement`, `Type: Performance`, `Type: Refactor`, `Type: Documentation`, `Type: CI`, `Type: Dependencies`, `Type: Security` (when fixing an exploitable security issue).
- **Scope**: `Scope: UI/UX`, `Scope: Backend`.
- **Area**: `Area: Mobile`, `Area: Web`, `Area: API`, `Area: Database`, `Area: Infra`.
- **Review / flags**: `Needs: Review` once ready for maintainer review; `breaking-change` if the PR changes a public contract, schema, or incompatible behavior.

## Body

```markdown
## Summary

<the problem as the user or reader hits it, then the fix: two or three sentences>

<optional: diagram, diff-sketch, or shallow file tree>

## Evidence

- <checks run with real results: `bun run fmt:check`, `bun run lint`, `bun run typecheck`, plus platform/surface checks>

## Merge Danger

**Door:** <one-way or two-way>

**Blast radius:** <what the change can reach: Android, Web, Supabase schema/Edge Functions, R2 worker, or user storage>

Closes #<issue>
```

Skip preambles.

### Summary

Take the problem from the user's request or the linked issue, not from the diff. Listing edited files is the diff's job.

- **BAD**: Updated `HouseOverview.tsx` and `DesktopNavSidebar.tsx` to pass `guildId` through props and memoize the query hook.
- **GOOD**: Switching guilds on desktop kept showing the previous house's member count until a full reload. Now the overview re-subscribes immediately when the active guild changes.

When helpful, include the smallest visual that clarifies the key point (pseudocode, shallow file tree, Mermaid sequence diagram, or a small `diff` of a schema/type change) next to the text it supports.

### Evidence

Name the concrete check that proves each claim:

- **CI gates**: `bun run fmt:check`, `bun run lint`, `bun run typecheck` (plus `bunx expo-doctor` when dependencies change).
- **Surfaces verified**: explicitly state what was tested on Android and/or Web, and call out any untested surface.
- **Visual changes**: take screenshots if available and list their paths in your report so the owner can attach them (`gh` cannot upload images).
- **Independent deploys**: if `supabase/migrations/`, `supabase/functions/`, `workers/r2-storage/`, or native plugins in `app.config.js` changed, state what must be deployed or rebuilt separately.

### Merge Danger

- **Door**: `one-way` for changes that are hard to undo (destructive Supabase migrations, breaking API/schema changes, runtime version or native package changes, release steps); `two-way` for the rest.
- **Blast radius**: everything the change can reach — Android app, Web app, Supabase tables/RLS/Edge Functions, R2 worker, or persisted client state (`AsyncStorage`, theme/auth stores).

### Issue links

Add `Closes #<n>` on its own line for each issue the PR resolves, or `Part of #<epic>` for partial work. GitHub closing keywords only fire when the PR targets `master`; for stacked PRs, put `Closes #<n>` on the PR that lands on `master`.

## Common PR commands

- **Read a PR**: `gh pr view <number>`, then `gh pr view <number> --comments` (off a TTY, `--comments` prints only comments, not the body).
- **Inspect diff**: `gh pr diff <number>`.
- **Check CI status**: `gh pr checks <number>`.
- **Update labels**: `gh pr edit <number> --add-label "..." --remove-label "..."`.
- **Comment**: `gh pr comment <number> --body "..."`.
- **Close without merging**: explain why with `gh pr comment <number> --body "..."`, then `gh pr close <number>`.
