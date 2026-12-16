# Impulse Moderation Guide

Operational handbook for Impulse moderation staff (`admin`, `mod`, and `house_mod`) covering report triage, graduated enforcement, moderation cases, appeals, and audit standards.

## Staff Roles & Scope

- **Admin (`admin`)**: Full global moderation access across all houses, user directory management, ID verification desk, role/house updates, bulk actions, appeals, cases, and safety signals.
- **Global Moderator (`mod`)**: Campus-wide report triage, content deletion, user warnings and timed restrictions, appeals, cases, and safety signals across all houses. Cannot modify `admin` or `mod` accounts or change staff roles.
- **House Moderator (`house_mod`)**: Scoped strictly to their assigned house (`octagram`, `chameleon`, or `blue_jays`). Can triage reports, delete content, and manage moderation cases within their own house. Cannot browse the full global user directory or restrict accounts globally.
- **Protected accounts**: The protected Hausmaster account (`support@impulse.rocks`) and `admin` accounts cannot be restricted or deleted through moderation tools.

## Report Triage Workflow

Reports are grouped by target (`post` or `comment`) in **Admin → Reports**.

1. **Inspect Context & Reporters**
   - Review the target snippet, house badge, reason tags, and reporter list directly on the report card or inside **Inspect Context**.
   - Click any reporter `@username` to view their profile if you need to check for coordinated or bad-faith reporting, and click **View Post** / **View Thread** to check surrounding discussion.
   - Check the author's prior moderation history and active restriction status in the Context Inspector before deciding on an action.
2. **Claim or Assign**
   - Claim a report group (`CLAIM`) before investigating so another moderator does not duplicate work.
   - `admin` and `mod` staff can also assign groups directly to another staff member (`ASSIGN`).
3. **Resolve or Escalate**
   - Use **Action** to apply a graduated moderation decision across all open reports in the group.
   - Use **Bulk Dismiss** only for clearly invalid or noise queues after reviewing the selected items in the preview sheet.
   - Use **Open Case** when an issue requires ongoing investigation, cross-thread tracking, or staff coordination.

## Enforcement & Restriction Matrix

| Action                               | Duration / Effect                                         | When to Use                                                           |
| ------------------------------------ | --------------------------------------------------------- | --------------------------------------------------------------------- |
| **Dismiss (`dismiss`)**              | Closes matching open reports with no penalty              | No policy violation found or duplicate noise                          |
| **Warn (`warn`)**                    | Content stays live; sends official warning notice         | Borderline or first-time minor conduct/off-topic issues               |
| **Restrict 1h (`restrict_1h`)**      | Locks posting & commenting for **1 hour**                 | Brief cooldown for heated threads or minor spam bursts                |
| **Restrict 6h (`restrict_6h`)**      | Locks posting & commenting for **6 hours**                | Same-day cooldown for disruptive behavior                             |
| **Restrict 1d (`restrict_24h`)**     | Locks posting & commenting for **24 hours**               | Standard cooldown for clear rule violations or repeated spam          |
| **Restrict 3d (`restrict_3d`)**      | Locks posting & commenting for **3 days**                 | Repeat offenses or escalated harassment/misinformation                |
| **Restrict 1w (`restrict_7d`)**      | Locks posting & commenting for **7 days**                 | Severe or persistent violations requiring extended suspension         |
| **Purge Content (`remove_content`)** | Permanently deletes reported post or comment              | Content that violates rules and must be removed from public view      |
| **Purge + Restrict**                 | Deletes reported content and restricts author (`1h`–`1w`) | Harmful, abusive, or spam content where removal alone is insufficient |

### Writing Explanations vs. Internal Notes

- **User-Facing Explanation** (sent to the reported author): Keep it objective, concise, and focused on the rule or conduct issue. Never mention who reported the content or include staff-only investigative details.
- **Internal Mod Note** (staff-only): Record context, links to related threads, or escalation rationale for fellow moderators. Internal notes are never shared with reporters or the reported user.

## Moderation Cases Workflow

Use **Admin → Cases** when a single report action is not enough—such as repeat offenders, multi-post incidents, harassment patterns, or cross-moderator handoffs.

1. **Opening a Case**
   - Escalate from any report card (**Open Case**), bulk-open from selected report groups, or click **+ New Case** directly in the Cases desk.
   - Opening a case on an active target (`post`, `comment`, `user`, or `appeal`) automatically links to an existing active (`open` or `in_review`) case if one already exists instead of creating duplicates.
2. **Lifecycle & Priority**
   - **Status**: `open` (needs triage) → `in_review` (claimed/active investigation) → `resolved` or `dismissed`.
   - The Cases desk defaults to the **Active** filter (`open` + `in_review`) so assigned and unassigned active cases stay visible.
   - **Priority**: `low`, `medium`, `high` (auto-applied for 3+ reports or harassment), `urgent`.
3. **Dossier Investigation**
   - Open any case dossier to update status, priority, or assignee, add internal staff notes, review linked reports and recent subject posts, jump to the reported post/thread, or inspect the **Safety Timeline** (aggregate block signals, prior actions, appeals, and verification history).

## Appeals & Lifting Restrictions

- Users who receive a warning, restriction, or content removal can submit an appeal reviewed in **Admin → Appeals**.
- **Approving a restriction appeal** automatically clears the user's active `restricted_until` timestamp (if still active), writes an audit entry, and notifies the appellant.
- **Manual restriction lift**: Admins and global moderators can also lift an active restriction early from **Admin → Users** when warranted.

## Audit Trail & Privacy

- All moderation decisions, bulk actions, case updates, case notes, verification reviews, restriction lifts, and `get_user_safety_signals` lookups are logged to `moderation_actions`.
- Never expose reporter identities, internal moderator notes, or aggregate safety-signal counts outside staff channels.
- Apply pending database migrations under `supabase/migrations/` (including restriction duration constraints and `moderation_cases` tables) when deploying moderation updates to Supabase.
