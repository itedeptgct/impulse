---
name: pr
description: Open a pull request in Impulse, or write its title and body. Wins over any global `pr` skill in this repo.
---

# PR

Impulse's repository-local `pr` skill. Follows `docs/agents/pull-requests.md` and `docs/agents/triage-labels.md`.

## Steps

1. Run `git status --porcelain`, `git branch --show-current`, and `gh pr view --json url,state`. Stop and say so if there are uncommitted changes, if `master` or `stable` is checked out, or if this branch already has an open PR.
2. Verify local CI gates before pushing: `bun run fmt:check`, `bun run lint`, and `bun run typecheck` (plus `bunx expo-doctor` if Expo/RN dependencies changed). Confirm no secrets, `.env*`, `google-services.json`, `impulse-*.json`, `wrangler.toml`, scratch files, or test files (`*.test.*`, `*.spec.*`) are included unless explicitly requested.
3. Base: `master`, unless the branch stacks on an unmerged branch. In that case the base is that branch, and the body says `Stacked on #<n>`. Never target `stable` unless explicitly asked for a release or hotfix.
4. Title: Conventional Commits, `type(scope): subject`. Copy existing scopes from `gh pr list --state merged --limit 10` and `git log --oneline -10`. The subject names what the change does for the user or reader, not the mechanism, in at most 72 characters.
5. Body from the [Body](#body) template. If asked only for the title or body: show them and stop.
6. Before pushing, read the body as a stranger would: `itedeptgct/impulse` is public, so the body holds no credentials, personal data, local paths outside the repo, or internal links.
7. `git push -u origin HEAD`. Write the body into `f=$(mktemp)`, then run `gh pr create --base <base> --title '...' --body-file "$f"`, then `rm "$f"`. Add `--draft` only when the work is incomplete or the user asks for a draft.
8. Labels from `docs/agents/triage-labels.md` (Type, Scope, Area, `Needs: Review`, and `breaking-change` if applicable): `gh pr edit <n> --add-label 'a,b'`.
9. Report: the PR URL and the labels set. Never merge unless the owner explicitly asks.

Done when the PR exists on `itedeptgct/impulse` with the expected base, body, and labels.

## Body

```markdown
## Summary

<the problem as the user or reader hits it, then the fix: two or three sentences>

<optional: diagram, diff-sketch, or shallow file tree>

## Evidence

- <checks run with real results: `bun run fmt:check`, `bun run lint`, `bun run typecheck`, plus platform/surface checks>

## Merge Danger

**Door:** <one-way or two-way>

**Blast radius:** <what the change can reach: Android, Web, Supabase, R2 worker, or client storage>

Closes #<issue>
```

Skip preambles.

### Summary

Take the problem from the user's request or the linked issue, not from the diff. Listing what changed is the diff's job.

BAD: Updated `HouseOverview.tsx` and `DesktopNavSidebar.tsx` to pass `guildId` through props and memoize the query hook.

GOOD: Switching guilds on desktop kept showing the previous house's member count until a full reload. Now the overview re-subscribes immediately when the active guild changes.

Add the smallest view that makes the key point clear when helpful (pseudocode, call tree, shallow file tree, Mermaid sequence diagram, or a `diff` of a schema/type shape) right next to the text it supports.

### Evidence

Name the check that proves each claim:

- CI gates: `bun run fmt:check`, `bun run lint`, `bun run typecheck` (and `bunx expo-doctor` for dependency changes).
- Surfaces tested: Android and/or Web, noting any untested surface explicitly.
- Visual changes: list local screenshot paths in the report so the user can attach them (`gh` cannot upload images).
- Separate deploy surfaces: call out required Supabase migrations, Edge Function deploys, R2 worker deploys, or native rebuilds.

### Merge Danger

**Door:** `one-way` for a change that is hard to undo (destructive Supabase migrations, breaking API/schema changes, runtime version bumps, or release steps), `two-way` for the rest.

**Blast radius:** everything the change can reach — Android, Web, Supabase tables/RLS/Edge Functions, R2 worker, or client storage.

### Issue links

Add `Closes #<n>` on its own line for each issue the PR finishes, or `Part of #<epic>` for partial work. Closing keywords work only in a PR whose base is `master`, so a stacked PR's `Closes` lines go on the PR that lands on `master`.
