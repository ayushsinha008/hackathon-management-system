# Hackathon Management System — System Architecture

Design baseline for a hackathon of up to **1,500 people** with a **₹0
infrastructure target**. This document makes final choices instead of listing
alternatives: one Next.js PWA, Supabase Free Postgres/Auth, Postgres RLS and
RPC functions as the rule engine, a Postgres outbox instead of Redis, and
`pg_cron` instead of a paid scheduler.

## 1. Decision summary

| Decision | Choice | Why |
|---|---|---|
| Application | One Next.js PWA on Vercel Hobby | One codebase for participant, scanner, investigator and admin screens |
| Database | Supabase Free Postgres | Relational constraints, RLS, transactions and RPC rules in one place |
| Authorization | Role + permission + per-user override + scope | Admin controls exactly who can do what, and where |
| QR pass | ECDSA P-256 signed token | Scanner verifies offline with only the public key |
| Offline scans | IndexedDB queue + batch sync + idempotent RPC | Campus Wi-Fi failure does not stop the gate |
| Background work | Postgres outbox + `pg_cron` minute tick | No Redis, worker server or paid cron |
| Live updates | Realtime for staff only; push + jittered polling for participants | Stays inside the 200-connection Free limit |
| Login | Pre-event login, Google or password; no OTP/magic link on event day | Avoids shared-IP and built-in email limits |
| Scoring | Investigator panel + judge panel, weighted separately | Number-giving team and judges do not inflate each other's scores |

Explicitly rejected for this scale: microservices, a separate NestJS backend,
Socket.IO server, Redis/BullMQ, and per-participant realtime sockets. They add
cost and failure modes without solving a problem this event has.

## 2. Roles, permissions and scope

Roles are bundles of permissions. Admins can grant or deny a permission for one
user, optionally with an expiry. A live deny beats a grant and the role bundle.

Permissions include `people:manage`, `team:manage`, `checkin:scan`,
`volunteer:manage`, `break:approve`, `score:submit`, `score:view_all`,
`notify:send`, `submission:manage`, `report:export`, `audit:view`,
`event:manage` and `permission:manage`.

Scope assignments restrict where a permission applies: gate, zone, room, team
or round. A volunteer with `checkin:scan` still cannot scan at an unassigned
gate. An investigator can score only through a scoring assignment.

Profiles can be imported before a person has a login. The login is linked to
the imported profile only after Supabase confirms ownership of the same email.
Email confirmation or Google sign-in must remain enabled; otherwise a person
could claim another participant's imported profile by registering their email.

## 3. Modules

### Registration, people and teams
- CSV/manual import before the event, duplicate email protection, waitlist and
  registration status.
- Teams have size limits, a leader, table number, room and lock state.
- Admin can move members and merge teams; sensitive changes are audited.

### QR check-in
- Pass payload contains event ID, participant ID, issue and expiry times.
- The private signing key stays on the server. Scanner devices cache the
  public key and verify signatures offline.
- Entry, exit, meal, swag and session checkpoints are separate kinds.
- One meal and one swag claim per person are enforced by a partial unique
  index, including under simultaneous retries.
- Screenshot sharing cannot be fully prevented offline. The scanner screen
  must show name, team and photo where available, warn on already-inside
  status after sync, and support pass revocation/reissue.

### Volunteer duty and breaks
- Shifts have zone, manager, start and end. Duty check-in is separate from
  participant entry.
- Breaks may be split; all sessions share one 120-minute budget by default.
- Warning at 15 minutes remaining, overtime alert to volunteer and manager,
  admin escalation after another 15 minutes.
- Extra break time is an approved allowance with a reason, not an edited timer.
- Server timestamps are authoritative. The phone countdown is display only.

### Investigator and judge scoring
- Assignments bind scorer, team, round and panel.
- A scorer cannot score their own team.
- Criteria weights must add to 100; score ranges are checked in the database.
- Scores lock on submit. Admin correction/reopen must be an audited workflow,
  not a silent edit.
- Panel averages are calculated before panel weights, so a larger investigator
  team cannot inflate a result merely by submitting more scores.
- Leaderboard is hidden until published.

### Rooms
- Best-fit-decreasing allocation: largest teams first, smallest sufficient
  room, teams never split.
- Accessible rooms are preserved for teams that need them when another room
  also fits.
- Applying a plan rechecks capacity transactionally and requires every team
  exactly once. A bad plan leaves the old plan untouched.

### Custom notifications
- Audience filters: role, team, zone, shift, individual, checked-in state and
  on-break state.
- Recipients are snapshotted in the same transaction as notification creation.
- Delivery goes through the outbox. In-app notification rows are stored before
  push is attempted, so push failure does not lose the announcement.
- Scheduled and emergency notifications are supported. Emergency delivery
  still depends on device/browser push behaviour and must not replace venue
  safety procedures.

### Help, submissions and reports
- Help tickets carry category, priority, assignment and resolution state.
- Submissions enforce the deadline and team ownership.
- Reports read persisted records only. Exports require `report:export`.
- Audit history is append-only through the app; admins can view it with
  `audit:view` but have no update/delete policy.

## 4. Data and API shape

Main tables: `profiles`, `teams`, `rooms`, `zones`, `permissions`,
`role_permissions`, `user_permission_overrides`, `scope_assignments`,
`checkpoints`, `scans`, `volunteer_shifts`, `duty_logs`, `breaks`,
`break_allowances`, `rounds`, `scoring_assignments`, `scores`, `submissions`,
`schedule_items`, `announcements`, `notifications`,
`notification_recipients`, `push_subscriptions`, `outbox_jobs`,
`help_tickets` and `audit_log`.

Sensitive writes are RPC functions, not direct table writes from the browser:

```text
record_scans(batch)                         idempotent offline scan sync
start_break(shift_id) / end_break(id)       server-timed break budget
approve_extra_break(user, minutes, reason)  audited allowance
create_notification(title, body, audience)  recipient snapshot + outbox
submit_score(assignment, criteria)          weighted, locked score
get_leaderboard(round_id)                   hidden until published
apply_room_plan(plan)                       transactional capacity check
run_minute_jobs(batch_size)                 alerts + bounded outbox claim
```

Ordinary API routes act as the signed-in caller, not with the Supabase secret
key. Only the scheduled job endpoint uses the secret key, after checking its
own bearer secret. A route bug therefore does not automatically become full
database access.

## 5. Jobs and timers

`pg_cron` calls the job endpoint every minute through `pg_net`. The database
creates due break, duty and schedule alerts, then claims outbox jobs with
`FOR UPDATE SKIP LOCKED`. Each job has a dedupe key, attempt count, retry
backoff and dead-letter state after eight attempts.

Overlapping ticks are safe: alert creation is deduped and claimed jobs are
locked. If the app endpoint is down, jobs remain in Postgres and are claimed
later. If push delivery fails for one device, the in-app notification remains.

## 6. Failure behaviour

| Failure | Behaviour |
|---|---|
| Campus Wi-Fi down at gate | Scanner verifies passes offline and queues scans |
| Scan sync times out | Retry returns `duplicate`; no second record |
| Same meal claimed twice | Database unique index rejects the second claim |
| Volunteer forgets to end break | Warning, overtime and admin escalation alerts |
| Coordinator/manager absent | Duty no-show alert to manager and admins |
| Announcement to everyone | Stored once, recipient snapshot, push through outbox; no 1,500 sockets |
| Phone clock wrong | Server timestamps decide; countdown corrected from server time |
| App endpoint down during a job | Outbox rows wait in Postgres and retry |
| Supabase unavailable | Paper roster and printed room lists; reconcile after recovery |
| Admin tries to rewrite history | No update/delete policy on audit log or locked scores |

## 7. Capacity position

The gate maths are simple: 10 scanners at about 6 seconds per scan clear
1,500 people in about 15 minutes. The real constraints are auth rate limits,
realtime connections, email limits and weak venue Wi-Fi, not Postgres row
volume. The full budget and sources are in
[docs/free-tier-capacity.md](docs/free-tier-capacity.md).

## 8. Build order

1. Role screens and scanner UI on top of the existing core.
2. Import, pass issuance, team invite and notification composer screens.
3. Push subscription flow and report/export screens.
4. Staging load test with 10 scanners and participant polling.
5. Venue rehearsal: Wi-Fi failure, paper fallback, backup restore, login rush.
