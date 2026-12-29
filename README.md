# Hackathon Management System

A free-to-run hackathon operations platform for up to **1,500 people**:
registration and teams, signed QR check-in, volunteer duty and 2-hour break
control, investigator/judge scoring, room allocation, custom notifications,
help desk, submissions, reports and audit history.

**Status:** architecture + reference core + role-screen demo. The database
schema, Row Level Security rules, core algorithms, API routes for scan
sync/notifications/jobs, automated tests, and participant, volunteer,
investigator, admin and login screens are in this repository. Screens use demo
data until a Supabase project is connected; this README does not claim a live
event deployment is already configured.

## Architecture

One deployable Next.js PWA, one Supabase Postgres database, and Postgres itself
as the job queue. No separate backend, Redis server, Socket.IO server or paid
worker is required for the stated scale.

```mermaid
flowchart TB
  P["Participant PWA<br/>pass, team, schedule, submission"]
  V["Volunteer scanner<br/>offline QR queue"]
  I["Investigator / judge<br/>assigned teams only"]
  A["Admin dashboard<br/>people, rooms, alerts, reports"]
  APP["Next.js on Vercel Hobby<br/>screens + thin API routes"]
  CORE["Core modules<br/>permissions, breaks, rooms, scoring,<br/>notifications, passes, offline queue"]
  subgraph SUPA["Supabase Free"]
    AUTH["Auth"]
    DB[("Postgres<br/>RLS + constraints + RPC rules")]
    OUTBOX["Outbox jobs<br/>SKIP LOCKED, retries, dedupe"]
    CRON["pg_cron every minute<br/>break, duty and schedule checks"]
    RT["Realtime for staff only<br/>max 150 planned connections"]
  end
  PUSH["Web Push<br/>in-app copy always stored first"]
  P & V & I & A --> APP
  APP --> CORE
  APP --> AUTH
  APP --> DB
  DB --> OUTBOX
  CRON --> DB
  CRON -->|"signed tick"| APP
  APP --> PUSH
  DB --> RT
  RT --> A
  RT --> V
```

The important design choice is where rules live: **Postgres enforces them**.
Changing the frontend or calling the API directly cannot bypass role checks,
checkpoint scope, duplicate meal claims, room capacity, score assignment or
break-budget rules.

Architecture diagram: https://gitdiagram.com/ayushsinha008/hackathon-management-system

Full design: [ARCHITECTURE.md](ARCHITECTURE.md) ·
[Free-tier capacity](docs/free-tier-capacity.md) ·
[Security and blind spots](docs/security-and-blind-spots.md) ·
[Event-day runbook](docs/event-day-runbook.md)

## What is implemented here

| Area | In this repo |
|---|---|
| Access control | Roles, permission bundles, per-user grant/deny overrides with expiry, gate/zone/room/team/round scope |
| QR check-in | ECDSA P-256 signed passes, offline verification, device queue, batch sync, idempotent database RPC |
| Volunteer breaks | Split breaks share one 120-minute budget, warning at 15 minutes left, overtime alert, 15-minute escalation, approved extra time |
| Teams and rooms | Team model, best-fit-decreasing room allocation, accessible-room preservation, transactional capacity recheck |
| Scoring | Investigator and judge panels, assigned teams only, weighted criteria, conflict guard, locked scores, hidden-until-published leaderboard |
| Notifications | Custom audience by role/team/zone/shift/user/check-in/break state, recipient snapshot, scheduling, emergency flag, outbox delivery |
| Jobs | Postgres outbox with dedupe keys, bounded claims, retry backoff and dead-letter state |
| Safety | Help tickets with emergency priority, audit log, append-only history through the app |
| Tests | Unit tests plus database tests that run the real migrations in in-memory Postgres |

## Roles

| Role | Access |
|---|---|
| Super Admin | Everything, including permission overrides and event settings |
| Admin | People, teams, rooms, volunteers, notifications, reports, audit view |
| Volunteer | Scan only at assigned gates/zones; see own duty and break status |
| Investigator | Score only assigned teams in assigned rounds |
| Judge | Score only assigned teams; separate panel weight from investigators |
| Mentor | Assigned-team support in the screen phase |
| Participant | Own profile, own team, schedule, announcements, submission |

Permission and scope are separate. `checkin:scan` says a volunteer may scan;
a scope assignment says **where**. A temporary grant can expire automatically,
and a live deny override beats both the role bundle and a grant.

## Main flows

**QR entry:** the participant shows a signed pass. The scanner verifies the
signature offline with a cached public key, stores the scan in IndexedDB with a
device-generated UUID, and syncs batches of up to 100. Postgres accepts each
scan once; retries return `duplicate` instead of creating another record.

**Volunteer break:** breaks can be split, but all sessions share the same
120-minute budget. At 15 minutes remaining the volunteer is warned. At zero,
the volunteer and reporting manager are alerted. Fifteen minutes later, admins
are escalated to. Extra time needs an approved allowance with a reason.

**Custom notification:** an admin selects role, team, zone, shift, individual,
checked-in or on-break filters. The database resolves and stores the recipient
snapshot in the same transaction, then queues delivery through the outbox.
Changing a team later does not rewrite who was meant to receive the message.

**Scoring:** investigators and judges only see assigned teams. Scores are
weighted by criteria, averaged within each panel first, and locked on submit.
The leaderboard stays hidden until an admin publishes it.

## Free-tier design

The design target is **₹0 for 1,500 people**, with the limits treated as
architecture constraints rather than marketing claims:

- Supabase Realtime is used for staff only (planned maximum 150 connections),
  because the Free plan allows 200 concurrent connections. Participants use
  stored notifications, Web Push and jittered polling.
- Vercel Hobby cron is **not** used for minute jobs because Hobby cron runs at
  most once per day. Supabase `pg_cron` runs the minute check inside Postgres.
- No Redis or external queue: the Postgres outbox is enough for this scale.
- Login is completed before event day and OTP/magic-link login is avoided,
  because campus Wi-Fi can put everyone behind one IP address and Supabase's
  built-in email sender is limited to 2 emails per hour.
- Participants do not need a live socket for a countdown. The server sends end
  times once; phones count down locally.

Numbers, sources and failure limits: [docs/free-tier-capacity.md](docs/free-tier-capacity.md).

## Repository structure

```text
app/                 Next.js role screens and API routes
components/          Shared shell and demo data
modules/             Pure core logic, independent of the UI
lib/supabase/        Caller-scoped and job-only Supabase clients
supabase/migrations/ Schema, RLS, RPC rules, jobs and cron template
tests/unit/          Permission, break, room, scoring, audience, pass tests
tests/database/      Real migrations tested in in-memory Postgres
tests/load/          k6 staging scenario for scanners and polling
docs/                Capacity, security and event-day operations
```

## Run and test

```bash
npm install
cp .env.example .env.local
npm test
npm run typecheck
npm run dev
```

Database setup: create a Supabase project, apply
`supabase/migrations/0001` to `0004`, enable Cron and pg_net, then follow the
Vault-based schedule template in `0005_schedule_jobs.sql`. Keep email
confirmation or Google sign-in enabled so imported profiles cannot be claimed
by registering someone else's email.

## Roadmap

1. Connect role screens to a live Supabase project and real Auth sessions.
2. Registration import UI, team invites and pass issuance screens.
3. Camera QR decoding and push subscription flow.
4. Reports/export screens and certificate generation.
5. Staging load test, venue Wi-Fi rehearsal, backup/restore rehearsal.
