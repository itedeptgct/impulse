# Impulse agent instructions

Impulse is an Expo/React Native and web student network for the Information Technology Education (ITE) Department (`.github/README.md`). It pairs a cross-platform mobile/web client (`src/`) with a Supabase backend (`supabase/`) and a Cloudflare R2 media worker (`workers/r2-storage/`).

The owner's message wins over this file. This file wins over a skill, a document, and a comment in the code: where two of them disagree, follow the higher one and name the disagreement in the report.

## Ways to lose work or leak it

- The repository (`itedeptgct/impulse`) is public: never commit, log, or paste credentials, tokens, personal data, or secret values in code, commits, pull requests, or docs. Never commit `.env*`, `google-services.json`, `impulse-*.json`, `workers/r2-storage/wrangler.toml`, or `public/.well-known/assetlinks.json`. Name a secret by its variable, never by its value.
- Never create or edit `ios/` or `android/` by hand. Native projects are generated via Continuous Native Generation from `app.config.js` and config plugins.
- Never touch another session's worktree (`git worktree list`), and never push directly to `master` or `stable` unless the owner explicitly asked for it.

## Repository map

- `src/app/`: Expo Router screens and `_layout.tsx` navigators. Every file here is a route; keep components, hooks, and utilities outside `src/app/`. Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- `src/features/`: feature modules (`admin`, `auth`, `dispatch`, `guilds`, `legal`, `messages`, `moderation`, `notifications`, `onboarding`, `posts`, `presence`, `updates`).
- `src/components/`: shared `ui/` and `layout/` primitives (`panelui-native` and custom components).
- `src/lib/`: shared clients and utilities (Supabase, R2 storage, React Query, keyboard, responsive layout, link previews, syntax highlighting, toasts).
- `src/theme/`: Uniwind/Tailwind v4 stylesheet (`global.css`), color tokens (`colors.ts`), and theme state (`store.ts`). Path aliases in `tsconfig.json`: `@/*`, `@admin/*`, `@auth/*`, `@lib/*`, `@theme/*`.
- `supabase/`: database schema (`schema.sql`), migrations (`migrations/`), and Edge Functions (`functions/`).
- `workers/r2-storage/`: Cloudflare R2 upload worker, deployed independently with `bunx wrangler deploy`.
- `app.config.js` and `eas.json`: Expo config, app variants (`APP_VARIANT=development`), runtime version, and EAS build profiles.

## Toolchain and commands

`node` and `bun` are installed and managed with `mise` (`mise.toml`). Use `bun` and `bunx` instead of `npm`, `npx`, `yarn`, or `pnpm`.

```bash
bunx expo install <package>  # ALWAYS use for Expo/RN packages so SDK-compatible versions resolve
bun run dev                  # start Expo dev server (APP_VARIANT=development)
bun run web                  # start Expo web dev server
bun run build:web            # generate assetlinks and export web bundle to dist/
bun run fmt                  # format with Oxfmt (tabs, width 80, sorted imports & Tailwind classes)
bun run fmt:check            # verify formatting (CI gate)
bun run lint                 # run type-aware Oxlint (CI gate)
bun run typecheck            # run tsc --noEmit (CI gate)
bunx expo-doctor             # diagnose Expo dependency and config issues
bunx expo install --fix      # align incompatible Expo package versions
bunx eas-cli <command>       # EAS cloud builds, submits, and OTA updates
```

Run `bun run fmt:check`, `bun run lint`, and `bun run typecheck` before declaring any task done.

## Rules

- **Expo has changed — do not trust your training data**: Expo ships breaking changes every SDK release. Before writing code that touches an Expo, EAS, or React Native API, read the `expo` major version in `package.json`, check `https://docs.expo.dev/versions/v<major>.0.0/`, and consult `https://docs.expo.dev/llms.txt` for current APIs and migration notes. Prefer recommended Expo modules over third-party libraries.
- **Native modules**: Expo Go only includes its bundled native modules. Adding a library with native code requires a development build (`bunx eas-cli build --profile development` or the GitHub Actions Android Build workflow).
- **Styling**: Always use Tailwind canonical classes (`uniwind` + Tailwind v4), and fix conflicts between `font-*` classes. Follow the design tokens in `src/theme/` (and `DESIGN.md` if present).
- **Plans and specs**: Save plans to `.claude/YYYYMMDD-HHmm-{session-slug}/plan.md` and specs to `.claude/YYYYMMDD-HHmm-{session-slug}/specs.md` instead of plugin or skill presets.
- **Formatting and commits**: Oxfmt enforces tab indentation, LF endings, sorted imports, and sorted Tailwind classes. Husky runs `lint-staged` (`oxlint` + `oxfmt`) pre-commit and Commitlint (`@commitlint/config-conventional`) on commit messages (e.g., `feat(guilds): ...`, `fix(messages): ...`).
- **Independent deploy surfaces**: Android APK releases (GitHub Actions + EAS), web hosting (Vercel via `bun run build:web`), Supabase migrations/functions, and the Cloudflare R2 worker deploy separately. Never treat a passing APK or web build as proof that backend or worker changes are deployed. Keep `BASE_VERSION` in `app.config.js` and `version` in `package.json` aligned on release bumps.
- **Hygiene**: Remove temporary files and one-off scripts created while working before finishing.

## Agent workflows

### Issue tracker

GitHub Issues in `itedeptgct/impulse` via `gh`. See `docs/agents/issue-tracker.md`.

### Pull requests

Open pull requests through `.agents/skills/pr/SKILL.md`, the repo's own `pr` skill, following `docs/agents/pull-requests.md`.

### Triage labels

Canonical mapping from agent triage roles to this repository's `Status:*`, `Type:*`, `Scope:*`, `Area:*`, and `Resolution:*` labels. See `docs/agents/triage-labels.md`.
