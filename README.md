# Hackathon Management System

A complete, **free-to-run** platform to manage a hackathon end to end —
built for up to **1,500 people** (participants, volunteers, investigators,
judges and admins) at **₹0 infrastructure cost**.

## Features

- **QR Check-In** — every participant gets a signed QR code; volunteers scan
  at gates for entry, food and swag. Duplicate scans are blocked and live
  counters show how many people are inside.
- **Volunteer Management** — duty roster, shifts and zones, with a
  **2-hour total break rule**: live break timer, warning at 1h45m, and an
  over-time notification to the volunteer *and* their admin at 2h00m.
  Admins can approve extra break time.
- **Investigator Team (Number-Giving)** — investigators are assigned teams
  per round and submit criteria-wise scores with remarks; a live leaderboard
  is computed from investigator and judge scores.
- **Access Control (RBAC)** — Admin, Volunteer, Investigator, Judge, Mentor
  and Participant roles. Admins control exactly who can access what,
  per role or per individual user, with a full audit log.
- **Team Management** — create teams, invite members, join requests with
  leader approval, team-size limits, and admin tools to move or merge members.
- **Custom Notifications** — broadcast to everyone, a single team, a zone,
  a shift, or one user. Scheduled announcements and automatic alerts
  (break warnings, round start/end, invites).
- **Schedule, Rounds & Submissions** — event timeline, GitHub/demo submission
  portal with deadline lock, announcements feed.
- **Admin Dashboard & Reports** — live stats, attendance, volunteer hours,
  score sheets and exports.

## Architecture

Full system architecture, data model, API overview and the free-tier
deployment plan: **[ARCHITECTURE.md](ARCHITECTURE.md)**

Architecture diagram: https://gitdiagram.com/ayushsinha008/hackathon-management-system

```mermaid
flowchart LR
    subgraph Clients
        P[Participant PWA]
        V[Volunteer QR Scanner]
        I[Investigator App]
        A[Admin Dashboard]
    end
    subgraph Platform["Next.js on Vercel (free)"]
        API[API Routes + RBAC]
        CRON[Cron - Break Timers]
        PUSH[Web Push Notifications]
    end
    subgraph Data["Supabase (free)"]
        DB[(PostgreSQL)]
        AUTH[Auth]
        RT[Realtime]
        ST[Storage]
    end
    P & V & I & A --> API
    API --> DB & AUTH & ST
    RT --> A & V
    CRON --> DB
    CRON --> PUSH
    API --> PUSH
```

## Tech Stack (all free tier)

| Layer | Service |
|---|---|
| Frontend + API | Next.js (React) + Tailwind CSS, PWA — Vercel Hobby |
| Database + Auth + Realtime + Storage | Supabase Free |
| QR scanning | html5-qrcode (browser camera, no separate app) |
| Notifications | Web Push (VAPID) + Resend email |
| Timers / cron | Vercel Cron |
| Cache / queue (optional) | Upstash Redis Free |

Designed to stay within free limits at 1,500 users — see
[ARCHITECTURE.md §10](ARCHITECTURE.md#10-free-tier-deployment-max-1500-users)
for capacity math and the design choices that keep it free.

## Roles

| Role | Access |
|---|---|
| Super Admin | Everything, including roles, permissions and settings |
| Admin | Participants, teams, volunteers, notifications, reports |
| Volunteer | QR check-in, attendance, own duty/break status |
| Investigator | Assigned teams only, submit scores and remarks |
| Judge | Score assigned teams in judging rounds |
| Participant | Own profile, own team, schedule, announcements |

## Roadmap

1. Auth + roles, registration, teams, QR check-in, admin live counters
2. Volunteer shifts, duty check-in, 2-hour break timer with alerts
3. Investigator assignments, scoring, leaderboard
4. Custom notifications with scheduling and templates
5. Submissions portal, reports/export, offline scanner mode
