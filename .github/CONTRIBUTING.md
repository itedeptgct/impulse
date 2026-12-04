<!--- TITLE --->

# <samp>CONTRIBUTING</samp>

> Development standards and guidelines for contributing to Impulse.

<!--- WORKFLOW --->

## <samp>WORKFLOW</samp>

1. Fork or branch off `master`.
2. Follow the setup instructions in [README.md](./README.md#setup).
3. Use `bunx expo install <package>` when adding Expo or React Native dependencies so SDK-compatible versions are resolved.
4. Keep pull requests focused and open one PR per change.

<!--- STANDARDS --->

## <samp>STANDARDS</samp>

### Code Quality

Run these checks locally before opening a pull request (CI runs `fmt:check`, `lint`, and `typecheck` on every PR):

```bash
bun run lint        # Run Oxlint
bun run fmt         # Format with Oxfmt
bun run fmt:check   # Check formatting
bun run typecheck   # Run TypeScript typecheck
bunx expo-doctor    # Check Expo dependency compatibility
```

### Formatting

Formatting is enforced by [Oxfmt](https://oxc.rs/) and `.editorconfig`:

- Tab indentation (width 4) for JS, TS, JSON, and YAML files
- LF line endings with a trailing newline

<!--- COMMITS --->

## <samp>COMMITS</samp>

Git hooks are managed by [Husky](https://typicode.github.io/husky/):

- **Pre-commit**: runs `lint-staged` (`oxlint` and `oxfmt` on staged JS/TS files).
- **Commit message**: validated with [Commitlint](https://commitlint.js.org/) using [Conventional Commits](https://www.conventionalcommits.org/).

```text
feat(guilds): add real-time house member counter
fix(messages): prevent duplicate optimistic chat bubbles
perf(feed): memoize syntax highlighting tokens
```
