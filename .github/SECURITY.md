# Security Policy

## Supported versions

Only the latest stable release, the current `nightly` pre-release, and the live web deployment receive security fixes. Update to the newest build on the [releases page](https://github.com/itedeptgct/impulse/releases) before reporting.

| Surface                 | Supported         |
| ----------------------- | ----------------- |
| Android (latest stable) | Yes               |
| Android (`nightly`)     | Yes               |
| Web (`impulse.rocks`)   | Yes               |
| Older Android releases  | No                |
| iOS                     | Not yet supported |

## Report a vulnerability

Report security vulnerabilities privately through GitHub: [Report a vulnerability](https://github.com/itedeptgct/impulse/security/advisories/new). You can also email [support@impulse.rocks](mailto:support@impulse.rocks).

**Do not open a public issue, pull request, or discussion for a security vulnerability.**

Include:

- the Impulse version or build channel (or browser/URL for web) and your OS/device;
- the affected surface (Android app, Web app, Supabase RLS/Edge Functions, or Cloudflare R2 worker);
- what an attacker can do and what preconditions are required (e.g., authenticated student account, specific role, crafted link or upload);
- minimal steps to reproduce the issue, with a proof of concept if available;
- relevant logs, error messages, or screenshots (with personal data redacted).

We will respond in the private advisory (or by email) and coordinate a fix before publishing any details.

## Scope

**In scope:**

- Client code in `src/` (Android and Web), including authentication, session handling, deep links, markdown/link rendering, and role-gated screens.
- Backend code in `supabase/` (schema, Row Level Security policies, RPCs, and Edge Functions).
- Media upload worker in `workers/r2-storage/` (authorization, upload validation, and R2 access controls).
- Official Android release APKs, OTA update channels, and the `impulse.rocks` web deployment.

**Out of scope:**

- Vulnerabilities in upstream dependencies or infrastructure providers (Expo, React Native, Supabase platform, Cloudflare, GitHub, Vercel) that should be reported to their respective security teams.
- Issues that only affect modified, unofficial, or outdated builds.
- Denial-of-service or automated scanning against live production services without prior written permission.
