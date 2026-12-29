-- gen_random_uuid() is built into modern Postgres; no extension is required.
create type app_role as enum (
  'super_admin', 'admin', 'volunteer', 'investigator', 'judge', 'mentor', 'participant'
);
create type scan_kind as enum ('entry', 'exit', 'meal', 'swag', 'session');
create type permission_effect as enum ('grant', 'deny');
create type outbox_status as enum ('pending', 'processing', 'done', 'dead');

create table event_settings (
  id boolean primary key default true check (id),
  name text not null default 'Hackathon',
  starts_at timestamptz,
  ends_at timestamptz,
  team_min_size int not null default 1 check (team_min_size > 0),
  team_max_size int not null default 4 check (team_max_size >= team_min_size),
  break_budget_minutes int not null default 120 check (break_budget_minutes > 0),
  break_warning_remaining_minutes int not null default 15
    check (break_warning_remaining_minutes >= 0),
  submissions_deadline timestamptz,
  leaderboard_visible boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into event_settings (id) values (true);

create table zones (
  id uuid primary key default gen_random_uuid(),
  name text not null unique
);

create table rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  zone_id uuid references zones(id),
  capacity int not null check (capacity > 0),
  accessible boolean not null default false,
  active boolean not null default true
);

create table teams (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  table_no text,
  room_id uuid references rooms(id),
  problem_statement text,
  locked boolean not null default false,
  created_at timestamptz not null default now()
);

-- A profile can be imported before the person has a login. auth_user_id is
-- linked only after Supabase confirms that the login owns the same email.
create table profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  email text not null,
  full_name text not null,
  phone text,
  college text,
  role app_role not null default 'participant',
  team_id uuid references teams(id) on delete set null,
  registration_status text not null default 'registered'
    check (registration_status in ('invited', 'registered', 'waitlisted', 'rejected', 'checked_in')),
  pass_version int not null default 1 check (pass_version > 0),
  pass_revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index profiles_email_unique on profiles (lower(email));
create index profiles_team_idx on profiles(team_id);
create index profiles_role_idx on profiles(role);

alter table teams add column leader_id uuid references profiles(id) on delete set null;

create table permissions (
  key text primary key,
  description text not null
);

create table role_permissions (
  role app_role not null,
  permission_key text not null references permissions(key) on delete cascade,
  primary key (role, permission_key)
);

create table user_permission_overrides (
  user_id uuid not null references profiles(id) on delete cascade,
  permission_key text not null references permissions(key) on delete cascade,
  effect permission_effect not null,
  expires_at timestamptz,
  reason text,
  granted_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  primary key (user_id, permission_key)
);

-- Scope is separate from permission: "can scan" plus "only at Gate 2".
create table scope_assignments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  scope_type text not null check (scope_type in ('gate', 'zone', 'room', 'team', 'round')),
  scope_id uuid not null,
  starts_at timestamptz,
  ends_at timestamptz,
  unique (user_id, scope_type, scope_id)
);
create index scope_assignments_user_idx on scope_assignments(user_id, scope_type);

create table checkpoints (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind scan_kind not null,
  zone_id uuid references zones(id),
  active boolean not null default true
);

create table scans (
  event_id uuid primary key,
  participant_id uuid not null references profiles(id),
  checkpoint_id uuid not null references checkpoints(id),
  kind scan_kind not null,
  scanned_at timestamptz not null,
  received_at timestamptz not null default now(),
  scanned_by uuid not null references profiles(id)
);
create index scans_participant_time_idx on scans(participant_id, scanned_at desc);
create index scans_checkpoint_time_idx on scans(checkpoint_id, scanned_at desc);
-- One meal and one swag claim per person, enforced even under retries/races.
create unique index scans_one_claim_each on scans(participant_id, kind)
  where kind in ('meal', 'swag');

create table volunteer_shifts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  zone_id uuid references zones(id),
  manager_id uuid references profiles(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null check (ends_at > starts_at),
  no_show_alerted_at timestamptz
);
create index volunteer_shifts_user_time_idx on volunteer_shifts(user_id, starts_at);

create table duty_logs (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references volunteer_shifts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  checked_out_at timestamptz
);
create unique index duty_logs_one_open_each on duty_logs(user_id)
  where checked_out_at is null;

create table breaks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  shift_id uuid references volunteer_shifts(id) on delete set null,
  started_at timestamptz not null default now(),
  ended_at timestamptz check (ended_at is null or ended_at >= started_at),
  warning_sent_at timestamptz,
  overtime_sent_at timestamptz,
  escalation_sent_at timestamptz
);
create unique index breaks_one_open_each on breaks(user_id) where ended_at is null;
create index breaks_user_time_idx on breaks(user_id, started_at);

create table break_allowances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  extra_minutes int not null check (extra_minutes > 0),
  reason text not null,
  approved_by uuid not null references profiles(id),
  created_at timestamptz not null default now()
);

create table rounds (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  starts_at timestamptz,
  ends_at timestamptz,
  investigator_weight int not null default 40 check (investigator_weight between 0 and 100),
  judge_weight int not null default 60 check (judge_weight between 0 and 100),
  criteria jsonb not null default '[]'::jsonb,
  check (investigator_weight + judge_weight = 100)
);

create table scoring_assignments (
  id uuid primary key default gen_random_uuid(),
  scorer_id uuid not null references profiles(id) on delete cascade,
  team_id uuid not null references teams(id) on delete cascade,
  round_id uuid not null references rounds(id) on delete cascade,
  panel text not null check (panel in ('investigator', 'judge')),
  unique (scorer_id, team_id, round_id)
);
create index scoring_assignments_scorer_idx on scoring_assignments(scorer_id, round_id);

create table scores (
  id uuid primary key default gen_random_uuid(),
  assignment_id uuid not null unique references scoring_assignments(id) on delete cascade,
  scorer_id uuid not null references profiles(id),
  team_id uuid not null references teams(id),
  round_id uuid not null references rounds(id),
  panel text not null check (panel in ('investigator', 'judge')),
  criteria jsonb not null,
  total numeric(6,2) not null check (total between 0 and 100),
  remarks text,
  locked boolean not null default true,
  version int not null default 1,
  submitted_at timestamptz not null default now()
);
create index scores_team_round_idx on scores(team_id, round_id);

create table submissions (
  team_id uuid primary key references teams(id) on delete cascade,
  github_url text,
  demo_url text,
  description text,
  submitted_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table schedule_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz,
  location text,
  audience_roles app_role[] not null default '{}'
);

create table announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  body text not null,
  audience jsonb not null default '{}'::jsonb,
  emergency boolean not null default false,
  scheduled_at timestamptz,
  sent_at timestamptz,
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);

create table notification_recipients (
  notification_id uuid not null references notifications(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  delivered_at timestamptz,
  read_at timestamptz,
  primary key (notification_id, user_id)
);
create index notification_recipients_user_idx on notification_recipients(user_id);

create table push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  endpoint text not null unique,
  keys jsonb not null,
  created_at timestamptz not null default now()
);

-- Postgres is the queue. No Redis or paid worker is needed at this scale.
create table outbox_jobs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  dedupe_key text not null unique,
  status outbox_status not null default 'pending',
  attempts int not null default 0,
  run_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index outbox_jobs_due_idx on outbox_jobs(status, run_at);

create table help_tickets (
  id uuid primary key default gen_random_uuid(),
  team_id uuid references teams(id),
  raised_by uuid not null references profiles(id),
  category text not null default 'general',
  priority text not null default 'normal' check (priority in ('normal', 'urgent', 'emergency')),
  status text not null default 'open' check (status in ('open', 'assigned', 'resolved')),
  assigned_to uuid references profiles(id),
  description text not null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid references profiles(id),
  action text not null,
  entity text not null,
  entity_id text,
  before_data jsonb,
  after_data jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_entity_idx on audit_log(entity, entity_id, created_at desc);

insert into permissions (key, description) values
  ('event:manage', 'Change event settings'),
  ('people:manage', 'Import and manage people'),
  ('permission:manage', 'Grant or deny permissions'),
  ('team:manage', 'Create, move and merge teams; apply room plans'),
  ('checkin:scan', 'Scan QR passes at assigned checkpoints'),
  ('volunteer:manage', 'Manage shifts and duty'),
  ('break:approve', 'Approve extra volunteer break time'),
  ('score:submit', 'Submit scores for assigned teams'),
  ('score:view_all', 'View all scores and leaderboard'),
  ('notify:send', 'Send custom notifications'),
  ('submission:manage', 'Manage submissions and deadlines'),
  ('report:export', 'Export reports'),
  ('audit:view', 'View audit history')
on conflict (key) do nothing;

insert into role_permissions (role, permission_key)
select 'super_admin', key from permissions
on conflict do nothing;

insert into role_permissions (role, permission_key) values
  ('admin', 'people:manage'), ('admin', 'team:manage'), ('admin', 'checkin:scan'),
  ('admin', 'volunteer:manage'), ('admin', 'break:approve'), ('admin', 'score:view_all'),
  ('admin', 'notify:send'), ('admin', 'submission:manage'), ('admin', 'report:export'),
  ('admin', 'audit:view'),
  ('volunteer', 'checkin:scan'),
  ('investigator', 'score:submit'),
  ('judge', 'score:submit')
on conflict do nothing;
