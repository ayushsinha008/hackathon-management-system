create or replace function break_used_minutes(person uuid, at_time timestamptz default now())
returns numeric
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(sum(extract(epoch from (coalesce(ended_at, at_time) - started_at)) / 60), 0)
  from breaks
  where user_id = person
$$;

create or replace function break_budget_minutes(person uuid)
returns numeric
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select (select break_budget_minutes from event_settings where id)
    + coalesce((select sum(extra_minutes) from break_allowances where user_id = person), 0)
$$;

create or replace function record_scans(batch jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  item jsonb;
  result jsonb := '[]'::jsonb;
  scanner uuid := current_profile_id();
  checkpoint checkpoints%rowtype;
  participant profiles%rowtype;
  scan_time timestamptz;
begin
  if scanner is null or not has_permission('checkin:scan') then
    raise exception 'checkin:scan permission required' using errcode = '42501';
  end if;
  if jsonb_typeof(batch) <> 'array' or jsonb_array_length(batch) > 100 then
    raise exception 'batch must contain at most 100 scans';
  end if;

  for item in select * from jsonb_array_elements(batch)
  loop
    begin
      select * into checkpoint from checkpoints where id = (item ->> 'checkpointId')::uuid;
      select * into participant from profiles where id = (item ->> 'participantId')::uuid;
      scan_time := (item ->> 'scannedAt')::timestamptz;

      if checkpoint.id is null or not checkpoint.active then
        raise exception 'checkpoint is missing or inactive';
      end if;
      if participant.id is null or participant.pass_revoked_at is not null then
        raise exception 'participant pass is missing or revoked';
      end if;
      if checkpoint.kind <> (item ->> 'kind')::scan_kind then
        raise exception 'scan kind does not match checkpoint';
      end if;
      if not (has_scope('gate', checkpoint.id)
              or (checkpoint.zone_id is not null and has_scope('zone', checkpoint.zone_id))) then
        raise exception 'scanner is not assigned to this checkpoint' using errcode = '42501';
      end if;
      if scan_time > now() + interval '15 minutes' or scan_time < now() - interval '7 days' then
        raise exception 'scan timestamp is outside the accepted window';
      end if;

      insert into scans (event_id, participant_id, checkpoint_id, kind, scanned_at, scanned_by)
      values (
        (item ->> 'eventId')::uuid,
        participant.id,
        checkpoint.id,
        checkpoint.kind,
        scan_time,
        scanner
      );
      result := result || jsonb_build_object('eventId', item ->> 'eventId', 'status', 'accepted');
    exception
      when unique_violation then
        result := result || jsonb_build_object(
          'eventId', item ->> 'eventId', 'status', 'duplicate',
          'reason', 'scan already recorded or claim already used'
        );
      when others then
        result := result || jsonb_build_object(
          'eventId', item ->> 'eventId', 'status', 'rejected', 'reason', sqlerrm
        );
    end;
  end loop;
  return result;
end;
$$;

create or replace function start_break(shift uuid)
returns breaks
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  person uuid := current_profile_id();
  created breaks;
begin
  if person is null then raise exception 'login required' using errcode = '42501'; end if;
  if not exists (
    select 1 from volunteer_shifts s
    join duty_logs d on d.shift_id = s.id and d.checked_out_at is null
    where s.id = shift and s.user_id = person and d.user_id = person
      and now() between s.starts_at - interval '30 minutes' and s.ends_at
  ) then
    raise exception 'volunteer is not checked in for this shift';
  end if;
  if exists (select 1 from breaks where user_id = person and ended_at is null) then
    raise exception 'a break is already open';
  end if;
  if break_used_minutes(person) >= break_budget_minutes(person) then
    raise exception 'break budget is exhausted';
  end if;
  insert into breaks (user_id, shift_id) values (person, shift) returning * into created;
  return created;
end;
$$;

create or replace function end_break(break_id uuid)
returns breaks
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  updated breaks;
begin
  update breaks
  set ended_at = now()
  where id = break_id
    and ended_at is null
    and (user_id = current_profile_id() or has_permission('volunteer:manage'))
  returning * into updated;
  if updated.id is null then raise exception 'open break not found'; end if;
  return updated;
end;
$$;

create or replace function approve_extra_break(person uuid, minutes int, reason text)
returns break_allowances
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  created break_allowances;
begin
  if not has_permission('break:approve') then
    raise exception 'break:approve permission required' using errcode = '42501';
  end if;
  insert into break_allowances (user_id, extra_minutes, reason, approved_by)
  values (person, minutes, reason, current_profile_id())
  returning * into created;
  return created;
end;
$$;

create or replace function create_notification(
  p_title text,
  p_body text,
  p_audience jsonb,
  p_scheduled_at timestamptz default null,
  p_emergency boolean default false
)
returns uuid
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  notification_id uuid;
begin
  if not has_permission('notify:send') then
    raise exception 'notify:send permission required' using errcode = '42501';
  end if;

  insert into notifications (title, body, audience, emergency, scheduled_at, created_by)
  values (p_title, p_body, coalesce(p_audience, '{}'::jsonb), p_emergency, p_scheduled_at, current_profile_id())
  returning id into notification_id;

  insert into notification_recipients (notification_id, user_id)
  select notification_id, p.id
  from profiles p
  left join teams t on t.id = p.team_id
  left join rooms r on r.id = t.room_id
  where
    (not (p_audience ? 'roles') or p.role::text in (
      select jsonb_array_elements_text(p_audience -> 'roles')))
    and (not (p_audience ? 'teamIds') or p.team_id::text in (
      select jsonb_array_elements_text(p_audience -> 'teamIds')))
    and (not (p_audience ? 'userIds') or p.id::text in (
      select jsonb_array_elements_text(p_audience -> 'userIds')))
    and (not (p_audience ? 'zoneIds') or r.zone_id::text in (
      select jsonb_array_elements_text(p_audience -> 'zoneIds'))
      or exists (
        select 1 from volunteer_shifts s
        where s.user_id = p.id and s.zone_id::text in (
          select jsonb_array_elements_text(p_audience -> 'zoneIds'))))
    and (not (p_audience ? 'shiftIds') or exists (
      select 1 from volunteer_shifts s
      where s.user_id = p.id and s.id::text in (
        select jsonb_array_elements_text(p_audience -> 'shiftIds'))))
    and (not (p_audience ? 'checkedIn') or (
      select coalesce((
        select s.kind = 'entry' from scans s
        where s.participant_id = p.id and s.kind in ('entry', 'exit')
        order by s.scanned_at desc limit 1
      ), false)
    ) = (p_audience ->> 'checkedIn')::boolean)
    and (not (p_audience ? 'onBreak') or exists (
      select 1 from breaks b where b.user_id = p.id and b.ended_at is null
    ) = (p_audience ->> 'onBreak')::boolean)
  on conflict do nothing;

  insert into outbox_jobs (kind, payload, dedupe_key, run_at)
  values (
    'notification',
    jsonb_build_object('notificationId', notification_id),
    'notification:' || notification_id,
    coalesce(p_scheduled_at, now())
  )
  on conflict (dedupe_key) do nothing;

  return notification_id;
end;
$$;

create or replace function submit_score(assignment uuid, score_values jsonb, score_remarks text default null)
returns scores
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  a scoring_assignments%rowtype;
  r rounds%rowtype;
  criterion jsonb;
  total numeric := 0;
  weight_total numeric := 0;
  value numeric;
  created scores;
begin
  select * into a from scoring_assignments where id = assignment;
  if a.id is null or a.scorer_id <> current_profile_id() then
    raise exception 'score assignment not found for this user' using errcode = '42501';
  end if;
  if exists (
    select 1 from profiles p where p.id = a.scorer_id and p.team_id = a.team_id
  ) then
    raise exception 'a scorer cannot score their own team';
  end if;
  select * into r from rounds where id = a.round_id;
  if (r.starts_at is not null and now() < r.starts_at)
     or (r.ends_at is not null and now() > r.ends_at) then
    raise exception 'scoring round is not open';
  end if;

  for criterion in select * from jsonb_array_elements(r.criteria)
  loop
    value := (score_values ->> (criterion ->> 'key'))::numeric;
    if value is null or value < 0 or value > (criterion ->> 'maxScore')::numeric then
      raise exception 'score % is outside its allowed range', criterion ->> 'key';
    end if;
    total := total + (value / (criterion ->> 'maxScore')::numeric)
      * (criterion ->> 'weightPercent')::numeric;
    weight_total := weight_total + (criterion ->> 'weightPercent')::numeric;
  end loop;
  if weight_total <> 100 then
    raise exception 'round criteria weights must add up to 100';
  end if;

  insert into scores (
    assignment_id, scorer_id, team_id, round_id, panel, criteria, total, remarks
  ) values (
    a.id, a.scorer_id, a.team_id, a.round_id, a.panel, score_values, total, score_remarks
  ) returning * into created;
  return created;
end;
$$;

create or replace function get_leaderboard(target_round uuid)
returns table (team_id uuid, team_name text, final_score numeric, rank bigint)
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if not has_permission('score:view_all')
     and not (select leaderboard_visible from event_settings where id) then
    raise exception 'leaderboard is not visible yet' using errcode = '42501';
  end if;
  return query
  with panel_scores as (
    select
      s.team_id,
      avg(s.total) filter (where s.panel = 'investigator') as investigator_score,
      avg(s.total) filter (where s.panel = 'judge') as judge_score
    from scores s
    where s.round_id = target_round
    group by s.team_id
  ), final as (
    select
      p.team_id,
      t.name,
      (
        coalesce(p.investigator_score, 0) * r.investigator_weight
        + coalesce(p.judge_score, 0) * r.judge_weight
      ) / nullif(
        (case when p.investigator_score is null then 0 else r.investigator_weight end)
        + (case when p.judge_score is null then 0 else r.judge_weight end),
        0
      ) as score
    from panel_scores p
    join teams t on t.id = p.team_id
    join rounds r on r.id = target_round
  )
  select f.team_id, f.name, round(f.score, 2), rank() over (order by f.score desc)
  from final f
  order by f.score desc, f.name;
end;
$$;

create or replace function apply_room_plan(plan jsonb)
returns int
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  planned_teams int;
  total_teams int;
begin
  if not has_permission('team:manage') then
    raise exception 'team:manage permission required' using errcode = '42501';
  end if;
  if jsonb_typeof(plan) <> 'array' then raise exception 'plan must be an array'; end if;

  select count(distinct item ->> 'teamId') into planned_teams
  from jsonb_array_elements(plan) item;
  select count(*) into total_teams from teams;
  if planned_teams <> total_teams or jsonb_array_length(plan) <> total_teams then
    raise exception 'room plan must include every team exactly once';
  end if;

  if exists (
    select 1
    from (
      select (item ->> 'roomId')::uuid as room_id, sum(member_count) as people
      from jsonb_array_elements(plan) item
      join lateral (
        select count(*) as member_count from profiles p
        where p.team_id = (item ->> 'teamId')::uuid
      ) members on true
      group by (item ->> 'roomId')::uuid
    ) load
    join rooms r on r.id = load.room_id
    where not r.active or load.people > r.capacity
  ) then
    raise exception 'room plan exceeds a room capacity or uses an inactive room';
  end if;

  update teams t
  set room_id = (item ->> 'roomId')::uuid
  from jsonb_array_elements(plan) item
  where t.id = (item ->> 'teamId')::uuid;
  return total_teams;
end;
$$;

revoke execute on function break_used_minutes(uuid, timestamptz), break_budget_minutes(uuid),
  record_scans(jsonb), start_break(uuid), end_break(uuid),
  approve_extra_break(uuid, int, text),
  create_notification(text, text, jsonb, timestamptz, boolean),
  submit_score(uuid, jsonb, text), get_leaderboard(uuid), apply_room_plan(jsonb) from public;
grant execute on function record_scans(jsonb), start_break(uuid), end_break(uuid),
  approve_extra_break(uuid, int, text),
  create_notification(text, text, jsonb, timestamptz, boolean),
  submit_score(uuid, jsonb, text), get_leaderboard(uuid), apply_room_plan(jsonb)
  to authenticated, service_role;
