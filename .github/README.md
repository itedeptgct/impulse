<!--- TITLE --->

# <samp>impulse</samp>

<!--- SHORT DESCRIPTION --->

<img align="right" src="../assets/icon.png" width="96" alt="Impulse Icon" />

![GitHub License](https://img.shields.io/github/license/itedeptgct/impulse?style=for-the-badge)
![GitHub Repo stars](https://img.shields.io/github/stars/itedeptgct/impulse?style=for-the-badge)
[![Check](https://img.shields.io/github/actions/workflow/status/itedeptgct/impulse/check.yml?style=for-the-badge&label=check)](https://github.com/itedeptgct/impulse/actions/workflows/check.yml)
[![Android Build](https://img.shields.io/github/actions/workflow/status/itedeptgct/impulse/android-build.yml?style=for-the-badge&label=android%20build)](https://github.com/itedeptgct/impulse/actions/workflows/android-build.yml)

> A student network for the Information Technology Education (ITE) Department.

<!--- OVERVIEW --->

## <samp>OVERVIEW</samp>

Impulse is a mobile app built for BSIT and BSCS students of the Information Technology Education (ITE) Department. It brings together a departmental feed, three disciplinary guilds (Octagram, Chameleon, and Blue Jays), official dispatches and event schedules, real-time direct messaging, and role-based moderation.

<!--- DOWNLOADS --->

## <samp>DOWNLOADS</samp>

- **Stable**: [Latest Release](https://github.com/itedeptgct/impulse/releases/latest)
- **Nightly**: [Nightly Build](https://github.com/itedeptgct/impulse/releases/tag/nightly) (built automatically from `master`)

> [!TIP]
> **Volunteers wanted:** Help test nightly builds and report crashes, regressions, or broken patches. Use the debug build when reporting issues. Your feedback helps us catch issues before release and improve the quality of stable builds.

<!--- SETUP --->

## <samp>SETUP</samp>

### Prerequisites

- [mise](https://mise.jdx.dev/)
- [Bun](https://bun.sh)
- A [Supabase](https://supabase.com) project
- A [Cloudflare R2](https://developers.cloudflare.com/r2/) bucket and Worker (for media uploads)

### Installation

1. **Clone the repository**

   ```bash
   git clone https://github.com/itedeptgct/impulse.git
   cd impulse
   ```

2. **Install Bun and Node with mise**
   (Skip to #3 if already installed)

   ```bash
   mise install
   ```

3. **Install dependencies**

   ```bash
   bun install
   ```

4. **Configure environment variables**

   Create a `.env` file in the root directory:

   ```bash
   cp .env.example .env
   ```

   Edit `.env` and fill in your Supabase and Cloudflare R2 values:

   ```env
   EXPO_PUBLIC_SUPABASE_URL="your-supabase-url"
   EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY="your-supabase-publishable-key"
   EXPO_PUBLIC_R2_WORKER_URL="your-r2-worker-url"
   # Optional: HTTPS domain for Android App Links (falls back to impulse:// if unset)
   EXPO_PUBLIC_APP_LINK_DOMAIN=""
   ```

5. **Deploy the Cloudflare R2 worker (optional)**

   ```bash
   cd workers/r2-storage
   bunx wrangler login
   bunx wrangler deploy
   ```

6. **Run the app**

   ```bash
   bun dev         # Start the Expo dev server
   bun dev:tunnel  # Start with tunnel for physical devices
   bun android     # Start on Android
   bun web         # Start on web
   ```

<!--- CONTRIBUTING --->

## <samp>CONTRIBUTING</samp>

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development standards, commit conventions, and pull request guidelines.

<!--- CREDITS --->

## <samp>CREDITS</samp>

|                                           Avatar                                           | Name                 | Role                   | GitHub                                   |
| :----------------------------------------------------------------------------------------: | :------------------- | :--------------------- | :--------------------------------------- |
| <img src="https://github.com/janleigh.png" width="48" height="48" alt="Jan Leigh Muñoz" /> | **Jan Leigh Muñoz**  | Lead Developer         | [@janleigh](https://github.com/janleigh) |
| <img src="https://github.com/KiraZue.png" width="48" height="48" alt="Lord Adam Sualog" /> | **Lord Adam Sualog** | Developer              | [@KiraZue](https://github.com/KiraZue)   |
|    <img src="https://github.com/kayx2-gt.png" width="48" height="48" alt="kayx2-gt" />     | **kayx2-gt**         | README Original Author | [@kayx2-gt](https://github.com/kayx2-gt) |

<!--- LICENSE --->

## <samp>LICENSE</samp>

This project is licensed under the [MIT](../LICENSE.md) license.
