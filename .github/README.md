<p align="center">
  <img src="../assets/icon.png" alt="Impulse icon" width="112" height="112" />
</p>

<h1 align="center">Impulse</h1>

<p align="center">
  A student network for the GCT Information Technology Education (ITE) Department
</p>

<p align="center">
  <a href="https://github.com/itedeptgct/impulse/blob/master/LICENSE.md"><img alt="License" src="https://img.shields.io/github/license/itedeptgct/impulse?style=flat-square" /></a>
  <a href="https://github.com/itedeptgct/impulse/stargazers"><img alt="GitHub stars" src="https://img.shields.io/github/stars/itedeptgct/impulse?style=flat-square" /></a>
  <a href="https://github.com/itedeptgct/impulse/actions/workflows/check.yml"><img alt="CI check" src="https://img.shields.io/github/actions/workflow/status/itedeptgct/impulse/check.yml?style=flat-square&label=check" /></a>
  <a href="https://github.com/itedeptgct/impulse/actions/workflows/android-build.yml"><img alt="Android build" src="https://img.shields.io/github/actions/workflow/status/itedeptgct/impulse/android-build.yml?style=flat-square&label=android%20build" /></a>
</p>

<p align="center">
  <a href="#downloads"><b>Download</b></a>
  &nbsp;·&nbsp;
  <a href="#features">Features</a>
  &nbsp;·&nbsp;
  <a href="#setup">Setup</a>
  &nbsp;·&nbsp;
  <a href="#contributing">Contributing</a>
  &nbsp;·&nbsp;
  <a href="#credits">Credits</a>
</p>

Impulse is a cross-platform mobile and web app built for BSIT and BSCS students of the Garcia College of Technology's Information Technology Education (ITE) Department. It brings together a departmental feed, three disciplinary guilds (Octagram, Chameleon, and Blue Jays), official dispatches and event schedules, real-time direct messaging, and role-based moderation.

Built with Expo, React Native, Supabase, and a Cloudflare R2 media worker. Runs on Android and Web (iOS is not yet supported).

## Downloads

- **Web**: [impulse.rocks](https://impulse.rocks)
- **Android (Stable)**: [Latest Release](https://github.com/itedeptgct/impulse/releases/latest)
- **Android (Nightly)**: [Nightly Build](https://github.com/itedeptgct/impulse/releases/tag/nightly) — built automatically from `master` with the latest fixes and limited testing.

> [!TIP]
> **Volunteers wanted:** Help test [nightly builds](https://github.com/itedeptgct/impulse/releases/tag/nightly) and [report crashes or regressions](https://github.com/itedeptgct/impulse/issues/new/choose). Use a debug or nightly build when reporting issues so we can catch problems before stable releases.

## Features

- **Departmental Feed**: posts with rich Markdown, code syntax highlighting, math rendering, link previews, and media attachments.
- **Guilds**: three disciplinary houses — Octagram, Chameleon, and Blue Jays — with house overviews and membership.
- **Dispatches**: official departmental announcements and event schedules.
- **Real-time Messaging**: direct and group conversations with media uploads and live presence.
- **Notifications & Updates**: push notifications, granular notification preferences, and built-in release/OTA update checks.
- **Moderation & Admin**: student verification, role-based moderation, and administrative controls.

## Setup

### Prerequisites

- [mise](https://mise.jdx.dev/) (manages `bun` and `node` via `mise.toml`)
- A [Supabase](https://supabase.com) project
- A [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket and Worker (for media uploads)

### Local development

```sh
git clone https://github.com/itedeptgct/impulse.git
cd impulse
mise install
bun install
cp .env.example .env
```

Fill in `.env` with your Supabase and Cloudflare R2 configuration:

```env
EXPO_PUBLIC_SUPABASE_URL="your-supabase-url"
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="your-supabase-publishable-key"
EXPO_PUBLIC_R2_WORKER_URL="your-r2-worker-url"
# Optional: HTTPS domain for Android App Links (falls back to impulse:// if unset)
EXPO_PUBLIC_APP_LINK_DOMAIN=""
```

Start the app:

```sh
bun run dev         # Expo dev server (APP_VARIANT=development)
bun run dev:tunnel  # Expo dev server with tunnel for physical devices
bun run android     # Launch on Android
bun run web         # Launch on Web
bun run build:web   # Export production web bundle to dist/
```

### Cloudflare R2 worker (optional)

```sh
cd workers/r2-storage
bunx wrangler login
bunx wrangler deploy
```

## Contributing

[CI](./workflows/check.yml) runs `bun run fmt:check`, `bun run lint`, and `bun run typecheck` on every push to `master` and every pull request.

- Contribution guidelines and commit conventions: [CONTRIBUTING.md](./CONTRIBUTING.md)
- Security vulnerabilities: [SECURITY.md](./SECURITY.md)
- Community standards: [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md)
- Bugs, feature requests, and tasks: [Open an issue](https://github.com/itedeptgct/impulse/issues/new/choose)

## Credits

|                                           Avatar                                           | Name                 | Role                   | GitHub                                   |
| :----------------------------------------------------------------------------------------: | :------------------- | :--------------------- | :--------------------------------------- |
| <img src="https://github.com/janleigh.png" width="48" height="48" alt="Jan Leigh Muñoz" /> | **Jan Leigh Muñoz**  | Lead Developer         | [@janleigh](https://github.com/janleigh) |
| <img src="https://github.com/KiraZue.png" width="48" height="48" alt="Lord Adam Sualog" /> | **Lord Adam Sualog** | Developer              | [@KiraZue](https://github.com/KiraZue)   |
|    <img src="https://github.com/kayx2-gt.png" width="48" height="48" alt="kayx2-gt" />     | **kayx2-gt**         | README Original Author | [@kayx2-gt](https://github.com/kayx2-gt) |

## OSS Contributors

<a href="https://github.com/itedeptgct/impulse/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=itedeptgct/impulse" alt="Impulse contributors" />
</a>

## License

Licensed under the [MIT](../LICENSE.md) license. See also our [Privacy Policy](../docs/legal/privacy-policy.md) and [Terms of Service](../docs/legal/terms-of-service.md).
