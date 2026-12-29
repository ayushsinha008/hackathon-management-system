create or replace function enqueue_system_notification(
  p_title text,
  p_body text,
  recipient_ids uuid[],
  p_dedupe_key text,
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
  if exists (select 1 from outbox_jobs where dedupe_key = p_dedupe_key) then
    return null;
  end if;
  insert into notifications (title, body, audience, emergency)
  values (p_title, p_body, jsonb_build_object('system', true), p_emergency)
  returning id into notification_id;
  insert into notification_recipients (notification_id, user_id)
  select notification_id, recipient
  from unnest(coalesce(recipient_ids, '{}'::uuid[])) recipient
  on conflict do nothing;
  insert into outbox_jobs (kind, payload, dedupe_key)
  values ('notification', jsonb_build_object('notificationId', notification_id), p_dedupe_key)
  on conflict (dedupe_key) do nothing;
  return notification_id;
end;
$$;

create or replace function admin_profile_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(array_agg(id), '{}'::uuid[])
  from profiles where role in ('admin', 'super_admin')
$$;

create or replace function run_minute_jobs(batch_size int default 200)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  row_data record;
  alerts_created int := 0;
  claimed jsonb;
  warning_minutes int := (select break_warning_remaining_minutes from event_settings where id);
begin
  -- Break warning: total split-break budget is nearly used.
  for row_data in
    select b.*
    from breaks b
    where b.ended_at is null
      and b.warning_sent_at is null
      and break_budget_minutes(b.user_id) - break_used_minutes(b.user_id) <= warning_minutes
      and break_budget_minutes(b.user_id) - break_used_minutes(b.user_id) > 0
  loop
    perform enqueue_system_notification(
      'Break ending soon',
      'Your total volunteer break budget is almost used. Please return to duty.',
      array[row_data.user_id],
      'break-warning:' || row_data.id
    );
    update breaks set warning_sent_at = now() where id = row_data.id;
    alerts_created := alerts_created + 1;
  end loop;

  -- Overtime: volunteer and reporting manager are told.
  for row_data in
    select b.*, s.manager_id
    from breaks b
    left join volunteer_shifts s on s.id = b.shift_id
    where b.ended_at is null
      and b.overtime_sent_at is null
      and break_used_minutes(b.user_id) >= break_budget_minutes(b.user_id)
  loop
    perform enqueue_system_notification(
      'Break time over',
      'Your volunteer break budget is over. Please return to duty or contact your admin.',
      array_remove(array[row_data.user_id, row_data.manager_id], null),
      'break-overtime:' || row_data.id,
      true
    );
    update breaks set overtime_sent_at = now() where id = row_data.id;
    alerts_created := alerts_created + 1;
  end loop;

  -- Escalation if the volunteer is still away 15 minutes after overtime.
  for row_data in
    select b.*
    from breaks b
    where b.ended_at is null
      and b.overtime_sent_at is not null
      and b.overtime_sent_at <= now() - interval '15 minutes'
      and b.escalation_sent_at is null
  loop
    perform enqueue_system_notification(
      'Volunteer still on break',
      'A volunteer is still on break 15 minutes after the overtime alert.',
      admin_profile_ids(),
      'break-escalation:' || row_data.id,
      true
    );
    update breaks set escalation_sent_at = now() where id = row_data.id;
    alerts_created := alerts_created + 1;
  end loop;

  -- Duty no-show.
  for row_data in
    select s.*
    from volunteer_shifts s
    where s.starts_at <= now() - interval '10 minutes'
      and s.ends_at > now()
      and s.no_show_alerted_at is null
      and not exists (select 1 from duty_logs d where d.shift_id = s.id)
  loop
    perform enqueue_system_notification(
      'Volunteer has not checked in',
      'A scheduled volunteer shift started more than 10 minutes ago without check-in.',
      array_remove(admin_profile_ids() || row_data.manager_id, null),
      'duty-no-show:' || row_data.id,
      true
    );
    update volunteer_shifts set no_show_alerted_at = now() where id = row_data.id;
    alerts_created := alerts_created + 1;
  end loop;

  with due as (
    select id
    from outbox_jobs
    where run_at <= now()
      and (
        status = 'pending'
        or (status = 'processing' and locked_at < now() - interval '10 minutes')
      )
    order by run_at, created_at
    limit greatest(1, least(batch_size, 500))
    for update skip locked
  ), claimed_rows as (
    update outbox_jobs j
    set status = 'processing', attempts = attempts + 1, locked_at = now()
    from due
    where j.id = due.id
    returning j.id, j.kind, j.payload, j.attempts
  )
  select coalesce(jsonb_agg(to_jsonb(claimed_rows)), '[]'::jsonb) into claimed
  from claimed_rows;

  return jsonb_build_object('alertsCreated', alerts_created, 'claimed', claimed);
end;
$$;

create or replace function complete_outbox_job(job_id uuid)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  job outbox_jobs%rowtype;
begin
  update outbox_jobs
  set status = 'done', completed_at = now(), locked_at = null, last_error = null
  where id = job_id
  returning * into job;
  if job.kind = 'notification' and job.payload ? 'notificationId' then
    update notifications
    set sent_at = coalesce(sent_at, now())
    where id = (job.payload ->> 'notificationId')::uuid;
  end if;
end;
$$;

create or replace function fail_outbox_job(job_id uuid, error_message text)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  update outbox_jobs
  set
    status = case when attempts >= 8 then 'dead'::outbox_status else 'pending'::outbox_status end,
    run_at = now() + make_interval(mins => least(60, attempts * attempts)),
    locked_at = null,
    last_error = left(error_message, 1000)
  where id = job_id;
end;
$$;

revoke execute on function enqueue_system_notification(text, text, uuid[], text, boolean),
  admin_profile_ids(), run_minute_jobs(int), complete_outbox_job(uuid),
  fail_outbox_job(uuid, text) from public, anon, authenticated;
grant execute on function run_minute_jobs(int), complete_outbox_job(uuid),
  fail_outbox_job(uuid, text) to service_role;
