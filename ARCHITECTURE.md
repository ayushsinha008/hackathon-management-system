# Hackathon Management System — System Architecture

A complete platform to run a hackathon end to end: participant registration,
team formation, QR check-in, volunteer duty management with break tracking,
investigator (number-giving / judging support) teams, fine-grained access
control, and custom notifications to anyone.

---

## 1. Roles & Access Control (RBAC)

Every user has one primary role. Admin can grant/revoke extra permissions
per user or per team — access is permission-based, not hard-coded.

| Role | Who | Default access |
|---|---|---|
| **Super Admin** | Organizer | Everything: roles, permissions, settings, data export |
| **Admin** | Core team | Manage participants, teams, volunteers, notifications, reports |
| **Volunteer** | Ground staff | QR check-in, mark attendance, own duty/break status |
| **Investigator** | Team that visits tables & gives numbers/scores | View assigned teams, submit scores/remarks for assigned rounds |
| **Judge** | Evaluator | Score assigned teams in judging rounds, view submissions |
| **Participant** | Hacker | Own profile, own team, schedule, announcements |
| **Mentor** | Guide | View teams, bookable help slots |

### Permission model
- Permissions are strings: `checkin:scan`, `team:create`, `team:edit:any`,
  `score:submit`, `score:view:all`, `notify:send`, `volunteer:manage`,
  `break:approve`, `report:export`, `settings:manage`, …
- Each role = a bundle of permissions. Admin can:
  - Add/remove a permission for a **role** (applies to everyone in it)
  - Override for a **single user** (grant extra / revoke)
  - Restrict scope: e.g. investigator can score **only assigned teams**,
    volunteer can check in **only at assigned gate/zone**
- Every sensitive action writes an **audit log** (who, what, when, before/after).

---

## 2. Core Modules

### 2.1 Registration & Participants
- Public registration form (individual or team), email/phone OTP verification
- Admin approval / shortlisting, waitlist
- Each participant gets a unique **QR code** (signed token, not plain ID)
- Bulk import (CSV) + export

### 2.2 Team Management
- Create team, invite by email/code, join request + leader approval
- Team size limits (min/max configurable), lock teams after deadline
- Admin can create/edit/move members between teams, merge/split
- Team profile: name, members, problem statement, table number, submission links

### 2.3 QR Check-In
- Volunteer scans participant QR → instant verify (signature + expiry)
- States: `registered → checked-in → present / out / returned`
- Gate/zone-wise check-in, duplicate-scan protection, offline queue with sync
- Live counter dashboard: total registered, checked-in, inside now
- Also used for: food coupons, swag distribution, session entry

### 2.4 Volunteer Duty & Break Management
- Duty roster: shifts, zones, reporting manager
- Volunteer checks in/out for duty (QR or app button)
- **Break rule:** every volunteer gets up to **2 hours total break**
  - Start break → timer runs, live remaining time shown to volunteer & admin
  - Break can be split (e.g. 4 × 30 min) — total is what counts
  - **Over-time alert:** at 1h45m a warning notification; at 2h00m an
    urgent notification to the volunteer **and** their reporting admin
  - Admin can extend/approve extra break for a volunteer (logged)
- Duty report: hours worked, break taken, late/early, per volunteer & per zone

### 2.5 Investigator (Number-Giving Team)
- Investigators are assigned a set of teams/tables per round
- Mobile-friendly scoring form: criteria-wise numbers, remarks, photo proof
- Scores lock after submit; admin can unlock (audit-logged)
- Live leaderboard computed from investigator + judge scores (weighted)
- Conflict guard: investigator cannot score a team they belong to / mentor

### 2.6 Notifications (Custom, for Everyone)
- Admin composes notification → choose audience:
  - All participants / all volunteers / investigators / judges
  - A specific team, zone, shift, or single user
  - Filter: checked-in only, not-checked-in, on-break, etc.
- Channels: in-app push (PWA/web push), email, SMS/WhatsApp (optional provider)
- Scheduled notifications (e.g. "Lunch in 15 min" at fixed time)
- Templates + delivery/read status tracking
- Automatic system notifications: break warnings, round start/end,
  team invite, check-in confirmation, score submitted

### 2.7 Schedule, Rounds & Submissions
- Event timeline: registration, check-in, opening, hacking start,
  investigator rounds, judging, results
- Submission portal: GitHub link, demo video, description, deadline lock
- Announcements feed

### 2.8 Admin Dashboard & Reports
- Live stats: check-ins, teams, volunteers on duty / on break, scores pending
- Reports: attendance, volunteer hours, score sheets, winner list — CSV/PDF export
- Full audit log viewer

---

## 3. System Architecture

```mermaid
flowchart TB
    subgraph Clients
        P[Participant Web/PWA]
        V[Volunteer App - QR Scanner]
        I[Investigator App]
        A[Admin Dashboard]
    end

    subgraph Edge
        CDN[CDN + Static Hosting]
        GW[API Gateway / Reverse Proxy]
    end

    subgraph Backend["Backend (Modular Monolith)"]
        AUTH[Auth & RBAC Service]
        REG[Registration & Teams]
        CHK[QR Check-in Service]
        VOL[Volunteer Duty & Breaks]
        SCR[Scoring / Investigator]
        NOT[Notification Service]
        RPT[Reports & Audit]
        WS[Realtime Gateway - WebSockets]
    end

    subgraph Data
        DB[(PostgreSQL)]
        CACHE[(Redis - sessions, queues, timers)]
        OBJ[(Object Storage - photos, submissions)]
        QUEUE[Job Queue - notifications, break timers]
    end

    P & V & I & A --> CDN
    P & V & I & A --> GW --> AUTH & REG & CHK & VOL & SCR & NOT & RPT
    GW <--> WS
    AUTH & REG & CHK & VOL & SCR & RPT --> DB
    CHK & VOL --> CACHE
    NOT --> QUEUE --> CACHE
    VOL --> QUEUE
    SCR --> OBJ
    WS --> CACHE
```

**Why modular monolith:** one deployable backend with clean module
boundaries — fast to build for a hackathon, easy to split into
microservices later if scale demands.

---

## 4. Key Flows

### QR Check-in
```mermaid
sequenceDiagram
    participant U as Participant
    participant V as Volunteer App
    participant API as Check-in Service
    participant DB as PostgreSQL
    U->>V: Shows QR (signed JWT: userId, eventId, exp)
    V->>API: POST /checkin {qrToken, gateId}
    API->>API: Verify signature + volunteer permission + gate scope
    API->>DB: Mark checked-in (idempotent)
    API-->>V: Success + participant name/team
    API-->>DB: Audit log
```

### Volunteer Break (2-hour rule)
```mermaid
sequenceDiagram
    participant V as Volunteer
    participant API as Volunteer Service
    participant Q as Job Queue
    participant N as Notification Service
    V->>API: Start break
    API->>Q: Schedule warning at (remaining - 15m), alert at (remaining)
    V->>API: End break
    API->>Q: Cancel timers, save break duration
    Q->>N: Time up → notify volunteer + reporting admin
```

---

## 5. Data Model (main tables)

```
users(id, name, email, phone, password_hash, role, status)
permissions(id, key) · role_permissions(role, permission_id)
user_permission_overrides(user_id, permission_id, granted)
events(id, name, start_at, end_at, settings_json)
teams(id, event_id, name, leader_id, table_no, problem_statement, locked)
team_members(team_id, user_id, joined_at)
qr_tokens(user_id, event_id, token_hash, issued_at, revoked)
checkins(id, user_id, gate_id, type[in/out/food/swag], scanned_by, at)
volunteer_shifts(id, user_id, zone, start_at, end_at, manager_id)
duty_logs(id, user_id, check_in_at, check_out_at)
breaks(id, user_id, started_at, ended_at, approved_extra_minutes)
investigator_assignments(id, investigator_id, team_id, round_id)
rounds(id, event_id, name, starts_at, ends_at, weight)
scores(id, round_id, team_id, scorer_id, criteria_json, total, remarks, locked)
submissions(id, team_id, github_url, video_url, description, submitted_at)
notifications(id, title, body, audience_json, channels, scheduled_at, sent_at)
notification_receipts(notification_id, user_id, delivered_at, read_at)
audit_logs(id, actor_id, action, entity, before_json, after_json, at)
```

---

## 6. API Overview (REST)

```
Auth        POST /auth/register · /auth/login · /auth/otp/verify
Users/RBAC  GET/POST /admin/users · PATCH /admin/users/:id/role
            PUT /admin/roles/:role/permissions · PUT /admin/users/:id/permissions
Teams       POST /teams · POST /teams/:id/invite · POST /teams/join
            PATCH /admin/teams/:id · POST /admin/teams/:id/move-member
Check-in    POST /checkin/scan · GET /checkin/stats · GET /participants/:id/qr
Volunteers  POST /volunteer/duty/checkin · /duty/checkout
            POST /volunteer/break/start · /break/end · GET /volunteer/break/status
            GET /admin/volunteers/report · POST /admin/volunteers/:id/extend-break
Scoring     GET /investigator/assignments · POST /scores · GET /leaderboard
Notify      POST /admin/notifications · GET /notifications (mine)
Schedule    GET /schedule · POST /admin/rounds · POST /submissions
Realtime    WebSocket: live counters, break alerts, announcements
```

---

## 7. Suggested Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | Next.js (React) + Tailwind, PWA | One codebase: participant site + admin + volunteer scanner |
| QR scan | `html5-qrcode` / ZXing in browser | No separate app needed |
| Backend | Node.js (NestJS) or Next.js API routes | TypeScript end to end |
| Database | PostgreSQL (Supabase/Neon) | Relational data, row-level security option |
| Cache/Queue | Redis + BullMQ | Break timers, notification jobs, rate limits |
| Realtime | Socket.IO / Supabase Realtime | Live dashboard + alerts |
| Auth | JWT + OTP (email/phone), signed QR tokens | Secure, stateless |
| Storage | S3 / Cloudinary | Photos, submission assets |
| Notifications | Web Push + Resend (email) + Twilio/WhatsApp API (optional) | Multi-channel |
| Deploy | Vercel (frontend) + Railway/Render (backend) + managed Postgres/Redis | Fast, cheap, scalable |

---

## 8. Security & Reliability

- QR tokens are signed (HMAC/JWT) with expiry — screenshots can't be forged,
  duplicate scans are idempotent
- RBAC checked on **every** API route (server-side, never trust frontend)
- Rate limiting on auth + scan endpoints; audit log on all admin actions
- Offline mode for volunteer scanner: scans queue locally, sync when online
- Backups: daily DB snapshot; export everything to CSV anytime
- Privacy: participants see only their own data; scores hidden until results

---

## 9. Build Roadmap

1. **MVP:** Auth + roles, registration, teams, QR generation & check-in,
   admin dashboard with live counters
2. **Volunteer module:** shifts, duty check-in, 2-hour break timer + alerts
3. **Investigator module:** assignments, scoring forms, leaderboard
4. **Notifications:** custom broadcast, scheduling, templates, push
5. **Polish:** submissions portal, reports/export, offline scanner, audit viewer

---

## 10. Free-Tier Deployment (max ~1,500 users)

**Constraint: ₹0 budget, up to 1,500 people** (participants + volunteers +
investigators + admins). The whole system is designed to run on free tiers.

### Capacity estimate
- 1,500 users, peak concurrency ~300–500 (check-in rush, round announcements)
- QR scans: ~1,500 check-ins + food/swag scans ≈ 5,000 scans/day — trivial load
- Database size: well under 500 MB (users, teams, scores, logs)
- Notifications: in-app/web push is free; avoid SMS (paid) — use push + email

### Free stack (all ₹0)
| Layer | Free service | Free limit | Enough for 1,500? |
|---|---|---|---|
| Frontend + API | Vercel Hobby | 100 GB bandwidth/mo | ✅ |
| Backend (if separate) | Render / Railway free* | sleeps when idle | ⚠️ use Vercel API routes instead to avoid cold starts |
| Database | Supabase Free (Postgres) | 500 MB, 50k monthly auth users | ✅ |
| Auth | Supabase Auth | 50,000 MAU | ✅ |
| Realtime | Supabase Realtime | 200 concurrent connections | ⚠️ see note below |
| Cache/Queue | Upstash Redis Free | 10k commands/day | ✅ for break timers |
| Storage | Supabase Storage / Cloudinary Free | 1 GB / 25 GB bandwidth | ✅ |
| Email | Resend Free | 3,000 emails/mo (100/day) | ⚠️ only important mails |
| Push | Web Push (VAPID) | Unlimited | ✅ |
| Cron/timers | Vercel Cron / Upstash QStash Free | limited schedules | ✅ |

\* Free tiers change often — verify limits before the event.

### Design choices to stay free at 1,500 users
- **One Next.js app** (frontend + API routes on Vercel) — no separate
  always-on server to pay for. Modular monolith modules become API route groups.
- **Break timers without a queue server:** store `break_started_at` +
  `break_budget_minutes` in DB; a 1-minute cron (Vercel Cron / QStash)
  checks who crossed 1h45 / 2h00 and sends alerts. No Redis needed if
  cron is enough; Upstash free covers it either way.
- **Realtime within 200 connections:** live dashboard + alerts go to
  admins/volunteers only (~100–150 people). Participants get updates via
  push notifications + page refresh/polling every 30s — no socket needed.
- **Notifications:** web push (free, unlimited) as primary; email only for
  registration confirmation and results (stay under 100/day); no SMS/WhatsApp.
- **QR check-in:** stateless signed tokens verified in API route — no
  extra infra; scans are short requests, Vercel free handles the rush.
- **Images:** compress uploads client-side before storage to stay in 1 GB.
- **Keep-alive:** ping the app every few minutes during event days so
  free services don't sleep mid-hackathon.

### When to upgrade (only if it outgrows free)
- >200 staff needing live sockets, or >500 MB data → Supabase Pro ($25/mo)
- Mass email >100/day → Resend paid or Amazon SES
- Until then: **total cost ₹0 for 1,500 users.**
