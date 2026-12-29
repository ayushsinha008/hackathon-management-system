-- Default deny: every public table gets RLS. Policies below open only the rows
-- a role needs; sensitive writes go through checked RPC functions.
do $$
declare
  table_name text;
begin
  for table_name in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security', table_name);
  end loop;
end $$;

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

create or replace function current_profile_id()
returns uuid
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select id from profiles where auth_user_id = auth.uid()
$$;

create or replace function current_app_role()
returns app_role
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select role from profiles where auth_user_id = auth.uid()
$$;

create or replace function my_team_id()
returns uuid
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select team_id from profiles where auth_user_id = auth.uid()
$$;

create or replace function has_permission(permission_name text)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce((
    select case
      when exists (
        select 1 from user_permission_overrides o
        where o.user_id = p.id
          and o.permission_key = permission_name
          and o.effect = 'deny'
          and (o.expires_at is null or o.expires_at > now())
      ) then false
      when exists (
        select 1 from user_permission_overrides o
        where o.user_id = p.id
          and o.permission_key = permission_name
          and o.effect = 'grant'
          and (o.expires_at is null or o.expires_at > now())
      ) then true
      else exists (
        select 1 from role_permissions rp
        where rp.role = p.role and rp.permission_key = permission_name
      )
    end
    from profiles p
    where p.auth_user_id = auth.uid()
  ), false)
$$;

create or replace function is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select coalesce(current_app_role() in ('admin', 'super_admin'), false)
$$;

create or replace function has_scope(scope_name text, target_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, auth, pg_temp
as $$
  select is_admin() or exists (
    select 1
    from scope_assignments s
    where s.user_id = current_profile_id()
      and s.scope_type = scope_name
      and s.scope_id = target_id
      and (s.starts_at is null or s.starts_at <= now())
      and (s.ends_at is null or s.ends_at > now())
  )
$$;

-- Link a confirmed login to the pre-imported profile with the same email.
-- Email confirmation (or Google sign-in) must stay enabled; otherwise anyone
-- could claim another person's imported profile by registering their email.
create or replace function link_profile_on_login()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  if new.email_confirmed_at is not null then
    update profiles
    set auth_user_id = new.id, updated_at = now()
    where lower(email) = lower(new.email) and auth_user_id is null;
  end if;
  return new;
end;
$$;

create trigger link_profile_after_auth_change
after insert or update of email_confirmed_at on auth.users
for each row execute function link_profile_on_login();

create policy settings_read on event_settings for select to authenticated using (true);
create policy settings_update on event_settings for update to authenticated
  using (has_permission('event:manage')) with check (has_permission('event:manage'));

create policy profiles_read on profiles for select to authenticated
  using (
    id = current_profile_id()
    or (team_id is not null and team_id = my_team_id())
    or has_permission('people:manage')
  );
create policy profiles_manage on profiles for all to authenticated
  using (has_permission('people:manage')) with check (has_permission('people:manage'));

create policy teams_read on teams for select to authenticated
  using (id = my_team_id() or has_permission('team:manage') or has_permission('score:view_all'));
create policy teams_manage on teams for all to authenticated
  using (has_permission('team:manage')) with check (has_permission('team:manage'));

create policy rooms_read on rooms for select to authenticated using (true);
create policy zones_read on zones for select to authenticated using (true);
create policy checkpoints_read on checkpoints for select to authenticated using (true);
create policy schedule_read on schedule_items for select to authenticated using (true);
create policy announcements_read on announcements for select to authenticated using (true);
create policy rounds_read on rounds for select to authenticated using (true);

create policy permissions_read on permissions for select to authenticated using (true);
create policy role_permissions_read on role_permissions for select to authenticated using (true);
create policy overrides_read on user_permission_overrides for select to authenticated
  using (user_id = current_profile_id() or has_permission('permission:manage'));
create policy overrides_manage on user_permission_overrides for all to authenticated
  using (has_permission('permission:manage')) with check (has_permission('permission:manage'));

create policy scopes_read on scope_assignments for select to authenticated
  using (user_id = current_profile_id() or is_admin());
create policy scopes_manage on scope_assignments for all to authenticated
  using (is_admin()) with check (is_admin());

create policy scans_read on scans for select to authenticated
  using (participant_id = current_profile_id() or scanned_by = current_profile_id() or is_admin());

create policy shifts_read on volunteer_shifts for select to authenticated
  using (user_id = current_profile_id() or has_permission('volunteer:manage'));
create policy shifts_manage on volunteer_shifts for all to authenticated
  using (has_permission('volunteer:manage')) with check (has_permission('volunteer:manage'));
create policy duty_read on duty_logs for select to authenticated
  using (user_id = current_profile_id() or has_permission('volunteer:manage'));
create policy breaks_read on breaks for select to authenticated
  using (user_id = current_profile_id() or has_permission('volunteer:manage'));
create policy allowances_read on break_allowances for select to authenticated
  using (user_id = current_profile_id() or has_permission('break:approve'));

create policy assignments_read on scoring_assignments for select to authenticated
  using (scorer_id = current_profile_id() or has_permission('score:view_all'));
create policy scores_read on scores for select to authenticated
  using (scorer_id = current_profile_id() or has_permission('score:view_all'));

create policy submissions_read on submissions for select to authenticated
  using (team_id = my_team_id() or has_permission('submission:manage') or has_permission('score:view_all'));
create policy submissions_write on submissions for insert to authenticated
  with check (
    team_id = my_team_id()
    and (
      (select submissions_deadline from event_settings where id) is null
      or now() <= (select submissions_deadline from event_settings where id)
    )
  );
create policy submissions_update on submissions for update to authenticated
  using (team_id = my_team_id() or has_permission('submission:manage'))
  with check (team_id = my_team_id() or has_permission('submission:manage'));

create policy notifications_read on notifications for select to authenticated
  using (
    has_permission('notify:send')
    or exists (
      select 1 from notification_recipients r
      where r.notification_id = notifications.id and r.user_id = current_profile_id()
    )
  );
create policy recipients_read on notification_recipients for select to authenticated
  using (user_id = current_profile_id() or has_permission('notify:send'));
create policy recipients_mark_read on notification_recipients for update to authenticated
  using (user_id = current_profile_id()) with check (user_id = current_profile_id());

create policy push_read on push_subscriptions for select to authenticated
  using (user_id = current_profile_id());
create policy push_write on push_subscriptions for insert to authenticated
  with check (user_id = current_profile_id());
create policy push_delete on push_subscriptions for delete to authenticated
  using (user_id = current_profile_id());

create policy tickets_read on help_tickets for select to authenticated
  using (
    raised_by = current_profile_id()
    or (team_id is not null and team_id = my_team_id())
    or assigned_to = current_profile_id()
    or is_admin()
  );
create policy tickets_create on help_tickets for insert to authenticated
  with check (raised_by = current_profile_id());
create policy tickets_update on help_tickets for update to authenticated
  using (assigned_to = current_profile_id() or is_admin())
  with check (assigned_to = current_profile_id() or is_admin());

create policy audit_read on audit_log for select to authenticated
  using (has_permission('audit:view'));

-- History is append-only through the app. Even admins get no update/delete policy.
create or replace function log_sensitive_change()
returns trigger
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
begin
  insert into audit_log (actor_id, action, entity, entity_id, before_data, after_data)
  values (
    current_profile_id(),
    lower(tg_op),
    tg_table_name,
    coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id')),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_profiles after insert or update or delete on profiles
for each row execute function log_sensitive_change();
create trigger audit_permission_overrides after insert or update or delete on user_permission_overrides
for each row execute function log_sensitive_change();
create trigger audit_event_settings after update on event_settings
for each row execute function log_sensitive_change();
create trigger audit_scoring_assignments after insert or update or delete on scoring_assignments
for each row execute function log_sensitive_change();
create trigger audit_scores after insert or update or delete on scores
for each row execute function log_sensitive_change();

revoke execute on function current_profile_id(), current_app_role(), my_team_id(),
  has_permission(text), is_admin(), has_scope(text, uuid) from public;
grant execute on function current_profile_id(), current_app_role(), my_team_id(),
  has_permission(text), is_admin(), has_scope(text, uuid) to authenticated, service_role;
