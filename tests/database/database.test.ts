import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { beforeEach, describe, expect, test } from "vitest";

let db: PGlite;
const id = (n: number) => `00000000-0000-0000-0000-${String(n).padStart(12, "0")}`;
const [ADMIN, VOLUNTEER, INVESTIGATOR, PLAYER_A, PLAYER_A2, PLAYER_B] = [1, 2, 3, 4, 5, 6].map(id);
const [AUTH_ADMIN, AUTH_VOLUNTEER, AUTH_INVESTIGATOR, AUTH_A, AUTH_A2, AUTH_B] =
  [101, 102, 103, 104, 105, 106].map(id);
const [TEAM_A, TEAM_B, ROOM_1, ROOM_2, GATE, MEAL, OTHER_GATE, ZONE, SHIFT, ROUND, ASSIGNMENT] =
  [201, 202, 211, 212, 221, 222, 223, 231, 241, 251, 261].map(id);

async function as<T = Record<string, unknown>>(authId: string, sql: string, params: unknown[] = []) {
  await db.exec(`set role authenticated; set app.uid = '${authId}'`);
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.exec("reset role; reset app.uid");
  }
}

beforeEach(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated, service_role;
    create table auth.users (id uuid primary key, email text, email_confirmed_at timestamptz);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('app.uid', true), '')::uuid $$;
  `);

  const migrations = readdirSync("supabase/migrations")
    .sort()
    .filter((name) => !name.startsWith("0005"));
  for (const migration of migrations) {
    await db.exec(readFileSync(`supabase/migrations/${migration}`, "utf8"));
  }

  await db.exec(`
    insert into zones (id, name) values ('${ZONE}', 'Main hall');
    insert into rooms (id, name, zone_id, capacity, accessible) values
      ('${ROOM_1}', 'Lab 1', '${ZONE}', 2, true),
      ('${ROOM_2}', 'Lab 2', '${ZONE}', 1, false);
    insert into teams (id, name) values ('${TEAM_A}', 'Alpha'), ('${TEAM_B}', 'Beta');
    insert into profiles (id, email, full_name, role, team_id) values
      ('${ADMIN}', 'admin@example.com', 'Admin', 'admin', null),
      ('${VOLUNTEER}', 'volunteer@example.com', 'Volunteer', 'volunteer', null),
      ('${INVESTIGATOR}', 'investigator@example.com', 'Investigator', 'investigator', null),
      ('${PLAYER_A}', 'a@example.com', 'Asha', 'participant', '${TEAM_A}'),
      ('${PLAYER_A2}', 'a2@example.com', 'Aman', 'participant', '${TEAM_A}'),
      ('${PLAYER_B}', 'b@example.com', 'Bina', 'participant', '${TEAM_B}');
    insert into auth.users (id, email, email_confirmed_at) values
      ('${AUTH_ADMIN}', 'admin@example.com', now()),
      ('${AUTH_VOLUNTEER}', 'volunteer@example.com', now()),
      ('${AUTH_INVESTIGATOR}', 'investigator@example.com', now()),
      ('${AUTH_A}', 'a@example.com', now()),
      ('${AUTH_A2}', 'a2@example.com', now()),
      ('${AUTH_B}', 'b@example.com', now());
    insert into checkpoints (id, name, kind, zone_id) values
      ('${GATE}', 'Main gate', 'entry', '${ZONE}'),
      ('${MEAL}', 'Lunch', 'meal', '${ZONE}'),
      ('${OTHER_GATE}', 'Side gate', 'entry', null);
    insert into scope_assignments (user_id, scope_type, scope_id) values
      ('${VOLUNTEER}', 'gate', '${GATE}'),
      ('${VOLUNTEER}', 'gate', '${MEAL}');
    insert into volunteer_shifts (id, user_id, zone_id, manager_id, starts_at, ends_at)
      values ('${SHIFT}', '${VOLUNTEER}', '${ZONE}', '${ADMIN}', now() - interval '1 hour', now() + interval '5 hours');
    insert into duty_logs (shift_id, user_id) values ('${SHIFT}', '${VOLUNTEER}');
    insert into rounds (id, name, criteria) values (
      '${ROUND}', 'Round 1',
      '[{"key":"idea","weightPercent":40,"maxScore":10},{"key":"build","weightPercent":60,"maxScore":20}]'::jsonb
    );
    insert into scoring_assignments (id, scorer_id, team_id, round_id, panel)
      values ('${ASSIGNMENT}', '${INVESTIGATOR}', '${TEAM_A}', '${ROUND}', 'investigator');
  `);
}, 60_000);

describe("access control", () => {
  test("participants see their own team, not everyone", async () => {
    expect(await as(AUTH_A, "select id from profiles")).toHaveLength(2);
    expect(await as(AUTH_A, "select id from teams")).toHaveLength(1);
  });

  test("a per-user deny override beats the admin role", async () => {
    await db.exec(`
      insert into user_permission_overrides (user_id, permission_key, effect, reason)
      values ('${ADMIN}', 'notify:send', 'deny', 'test');
    `);
    const rows = await as<{ has_permission: boolean }>(
      AUTH_ADMIN,
      "select has_permission('notify:send')",
    );
    expect(rows[0].has_permission).toBe(false);
    await expect(
      as(AUTH_ADMIN, "select create_notification('Hi', 'Body', '{}'::jsonb)"),
    ).rejects.toThrow(/permission required/);
  });
});

describe("QR scans", () => {
  const scan = (n: number, checkpointId: string, kind: string) => ({
    eventId: id(1000 + n),
    participantId: PLAYER_A,
    checkpointId,
    kind,
    scannedAt: new Date().toISOString(),
  });

  test("retries and second meal claims are duplicates; unassigned gates are rejected", async () => {
    const record = async (scans: unknown[]) =>
      (
        await as<{ record_scans: Array<{ status: string }> }>(
          AUTH_VOLUNTEER,
          "select record_scans($1::jsonb)",
          [JSON.stringify(scans)],
        )
      )[0].record_scans.map((row) => row.status);

    expect(await record([scan(1, GATE, "entry")])).toEqual(["accepted"]);
    expect(await record([scan(1, GATE, "entry")])).toEqual(["duplicate"]);
    expect(await record([scan(2, MEAL, "meal")])).toEqual(["accepted"]);
    expect(await record([scan(3, MEAL, "meal")])).toEqual(["duplicate"]);
    expect(await record([scan(4, OTHER_GATE, "entry")])).toEqual(["rejected"]);
  });
});

describe("volunteer breaks and jobs", () => {
  test("warning, overtime, exhausted budget and approved extra time", async () => {
    const started = await as<{ id: string }>(AUTH_VOLUNTEER, "select * from start_break($1)", [
      SHIFT,
    ]);
    const breakId = started[0].id;

    await db.exec(`update breaks set started_at = now() - interval '110 minutes' where id = '${breakId}'`);
    await db.exec("select run_minute_jobs(50)");
    let notices = await db.query<{ title: string }>(
      "select n.title from notifications n join notification_recipients r on r.notification_id = n.id where r.user_id = $1",
      [VOLUNTEER],
    );
    expect(notices.rows.map((row) => row.title)).toContain("Break ending soon");

    await db.exec(`update breaks set started_at = now() - interval '121 minutes' where id = '${breakId}'`);
    await db.exec("select run_minute_jobs(50)");
    notices = await db.query(
      "select n.title from notifications n join notification_recipients r on r.notification_id = n.id where r.user_id = $1",
      [VOLUNTEER],
    );
    expect(notices.rows.map((row) => row.title)).toContain("Break time over");

    await as(AUTH_VOLUNTEER, "select * from end_break($1)", [breakId]);
    await expect(as(AUTH_VOLUNTEER, "select * from start_break($1)", [SHIFT])).rejects.toThrow(
      /budget is exhausted/,
    );

    await as(AUTH_ADMIN, "select * from approve_extra_break($1, 30, 'medical')", [VOLUNTEER]);
    await expect(as(AUTH_VOLUNTEER, "select * from start_break($1)", [SHIFT])).resolves.toHaveLength(1);
  });
});

describe("scoring, rooms and notifications", () => {
  test("weighted score is stored and leaderboard stays hidden until published", async () => {
    const rows = await as<{ total: string }>(
      AUTH_INVESTIGATOR,
      "select * from submit_score($1, $2::jsonb, 'good')",
      [ASSIGNMENT, JSON.stringify({ idea: 8, build: 15 })],
    );
    expect(Number(rows[0].total)).toBe(77);
    await expect(as(AUTH_A, "select * from get_leaderboard($1)", [ROUND])).rejects.toThrow(
      /not visible/,
    );
    await db.exec("update event_settings set leaderboard_visible = true");
    const board = await as<{ team_name: string; final_score: string }>(
      AUTH_A,
      "select * from get_leaderboard($1)",
      [ROUND],
    );
    expect(board[0]).toMatchObject({ team_name: "Alpha" });
    expect(Number(board[0].final_score)).toBe(77);
  });

  test("room plan is transactional and cannot exceed capacity", async () => {
    const valid = [
      { teamId: TEAM_A, roomId: ROOM_1 },
      { teamId: TEAM_B, roomId: ROOM_2 },
    ];
    await as(AUTH_ADMIN, "select apply_room_plan($1::jsonb)", [JSON.stringify(valid)]);
    const invalid = [
      { teamId: TEAM_A, roomId: ROOM_2 },
      { teamId: TEAM_B, roomId: ROOM_2 },
    ];
    await expect(
      as(AUTH_ADMIN, "select apply_room_plan($1::jsonb)", [JSON.stringify(invalid)]),
    ).rejects.toThrow(/capacity/);
    const teams = await db.query<{ room_id: string }>("select room_id from teams where id = $1", [
      TEAM_A,
    ]);
    expect(teams.rows[0].room_id).toBe(ROOM_1);
  });

  test("custom notification resolves to a recipient snapshot", async () => {
    await as(AUTH_VOLUNTEER, "select record_scans($1::jsonb)", [
      JSON.stringify([
        {
          eventId: id(2001),
          participantId: PLAYER_A,
          checkpointId: GATE,
          kind: "entry",
          scannedAt: new Date().toISOString(),
        },
      ]),
    ]);
    const created = await as<{ create_notification: string }>(
      AUTH_ADMIN,
      "select create_notification('Lunch', 'Go now', $1::jsonb)",
      [JSON.stringify({ roles: ["participant"], checkedIn: true })],
    );
    const recipients = await db.query<{ user_id: string }>(
      "select user_id from notification_recipients where notification_id = $1",
      [created[0].create_notification],
    );
    expect(recipients.rows.map((row) => row.user_id)).toEqual([PLAYER_A]);
  });
});
