# Triage labels

This file maps canonical agent triage roles to the actual labels configured on `itedeptgct/impulse`. Never invent ad-hoc label strings when an existing label fits.

## Canonical role mapping

| Agent role        | Label in `itedeptgct/impulse`                                    | Meaning                                                 |
| ----------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| `needs-triage`    | `Status: Unconfirmed`                                            | Newly reported; not yet reproduced, scoped, or verified |
| `needs-info`      | `Resolution: Lacks Information` (on close) or comment while open | Missing reproduction details or context                 |
| `in-progress`     | `Status: In Progress`                                            | Actively being investigated or implemented              |
| `blocked`         | `Status: Blocked`                                                | Cannot proceed until a blocker or dependency clears     |
| `needs-review`    | `Needs: Review`                                                  | PR or design proposal awaiting maintainer review        |
| `wontfix`         | `Resolution: Won't Fix`                                          | Maintainers decided the issue will not be addressed     |
| `declined`        | `Resolution: Declined`                                           | Proposed change or feature request was not accepted     |
| `ready-for-agent` | _(none configured)_                                              | Track via assignee or explicit owner instruction        |
| `ready-for-human` | `help wanted` / `good first issue`                               | Open for human contributor pickup                       |

## Full repository label taxonomy

### Status and review

- `Status: Unconfirmed` — newly reported, not yet reproduced or validated.
- `Status: In Progress` — currently being investigated or worked on.
- `Status: Blocked` — blocked by an external dependency or another issue.
- `Needs: Review` — awaiting review of a pull request or proposed design.

### Type

- `Type: Enhancement` — improves existing functionality.
- `Type: Performance` — improves or investigates speed, resource use, or responsiveness.
- `Type: Refactor` — restructures code without changing external behavior.
- `Type: Security` — addresses a security risk or vulnerability.
- `Type: Documentation` — changes, adds, or corrects documentation.
- `Type: CI` — build, test, or deployment automation.
- `Type: Dependencies` — dependency updates or compatibility issues.
- `Type: Help` — requests assistance or troubleshooting.
- `Type: Question` — asks a project question (not troubleshooting).
- `Type: Miscellaneous` — does not fit another type.

### Scope and area

Apply only the scopes and areas actually affected:

- `Scope: UI/UX` — interface, usability, or visual design.
- `Scope: Backend` — server-side logic, services, or data processing.
- `Area: Mobile` — native Android/iOS app behavior.
- `Area: Web` — web/desktop app behavior.
- `Area: API` — public APIs, endpoints, or contracts.
- `Area: Database` — Supabase schemas, migrations, or queries.
- `Area: Infra` — infrastructure, hosting, Cloudflare worker, or deployments.
- `Area: Tests` — automated tests or test infrastructure.

### Resolution (apply when closing)

- `Resolution: Fixed` — resolved by a merged or released fix.
- `Resolution: Duplicate` — duplicates another issue or PR.
- `Resolution: Works As Intended` — reported behavior is intentional.
- `Resolution: Won't Fix` — valid report, but will not be addressed.
- `Resolution: Declined` — proposed change was rejected.
- `Resolution: Cannot Reproduce` — could not be reproduced.
- `Resolution: Lacks Information` — closed due to missing details.
- `Resolution: Invalid` — not valid for this project.
- `Resolution: Obsolete` — superseded by later changes.

### Flags

- `breaking-change` — introduces an incompatible change to a public contract or existing behavior.
- `good first issue` — well-scoped task suitable for a first-time contributor.
- `help wanted` — extra contributor help is welcome.
