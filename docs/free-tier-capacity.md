# Free-tier capacity plan

Target: **1,500 people, ₹0 infrastructure**. Limits below were checked on
29 December 2026 against provider documentation. Free tiers change; recheck
them before the event and during rehearsal.

## Load assumptions

| Moment | Estimate | Design answer |
|---|---:|---|
| Gate entry | 1,500 people in one hour | 10 scanners × 6 seconds/scan ≈ 100/minute, about 15 minutes of pure scan time |
| Meal claim | 1,500 scans in 45 minutes | About 33/minute; unique index prevents double claims |
| Announcement | 1,500 phones react | Stored notification + push + jittered polling; no participant sockets |
| Staff live dashboard | Up to 150 staff devices | Supabase Realtime, below the 200-connection Free limit |
| Break alerts | About 100 volunteers | Minute job checks open breaks only; alerts deduped |
| Database rows | People, teams, scans, scores, notifications | Well below the 500 MB Free database quota for one event |

## Provider limits that shape the design

### Supabase Realtime: staff only
The Free plan allows **200 concurrent Realtime connections** and 100 messages
per second. Giving every participant a socket would break the free design, so
Realtime is reserved for admins, coordinators and scanner supervisors with a
planned ceiling of 150 connections. Participants receive stored notifications,
Web Push and jittered polling.

Source: https://supabase.com/docs/guides/realtime/limits

### Supabase Auth: log in before event day
Password sign-in and token refresh share a default limit of **150 requests per
5 minutes per IP**. Campus Wi-Fi may place many people behind one public IP, so
event-day mass login is a predictable failure. Participants and staff log in
before the event; sessions are refreshed with jitter. OTP and magic-link login
are avoided for the main flow.

Supabase's built-in email sender allows **2 emails per hour** on every plan.
It cannot onboard 1,500 people. Use Google sign-in or pre-created password
accounts distributed through an existing college channel, or configure custom
SMTP and raise the limit deliberately.

Source: https://supabase.com/docs/guides/auth/rate-limits

### Vercel Hobby cron: not for minute jobs
Hobby cron jobs run at most **once per day**, so they cannot drive break
warnings. This design uses Supabase `pg_cron` inside Postgres instead.

Sources: https://vercel.com/blog/cron-jobs ·
https://supabase.com/docs/guides/cron

### External queue: rejected
A per-minute external schedule would create about 1,440 deliveries per day.
Upstash QStash Free includes 1,000 messages per day, so the obvious design
would exceed the free quota before retries. The Postgres outbox avoids the
extra service entirely.

Source: https://upstash.com/pricing/qstash

### Database size and pausing
A Free Supabase project includes a 500 MB database quota and can pause after a
week of low activity. One event's operational rows fit comfortably, but the
project must be checked and used during rehearsal week so it is awake before
the event. Keep an encrypted export and printed fallback lists; do not treat a
free project as the only copy of event records.

Source: https://supabase.com/kb/faqs/platform/database-only-cost

### Vercel Hobby usage
Hobby includes 100 GB Fast Data Transfer and 1 million function invocations per
month at the time of checking. Participant polling is therefore jittered and
foreground-only; timers count down locally; scan sync is batched; dashboard
refresh is staff-only. A design where 1,500 phones poll every few seconds for
36 hours would waste the invocation budget.

Source: https://vercel.com/pricing

## Polling budget

If 1,500 participant phones poll once every 5 minutes on average for 36 hours,
that is about 648,000 lightweight requests. That is already a large share of
the monthly invocation budget, so the screen phase must poll only while the
app is visible, pause in background tabs, and fetch immediately after a push
notification instead of polling aggressively all day. Announcements and
schedule items should be cacheable and cursor-based.

## What breaks first

1. **Auth from one campus IP** if everyone logs in at the gate.
2. **Realtime connections** if participants are given sockets.
3. **Built-in email** if used for onboarding or password resets at scale.
4. **Function invocations** if polling is frequent and unjittered.
5. **Venue Wi-Fi**, before Postgres row volume becomes a problem.

## Upgrade triggers

Pay only when a measured limit is hit: more than 150 staff needing realtime,
database approaching quota, custom email volume beyond the free sender, or a
rehearsal showing function/egress usage near the cap. Until then, the design
stays at ₹0 by removing services rather than by hoping limits do not apply.
