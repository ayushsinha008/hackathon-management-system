# Security and blind spots

Status labels: **Built** means enforced in schema, RPC or core module and
covered by tests. **Screen phase** means designed but needs UI work.
**Decide** means organisers must choose before the event.

## Access and abuse

| Risk | Answer | Status |
|---|---|---|
| Participant edits the app or calls the API directly | RLS default-deny; sensitive writes through checked RPC functions | Built |
| Volunteer scans at another gate | Permission plus gate/zone scope checked in `record_scans` | Built |
| Admin grants temporary access and forgets | Overrides can expire; deny beats grant | Built |
| Someone registers with another person's email | Profile links only after confirmed email/Google identity | Built, if confirmation stays enabled |
| Judge/investigator scores a friend's or own team | Assignment-only scoring; own-team conflict rejected | Built |
| Admin quietly changes scores/history | Scores lock; audit log has no app update/delete policy | Built |
| Fake or edited QR | ECDSA signature verified offline; private key server-only | Built |
| Friend uses a screenshot of a pass | Show name/team/photo, already-inside warning, revoke/reissue pass | Screen phase |
| Volunteer copies participant phone numbers | Participants see own team; staff reads are role-scoped | Built |
| Secret key leaks | Secret key used only by job endpoint; never in browser bundle or repo | Team rule |
| Admin account stolen | Few admins, strong passwords/Google, remove access immediately | Decide/process |

## Breaks and duty

| Risk | Answer | Status |
|---|---|---|
| Volunteer takes many small breaks | All sessions share one total budget | Built |
| Phone clock is changed | Server timestamps decide | Built |
| Volunteer ignores overtime alert | Manager alerted, admins escalated after 15 minutes | Built |
| Medical or emergency extra break | Approved allowance with reason; never edit the timer silently | Built |
| Volunteer does not report for duty | No-show alert after 10 minutes | Built |
| Two open breaks or duplicate duty | Partial unique indexes | Built |

## Event-day failure

| Risk | Answer | Status |
|---|---|---|
| Wi-Fi fails at gate | Offline signed-pass verification and scan queue | Built core, scanner UI next |
| Sync retry after timeout | Device UUID + idempotent RPC returns duplicate | Built |
| Meal claimed twice | Partial unique index | Built |
| Announcement reaches everyone at once | Stored notification, outbox push, jittered polling | Built core |
| Push notification does not arrive | In-app notification remains; emergency uses venue procedure too | Built/process |
| Supabase or internet down | Paper roster, printed rooms, reconcile later | Runbook |
| Free project paused | Rehearsal activity and pre-event check | Runbook |
| Personal data kept forever | Export only with permission; set deletion date after event | Decide |

## Decisions for organisers

1. Is the volunteer break budget exactly 120 minutes total, or per shift?
2. Who can approve extra break time, and for what reasons?
3. Are investigator and judge weights 40/60, or different?
4. When is the leaderboard published, and who approves final results?
5. How long are participant phone numbers, submissions and audit logs kept?
6. What is the paper fallback owner at each gate?
7. Which staff devices are allowed to use Realtime, keeping the total under 150?
