# Event-day runbook

## Seven days before

- Confirm the Supabase project is awake and migrations are applied.
- Recheck free-tier limits and provider status pages.
- Import people and teams; resolve duplicate emails before issuing passes.
- Create staff accounts, assign roles, scopes, shifts and scoring assignments.
- Decide break budget, panel weights, leaderboard publication and data deletion date.
- Print paper roster, room list, duty roster and emergency contacts.

## One day before

- Rehearse login on campus Wi-Fi. Staff and participants should already be
  signed in; do not plan a mass login at the gate.
- Test 10 scanners, offline mode, batch sync, meal duplicate rejection and
  pass revocation.
- Send a test custom notification to one team, one zone and all staff.
- Check the minute job: break warning, overtime, duty no-show and outbox retry.
- Export an encrypted backup and verify it can be opened.
- Charge scanner devices and keep power banks at every gate.

## Gate opening

- One coordinator owns each gate queue; volunteers scan only at assigned gates.
- If Wi-Fi drops, keep scanning offline. Do not switch to screenshots or
  handwritten IDs unless the coordinator declares paper mode.
- Watch scan sync failures and duplicate results. A duplicate after retry is
  expected; repeated rejected scans mean scope, pass or checkpoint setup is wrong.
- Keep a manual search path for dead phones, with identity checked by staff.

## During the event

- Admin dashboard watches inside count, open breaks, overdue breaks, duty
  no-shows, help tickets and notification failures.
- Break overtime goes to the volunteer and manager first; admin escalation is
  for unresolved cases, not every late return.
- Room changes go through the room plan workflow so capacity is rechecked.
- Emergency messages use the app plus venue announcement procedure. Push alone
  is not a safety system.

## Scoring and results

- Confirm every investigator/judge assignment before the round opens.
- Monitor pending scores by panel. Do not publish the leaderboard early.
- Score corrections use the audited reopen workflow with a reason.
- Export final scores and keep the approval record with the results.

## After the event

- Export attendance, scores, break report, incidents and audit log.
- Revoke temporary permission overrides and staff access that is no longer needed.
- Delete or archive personal data according to the decision made before the event.
- Record what failed: login, Wi-Fi, scanners, notifications, rooms and staffing.
