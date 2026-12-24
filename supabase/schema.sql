-- Clockwork database schema (structure only, no data).
-- Read from the live project (Clocking-Management) on 2026-12-16.
-- To set up a fresh Supabase project: paste this whole file into its SQL Editor and run it once.
--
-- Covers: tables, constraints, indexes, functions, triggers (incl. the sign-up trigger on auth.users),
-- access rules (RLS) on tables and storage, storage buckets, realtime and the timer clean-up job.
-- Not covered (set these in the dashboard): Auth settings (Google sign-in, redirect URLs, SMTP) and email templates
-- (supabase/email-templates/).

set check_function_bodies = off;

create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pg_cron;

create schema if not exists private;
grant usage on schema private to authenticated;

/* ============================== Tables ============================== */

create table public.members (
  id text not null,
  auth_user_id uuid,
  name text not null,
  role text default ''::text not null,
  email text not null,
  color text default '#f97316'::text not null,
  is_admin boolean default false not null,
  created_at timestamp with time zone default now() not null,
  removed_at timestamp with time zone,
  avatar_url text,
  phone text,
  hidden boolean default false not null,
  constraint members_pkey primary key (id),
  constraint members_auth_user_id_key unique (auth_user_id),
  constraint members_email_key unique (email),
  constraint members_auth_user_id_fkey foreign key (auth_user_id) references auth.users(id) on delete set null
);

create table public.items (
  id text not null,
  type text not null,
  parent_id text,
  name text not null,
  description text default ''::text not null,
  status text,
  priority text,
  due date,
  estimate numeric(8,2),
  tags text[] default '{}'::text[] not null,
  assignees text[] default '{}'::text[] not null,
  assigned_by text,
  created_by text,
  billing text,
  archived boolean default false not null,
  snapshot_interval_minutes integer,
  contact_name text,
  contact_email text,
  created_at timestamp with time zone default now() not null,
  budget_hours numeric(8,2),
  cycle_start date,
  cycle_months integer,
  constraint items_pkey primary key (id),
  constraint items_billing_check check ((billing = any (array['billable'::text, 'non-billable'::text]))),
  constraint items_budget_hours_check check ((budget_hours >= (0)::numeric)),
  constraint items_check check (((type = 'client'::text) = (parent_id is null))),
  constraint items_cycle_months_check check (((cycle_months >= 1) and (cycle_months <= 24))),
  constraint items_snapshot_interval_minutes_check check (((snapshot_interval_minutes >= 1) and (snapshot_interval_minutes <= 60))),
  constraint items_type_check check ((type = any (array['client'::text, 'project'::text, 'task'::text, 'subtask'::text]))),
  constraint items_assigned_by_fkey foreign key (assigned_by) references public.members(id) on delete set null,
  constraint items_created_by_fkey foreign key (created_by) references public.members(id) on delete set null,
  constraint items_parent_id_fkey foreign key (parent_id) references public.items(id) on delete cascade
);

create table public.time_entries (
  id text not null,
  subtask_id text not null,
  member_id text not null,
  start_at timestamp with time zone not null,
  end_at timestamp with time zone,
  note text default ''::text not null,
  source text default 'timer'::text not null,
  billing text,
  created_at timestamp with time zone default now() not null,
  screen_capture boolean default false not null,
  logged_by text,
  constraint time_entries_pkey primary key (id),
  constraint time_entries_billing_check check ((billing = any (array['billable'::text, 'non-billable'::text]))),
  constraint time_entries_check check (((end_at is null) or (end_at >= start_at))),
  constraint time_entries_source_check check ((source = any (array['timer'::text, 'manual'::text]))),
  constraint time_entries_logged_by_fkey foreign key (logged_by) references public.members(id) on delete set null,
  constraint time_entries_member_id_fkey foreign key (member_id) references public.members(id) on delete cascade,
  constraint time_entries_subtask_id_fkey foreign key (subtask_id) references public.items(id) on delete cascade
);

create table public.activity (
  id text not null,
  item_id text,
  member_id text,
  at timestamp with time zone default now() not null,
  kind text not null,
  text text default ''::text not null,
  constraint activity_pkey primary key (id),
  constraint activity_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade,
  constraint activity_member_id_fkey foreign key (member_id) references public.members(id) on delete set null
);

create table public.audit_log (
  id text not null,
  at timestamp with time zone default now() not null,
  by_member text,
  entry_id text,
  member_id text,
  subtask_id text,
  kind text not null,
  text text default ''::text not null,
  constraint audit_log_pkey primary key (id),
  constraint audit_log_by_member_fkey foreign key (by_member) references public.members(id) on delete set null,
  constraint audit_log_member_id_fkey foreign key (member_id) references public.members(id) on delete set null
);

create table public.client_access (
  id text default ('ca-'::text || replace((gen_random_uuid())::text, '-'::text, ''::text)) not null,
  client_id text not null,
  email text not null,
  auth_user_id uuid,
  created_by text,
  created_at timestamp with time zone default now() not null,
  constraint client_access_pkey primary key (id),
  constraint client_access_auth_user_id_key unique (auth_user_id),
  constraint client_access_email_key unique (email),
  constraint client_access_email_check check (((email = lower(btrim(email))) and (email ~~ '%@%'::text))),
  constraint client_access_auth_user_id_fkey foreign key (auth_user_id) references auth.users(id) on delete set null,
  constraint client_access_client_id_fkey foreign key (client_id) references public.items(id) on delete cascade,
  constraint client_access_created_by_fkey foreign key (created_by) references public.members(id) on delete set null
);

create table public.clock_beats (
  member_id text not null,
  entry_id text not null,
  device_id text not null,
  beat_at timestamp with time zone default now() not null,
  constraint clock_beats_pkey primary key (member_id),
  constraint clock_beats_entry_id_fkey foreign key (entry_id) references public.time_entries(id) on delete cascade,
  constraint clock_beats_member_id_fkey foreign key (member_id) references public.members(id) on delete cascade
);

create table public.holidays (
  day date not null,
  name text default ''::text not null,
  constraint holidays_pkey primary key (day)
);

create table public.notifications (
  id bigint generated always as identity not null,
  member_id text not null,
  kind text default 'assigned'::text not null,
  title text not null,
  body text default ''::text not null,
  item_id text,
  actor_id text,
  created_at timestamp with time zone default now() not null,
  read_at timestamp with time zone,
  shown_at timestamp with time zone,
  constraint notifications_pkey primary key (id),
  constraint notifications_actor_id_fkey foreign key (actor_id) references public.members(id) on delete set null,
  constraint notifications_item_id_fkey foreign key (item_id) references public.items(id) on delete cascade,
  constraint notifications_member_id_fkey foreign key (member_id) references public.members(id) on delete cascade
);

create table public.snapshots (
  id text not null,
  member_id text not null,
  entry_id text,
  taken_at timestamp with time zone default now() not null,
  storage_path text not null,
  constraint snapshots_pkey primary key (id),
  constraint snapshots_entry_id_fkey foreign key (entry_id) references public.time_entries(id) on delete set null,
  constraint snapshots_member_id_fkey foreign key (member_id) references public.members(id) on delete cascade
);

-- Newer Supabase projects don't grant table access to the API roles by default; the access rules below decide the rest.
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;

/* ============================== Indexes ============================== */

create index activity_at_idx on public.activity using btree (at desc);
create index activity_item_id_idx on public.activity using btree (item_id);
create index activity_member_idx on public.activity using btree (member_id);
create index audit_by_member_idx on public.audit_log using btree (by_member);
create index audit_log_at_idx on public.audit_log using btree (at desc);
create index audit_member_idx on public.audit_log using btree (member_id);
create index client_access_client_idx on public.client_access using btree (client_id);
create index clock_beats_entry_id_idx on public.clock_beats using btree (entry_id);
create index entries_logged_by_idx on public.time_entries using btree (logged_by);
create index items_assigned_by_idx on public.items using btree (assigned_by);
create index items_assignees_idx on public.items using gin (assignees);
create index items_created_by_idx on public.items using btree (created_by);
create index items_parent_id_idx on public.items using btree (parent_id);
create index notifications_actor_id_idx on public.notifications using btree (actor_id);
create index notifications_item_id_idx on public.notifications using btree (item_id);
create index notifications_member_id_read_at_idx on public.notifications using btree (member_id, read_at);
create index snapshots_entry_id_idx on public.snapshots using btree (entry_id);
create index snapshots_member_id_taken_at_idx on public.snapshots using btree (member_id, taken_at desc);
create index time_entries_member_id_start_at_idx on public.time_entries using btree (member_id, start_at);
create index time_entries_subtask_id_idx on public.time_entries using btree (subtask_id);
create unique index one_running_timer on public.time_entries using btree (member_id) where (end_at is null);

/* ============================== Helper functions (private) ============================== */

CREATE OR REPLACE FUNCTION private.me()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select id from public.members where auth_user_id = (select auth.uid())
$function$;

CREATE OR REPLACE FUNCTION private.is_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce((select is_admin from public.members where auth_user_id = (select auth.uid())), false)
$function$;

CREATE OR REPLACE FUNCTION private.is_client()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.client_access where auth_user_id = (select auth.uid()))
$function$;

CREATE OR REPLACE FUNCTION private.my_client()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select client_id from public.client_access where auth_user_id = (select auth.uid())
$function$;

CREATE OR REPLACE FUNCTION private.client_of(p_item text)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with recursive up as (
    select id, parent_id, type, 0 as depth from public.items where id = p_item
    union all
    select i.id, i.parent_id, i.type, up.depth + 1 from public.items i join up on i.id = up.parent_id where up.depth < 5
  )
  select id from up where type = 'client' limit 1
$function$;

CREATE OR REPLACE FUNCTION private.client_sees_entry(p_subtask text, p_billing text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.my_client() is not null
    and private.client_of(p_subtask) = private.my_client()
    and coalesce(p_billing, (select billing from public.items where id = p_subtask), 'billable') = 'billable'
$function$;

CREATE OR REPLACE FUNCTION private.client_sees_snapshot(p_entry text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.time_entries e where e.id = p_entry and private.client_sees_entry(e.subtask_id, e.billing))
$function$;

CREATE OR REPLACE FUNCTION private.client_sees_file(p_path text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (select 1 from public.snapshots s where s.storage_path = p_path and private.client_sees_snapshot(s.entry_id))
$function$;

CREATE OR REPLACE FUNCTION private.has_time(item_id text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.time_entries e join public.items s on s.id = e.subtask_id
    where s.id = item_id or s.parent_id = item_id
  )
$function$;

CREATE OR REPLACE FUNCTION private.can_see_item(i public.items)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$ select true $function$;

CREATE OR REPLACE FUNCTION private.can_change_item(i public.items)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when i.type in ('task','subtask') then
      coalesce(i.created_by, i.assigned_by) = private.me()
      or (i.type = 'subtask' and private.me() = any(i.assignees))
      or (i.type = 'task' and i.status = 'To do' and exists (
            select 1 from public.items s where s.parent_id = i.id and s.type = 'subtask' and private.me() = any(s.assignees)))
    else private.is_admin()
  end
$function$;

CREATE OR REPLACE FUNCTION private.can_see_attachment(object_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.is_admin()
    or exists (
      select 1 from public.items i
      where i.description like '%(attachment:' || object_name || ')%'
        and (
          (select private.me()) = any (i.assignees)
          or i.assigned_by = (select private.me())
          or i.created_by = (select private.me())
        )
    )
$function$;

/* ============================== Trigger functions (private) ============================== */

CREATE OR REPLACE FUNCTION private.guard_client_cycle()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then
    if tg_op = 'INSERT' then
      new.budget_hours := null; new.cycle_start := null; new.cycle_months := null;
    else
      new.budget_hours := old.budget_hours; new.cycle_start := old.cycle_start; new.cycle_months := old.cycle_months;
    end if;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.guard_entry()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if private.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.billing := null; new.logged_by := null;
    return new;
  end if;
  -- Everything stays as it was, except a running timer may be stopped (at a time between its start and now).
  new.member_id := old.member_id; new.source := old.source; new.billing := old.billing;
  new.subtask_id := old.subtask_id; new.start_at := old.start_at; new.note := old.note;
  new.screen_capture := old.screen_capture; new.logged_by := old.logged_by;
  if old.end_at is not null then
    new.end_at := old.end_at;
  elsif new.end_at is not null then
    new.end_at := least(greatest(new.end_at, old.start_at), now());
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.guard_item()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  admins text[] := array(select id from public.members where is_admin);
  parent_billing text;
  me text := private.me();
  keep text;
begin
  -- Automatic clean-up from the database itself (e.g. clearing "created by" when a person is deleted): let it through.
  if pg_trigger_depth() > 1 then return new; end if;
  -- Nobody assigns work to the admin, except the admin to themself (kept if already there).
  new.assignees := array(select a from unnest(new.assignees) a
    where a <> all(admins)
       or (a = me and private.is_admin())
       or (tg_op = 'UPDATE' and a = any(coalesce(old.assignees, '{}'))));
  if tg_op = 'INSERT' then
    new.created_by := coalesce(me, new.created_by);
    if new.type = 'subtask' then
      select billing into parent_billing from public.items where id = new.parent_id;
      new.billing := parent_billing;
      new.assigned_by := coalesce(me, new.assigned_by);
    elsif new.type = 'task' then
      new.billing := coalesce(new.billing, 'billable');
    end if;
    if not private.is_admin() then
      new.snapshot_interval_minutes := null; new.archived := false;
    end if;
    return new;
  end if;

  if old.type in ('task','subtask') and coalesce(old.created_by, old.assigned_by) is distinct from me then
    if old.type = 'subtask' and me = any(old.assignees) then
      -- assignee: status only
      keep := new.status; new := old; new.status := keep;
    else
      -- clocking in on a subtask: its task may only go from "To do" to "In progress"
      keep := case when old.status = 'To do' and new.status = 'In progress' then 'In progress' else old.status end;
      new := old; new.status := keep;
    end if;
    return new;
  end if;

  new.created_by := old.created_by;
  new.billing := old.billing;
  if not private.is_admin() then
    new.snapshot_interval_minutes := old.snapshot_interval_minutes; new.archived := old.archived;
  end if;
  if new.assignees is distinct from old.assignees then new.assigned_by := me; end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.guard_member()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not private.is_admin() then
    new.is_admin := old.is_admin; new.auth_user_id := old.auth_user_id; new.removed_at := old.removed_at;
    new.email := old.email; new.hidden := old.hidden;
  end if;
  if new.is_admin is distinct from old.is_admin and old.id = private.me() then
    new.is_admin := old.is_admin;
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.guard_notification()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  new.member_id := old.member_id; new.kind := old.kind; new.title := old.title; new.body := old.body;
  new.item_id := old.item_id; new.actor_id := old.actor_id; new.created_at := old.created_at;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  colors text[] := array['#f97316','#2563eb','#0d9488','#9333ea','#db2777','#ca8a04','#059669'];
begin
  update public.client_access set auth_user_id = new.id where email = lower(new.email) and auth_user_id is null;
  if found then return new; end if;

  insert into public.members (id, auth_user_id, name, role, email, color, is_admin)
  values ('m-' || replace(new.id::text, '-', ''), new.id,
    coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), split_part(new.email, '@', 1)),
    coalesce(nullif(trim(new.raw_user_meta_data->>'role'), ''), ''),
    new.email, colors[1 + floor(random() * array_length(colors, 1))::int], false)
  on conflict (email) do update set auth_user_id = excluded.auth_user_id where public.members.auth_user_id is null and public.members.removed_at is null;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.notify_assignees()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  added text[];
  actor text := coalesce(private.me(), new.assigned_by);
  actor_name text;
  path text;
begin
  if new.type <> 'subtask' then return new; end if;
  added := array(
    select a from unnest(new.assignees) a
    where a is distinct from actor
      and (tg_op = 'INSERT' or not (a = any(coalesce(old.assignees, '{}'))))
  );
  if coalesce(array_length(added, 1), 0) = 0 then return new; end if;
  select name into actor_name from public.members where id = actor;
  -- "Client › Task" for context
  select c.name || ' › ' || t.name into path
  from public.items t join public.items p on p.id = t.parent_id join public.items c on c.id = p.parent_id
  where t.id = new.parent_id;
  insert into public.notifications (member_id, kind, title, body, item_id, actor_id)
  select a, 'assigned',
         coalesce(actor_name, 'Someone') || ' assigned you “' || new.name || '”',
         coalesce(path, ''), new.id, actor
  from unnest(added) a;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION private.notify_completed()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor text := private.me();
  creator text := coalesce(new.created_by, new.assigned_by);
  actor_name text;
  path text;
begin
  if new.type <> 'subtask' or new.status <> 'Completed' or old.status = 'Completed' then return new; end if;
  -- Only when a person did it, and not the creator themself.
  if actor is null or creator is null or actor = creator then return new; end if;
  select name into actor_name from public.members where id = actor;
  select c.name || ' › ' || t.name into path
  from public.items t join public.items p on p.id = t.parent_id join public.items c on c.id = p.parent_id
  where t.id = new.parent_id;
  insert into public.notifications (member_id, kind, title, body, item_id, actor_id)
  values (creator, 'completed', coalesce(actor_name, 'Someone') || ' completed “' || new.name || '”', coalesce(path, ''), new.id, actor);
  return new;
end $function$;

-- Check-ins carry the server's time, whatever the sending computer's clock says.
CREATE OR REPLACE FUNCTION private.stamp_beat()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  new.beat_at := now();
  return new;
end $function$;;

CREATE OR REPLACE FUNCTION private.stop_abandoned_timers()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare n int;
begin
  with stale as (
    select e.id, e.member_id, e.subtask_id,
           greatest(e.start_at, coalesce(b.beat_at, e.start_at)) as ended
    from public.time_entries e
    left join public.clock_beats b on b.entry_id = e.id
    where e.end_at is null and e.screen_capture
      and coalesce(b.beat_at, e.start_at) < now() - interval '3 minutes'
  ), stopped as (
    update public.time_entries e set end_at = s.ended from stale s where e.id = s.id
    returning e.id, e.member_id, e.subtask_id
  )
  insert into public.activity (id, item_id, member_id, at, kind, text)
  select 'auto-' || id, subtask_id, member_id, now(), 'timer', 'timer stopped automatically (screen sharing ended)'
  from stopped;
  get diagnostics n = row_count;
  return n;
end $function$;

/* ============================== App functions (public, called with .rpc) ============================== */

CREATE OR REPLACE FUNCTION public.admin_delete_member(p_member text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target public.members;
begin
  if not private.is_admin() then raise exception 'Only the admin can delete accounts'; end if;
  select * into target from public.members where id = p_member;
  if not found then raise exception 'No such team member'; end if;
  -- An admin can delete team members and their own account, but not another admin's.
  if target.is_admin and target.id <> private.me() then
    raise exception 'You can''t delete another admin''s account. They can delete their own.';
  end if;
  if target.is_admin and not exists (
    select 1 from public.members where is_admin and removed_at is null and id <> p_member
  ) then
    raise exception 'This is the only admin. Make someone else an admin first.';
  end if;

  update public.items set assignees = array_remove(assignees, p_member) where p_member = any(assignees);
  delete from public.members where id = p_member;  -- cascades: time entries, screenshots, notifications, check-ins
  if target.auth_user_id is not null then
    delete from auth.users where id = target.auth_user_id;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_remove_member(p_member text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target public.members;
begin
  if not private.is_admin() then raise exception 'Only the admin can remove team members'; end if;
  select * into target from public.members where id = p_member;
  if not found then raise exception 'No such team member'; end if;
  if target.id = private.me() then raise exception 'You can''t remove yourself'; end if;
  if target.is_admin then raise exception 'Admins can''t be removed here'; end if;

  -- off any open work, and their running timer stopped
  update public.items set assignees = array_remove(assignees, p_member)
    where type = 'subtask' and p_member = any(assignees) and coalesce(status, '') <> 'Completed';
  update public.time_entries set end_at = now() where member_id = p_member and end_at is null;
  delete from public.notifications where member_id = p_member;

  update public.members set removed_at = now(), auth_user_id = null where id = p_member;
  if target.auth_user_id is not null then
    delete from auth.users where id = target.auth_user_id; -- their sign-in (email and Google) is gone
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_grant_client_access(p_client text, p_email text)
 RETURNS public.client_access
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  e text := lower(btrim(p_email));
  existing_user uuid;
  row public.client_access;
  other text;
begin
  if not private.is_admin() then raise exception 'Only the admin can give client access'; end if;
  if e not like '%_@_%' then raise exception 'Enter a valid email address'; end if;
  if not exists (select 1 from public.items where id = p_client and type = 'client') then raise exception 'No such client'; end if;
  if exists (select 1 from public.members where lower(email) = e and removed_at is null) then
    raise exception 'This email belongs to a team member. Use a different email for the client.';
  end if;
  select c.name into other from public.client_access a join public.items c on c.id = a.client_id where a.email = e;
  if other is not null then raise exception 'This email already has access to %', other; end if;
  select u.id into existing_user from auth.users u where lower(u.email) = e
    and not exists (select 1 from public.members m where m.auth_user_id = u.id);
  insert into public.client_access (client_id, email, auth_user_id, created_by)
  values (p_client, e, existing_user, private.me())
  returning * into row;
  return row;
end $function$;

CREATE OR REPLACE FUNCTION public.admin_revoke_client_access(p_id text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare uid uuid;
begin
  if not private.is_admin() then raise exception 'Only the admin can remove client access'; end if;
  delete from public.client_access where id = p_id returning auth_user_id into uid;
  if uid is not null and not exists (select 1 from public.members where auth_user_id = uid) then
    delete from auth.users where id = uid;
  end if;
end $function$;

CREATE OR REPLACE FUNCTION public.client_hours_entries()
 RETURNS TABLE(subtask_id text, start_at timestamp with time zone, end_at timestamp with time zone, billing text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select e.subtask_id, e.start_at, e.end_at, coalesce(e.billing, s.billing, 'billable')
  from public.time_entries e
  join public.items s on s.id = e.subtask_id
  join public.items t on t.id = s.parent_id
  join public.items p on p.id = t.parent_id
  join public.items c on c.id = p.parent_id
  where c.budget_hours is not null
    and private.me() is not null
    and (
      private.is_admin()
      or exists (
        select 1 from public.items x
        join public.items xt on xt.id = x.parent_id
        join public.items xp on xp.id = xt.parent_id
        where xp.parent_id = c.id and x.type = 'subtask' and private.me() = any(x.assignees)
      )
    )
$function$;

CREATE OR REPLACE FUNCTION public.client_team()
 RETURNS TABLE(id text, name text, color text, avatar_url text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id, m.name, m.color, m.avatar_url
  from public.members m
  where private.my_client() is not null and not m.hidden
    and (
      exists (select 1 from public.time_entries e where e.member_id = m.id and private.client_sees_entry(e.subtask_id, e.billing))
      or exists (select 1 from public.items s where s.type = 'subtask' and m.id = any(s.assignees) and private.client_of(s.id) = private.my_client())
    )
$function$;

CREATE OR REPLACE FUNCTION public.desktop_sync_entry(p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me      text := private.me()::text;
  eid     text := p->>'id';
  sub     text := p->>'subtask_id';
  s       timestamptz := (p->>'start_at')::timestamptz;
  e       timestamptz := nullif(p->>'end_at', '')::timestamptz;
  skew    numeric := coalesce(nullif(p->>'device_offset_ms', '')::numeric, 0);
  old     public.time_entries%rowtype;
  result  public.time_entries%rowtype;
  worked  numeric;
  msg     text;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  if eid is null or sub is null or s is null then raise exception 'incomplete entry' using errcode = '22023'; end if;
  if (p->>'member_id') is distinct from me then raise exception 'only your own time can be synced' using errcode = '42501'; end if;

  select * into old from public.time_entries where id = eid;

  if found then
    -- Already saved earlier (a retry): never create it twice, never change time that has ended.
    if old.member_id::text <> me then raise exception 'not your entry' using errcode = '42501'; end if;
    if old.end_at is null and e is not null then
      if e < old.start_at then e := old.start_at; end if;
      if e > now() then e := now(); end if;
      update public.time_entries set end_at = e where id = eid;
    end if;
    select * into result from public.time_entries where id = eid;
    return to_jsonb(result);
  end if;

  -- A new entry.
  if e is not null and e < s then raise exception 'end is before start' using errcode = '22023'; end if;
  if s > now() + interval '2 minutes' or (e is not null and e > now() + interval '2 minutes') then
    raise exception 'time is in the future' using errcode = '22023';
  end if;
  if e is not null and e > now() then e := now(); end if;
  if coalesce(e, s) < now() - interval '48 hours' then
    raise exception 'too old to sync automatically (over 48 hours): ask your admin to log this time' using errcode = '22023';
  end if;
  if coalesce(e, now()) - s > interval '16 hours' then raise exception 'an entry can be at most 16 hours' using errcode = '22023'; end if;

  -- No more than 16 hours of clocked time in any rolling 24 hours.
  select coalesce(sum(extract(epoch from (coalesce(t.end_at, now()) - t.start_at))), 0) into worked
    from public.time_entries t
    where t.member_id::text = me and t.start_at >= s - interval '24 hours' and t.start_at < coalesce(e, now());
  if worked + extract(epoch from (coalesce(e, now()) - s)) > 16 * 3600 then
    raise exception 'more than 16 hours of time within 24 hours' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.items i
    where i.id = sub and i.type = 'subtask' and to_jsonb(i.assignees) ? me
  ) then
    raise exception 'you are not assigned to this subtask' using errcode = '42501';
  end if;

  -- Starting a running entry ends the one that was running before it (same as clocking in on the web).
  if e is null then
    update public.time_entries set end_at = s
      where member_id::text = me and end_at is null and start_at <= s;
  end if;

  if exists (
    select 1 from public.time_entries t
    where t.member_id::text = me
      and t.start_at < coalesce(e, now())
      and coalesce(t.end_at, now() + interval '1 second') > s
  ) then
    raise exception 'this time overlaps another of your entries' using errcode = '23P01';
  end if;

  -- Labelled 'offline' so it can be told apart; if the column only allows the old values, it's saved as 'timer'.
  begin
    insert into public.time_entries (id, subtask_id, member_id, start_at, end_at, note, source, billing, screen_capture, logged_by)
    values (eid, sub, me, s, e, left(coalesce(p->>'note', ''), 2000), 'offline', null,
            coalesce((p->>'screen_capture')::boolean, false), null)
    returning * into result;
  exception when check_violation or invalid_text_representation then
    insert into public.time_entries (id, subtask_id, member_id, start_at, end_at, note, source, billing, screen_capture, logged_by)
    values (eid, sub, me, s, e, left(coalesce(p->>'note', ''), 2000), 'timer', null,
            coalesce((p->>'screen_capture')::boolean, false), null)
    returning * into result;
  end;

  -- Visible to the admin in the change history. Never blocks the sync if the log can't be written.
  begin
    msg := 'Synced offline time ' || to_char(s, 'DD Mon HH24:MI') || coalesce(' to ' || to_char(e, 'HH24:MI'), ' (still running)');
    if abs(skew) > 120000 then
      -- (On live this separator is stored garbled as "Â·"; written here as the intended "·".)
      msg := msg || ' · the computer''s clock was ' || round(abs(skew) / 60000) || ' min ' || case when skew > 0 then 'behind' else 'ahead of' end || ' the server';
    end if;
    insert into public.audit_log (id, at, by_member, entry_id, member_id, subtask_id, kind, text)
    values ('off-' || eid, now(), me, eid, me, sub, 'logged', msg)
    on conflict (id) do nothing;
  exception when others then null;
  end;

  -- A running entry needs a fresh check-in at once, or the clean-up job would stop it for having none.
  if e is null then
    begin
      insert into public.clock_beats (member_id, entry_id, device_id, beat_at)
      values (me, eid, coalesce(p->>'device_id', 'desktop'), now())
      on conflict (member_id) do update set entry_id = excluded.entry_id, beat_at = excluded.beat_at;
    exception when others then null;
    end;
  end if;

  return to_jsonb(result);
end $function$;

CREATE OR REPLACE FUNCTION public.desktop_verify_entry(p_entry text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  me        text := private.me()::text;
  t         public.time_entries%rowtype;
  every_min integer;
  mins      numeric;
  expected  integer;
  shots     integer;
  verdict   text;
begin
  if me is null then raise exception 'not signed in' using errcode = '28000'; end if;
  select * into t from public.time_entries where id = p_entry and member_id::text = me;
  if not found then return jsonb_build_object('status', 'skip'); end if;
  if t.end_at is null then return jsonb_build_object('status', 'running'); end if;
  if not exists (select 1 from public.audit_log where id = 'off-' || p_entry) then return jsonb_build_object('status', 'skip'); end if;
  if exists (select 1 from public.audit_log where id = 'offv-' || p_entry) then return jsonb_build_object('status', 'checked'); end if;

  with recursive up as (
    select i.id, i.parent_id, i.type, i.snapshot_interval_minutes, 0 as depth from public.items i where i.id = t.subtask_id
    union all
    select i.id, i.parent_id, i.type, i.snapshot_interval_minutes, up.depth + 1
      from public.items i join up on i.id = up.parent_id where up.depth < 6
  )
  select snapshot_interval_minutes into every_min from up where type = 'project' limit 1;
  every_min := greatest(coalesce(every_min, 2), 1);

  mins := extract(epoch from (t.end_at - t.start_at)) / 60;
  expected := floor(mins / every_min);
  select count(*) into shots from public.snapshots
    where member_id::text = me and taken_at >= t.start_at - interval '1 minute' and taken_at <= t.end_at + interval '1 minute';

  verdict := case when expected >= 2 and shots * 2 < expected then 'NEEDS REVIEW: ' else 'Offline time check passed: ' end
          || shots || ' screenshot' || case when shots = 1 then '' else 's' end
          || ' for ' || round(mins) || ' min (about ' || expected || ' expected)';
  begin
    insert into public.audit_log (id, at, by_member, entry_id, member_id, subtask_id, kind, text)
    values ('offv-' || p_entry, now(), me, p_entry, me, t.subtask_id, 'logged', verdict)
    on conflict (id) do nothing;
  exception when others then null;
  end;
  return jsonb_build_object('status', 'checked', 'screenshots', shots, 'expected', expected);
end $function$;

/* ============================== Function permissions ============================== */

-- App functions: signed-in users only (not anonymous visitors).
do $$
declare f text;
begin
  foreach f in array array[
    'public.admin_delete_member(text)', 'public.admin_remove_member(text)',
    'public.admin_grant_client_access(text, text)', 'public.admin_revoke_client_access(text)',
    'public.client_hours_entries()', 'public.client_team()',
    'public.desktop_sync_entry(jsonb)', 'public.desktop_verify_entry(text)'
  ] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

grant execute on function private.me(), private.is_admin(), private.has_time(text),
  private.can_see_item(public.items), private.can_change_item(public.items) to authenticated;

-- Only the scheduled job runs this.
revoke execute on function private.stop_abandoned_timers() from public;

/* ============================== Triggers ============================== */

create trigger guard_client_cycle before insert or update on public.items for each row execute function private.guard_client_cycle();
create trigger guard_item before insert or update on public.items for each row execute function private.guard_item();
create trigger notify_assignees after insert or update of assignees on public.items for each row execute function private.notify_assignees();
create trigger notify_completed after update of status on public.items for each row execute function private.notify_completed();
create trigger guard_member before update on public.members for each row execute function private.guard_member();
create trigger guard_notification before update on public.notifications for each row execute function private.guard_notification();
create trigger guard_entry before insert or update on public.time_entries for each row execute function private.guard_entry();
create trigger stamp_beat before insert or update on public.clock_beats for each row execute function private.stamp_beat();

-- Every new sign-up becomes a team member (or is linked to client access granted to their email).
create trigger on_auth_user_created after insert on auth.users for each row execute function private.handle_new_user();

/* ============================== Access rules (RLS) ============================== */

alter table public.activity enable row level security;
alter table public.audit_log enable row level security;
alter table public.client_access enable row level security;
alter table public.clock_beats enable row level security;
alter table public.holidays enable row level security;
alter table public.items enable row level security;
alter table public.members enable row level security;
alter table public.notifications enable row level security;
alter table public.snapshots enable row level security;
alter table public.time_entries enable row level security;

-- Clients (client portal logins) can't write anything, and only read what's scoped to their client.
do $$
declare t text;
begin
  foreach t in array array['activity','audit_log','client_access','clock_beats','holidays','items','members','notifications','snapshots','time_entries'] loop
    execute format('create policy client_no_delete on public.%I as restrictive for delete to authenticated using (not (select private.is_client()))', t);
    execute format('create policy client_no_insert on public.%I as restrictive for insert to authenticated with check (not (select private.is_client()))', t);
    execute format('create policy client_no_update on public.%I as restrictive for update to authenticated using (not (select private.is_client()))', t);
  end loop;
  foreach t in array array['activity','audit_log','clock_beats','members','notifications'] loop
    execute format('create policy client_read_scope on public.%I as restrictive for select to authenticated using (not (select private.is_client()))', t);
  end loop;
end $$;

create policy client_read_scope on public.items as restrictive for select to authenticated
  using ((not (select private.is_client())) or (private.client_of(id) = (select private.my_client())));
create policy client_read_scope on public.snapshots as restrictive for select to authenticated
  using ((not (select private.is_client())) or private.client_sees_snapshot(entry_id));
create policy client_read_scope on public.time_entries as restrictive for select to authenticated
  using ((not (select private.is_client())) or private.client_sees_entry(subtask_id, billing));

-- activity
create policy activity_insert on public.activity for insert to authenticated with check (member_id = private.me());
create policy activity_read on public.activity for select to authenticated
  using (private.is_admin() or (kind <> 'timer'::text) or (member_id = private.me()));

-- audit_log
create policy audit_admin_insert on public.audit_log for insert to authenticated with check (private.is_admin() and (by_member = private.me()));
create policy audit_admin_read on public.audit_log for select to authenticated using (private.is_admin());

-- client_access
create policy client_access_read on public.client_access for select to authenticated
  using (private.is_admin() or (auth_user_id = (select auth.uid())));

-- clock_beats
create policy beats_insert on public.clock_beats for insert to authenticated with check (member_id = private.me());
create policy beats_read on public.clock_beats for select to authenticated using (private.is_admin() or (member_id = private.me()));
create policy beats_update on public.clock_beats for update to authenticated using (member_id = private.me()) with check (member_id = private.me());

-- holidays
create policy holidays_admin_delete on public.holidays for delete to authenticated using (private.is_admin());
create policy holidays_admin_insert on public.holidays for insert to authenticated with check (private.is_admin());
create policy holidays_admin_update on public.holidays for update to authenticated using (private.is_admin()) with check (private.is_admin());
create policy holidays_read on public.holidays for select to authenticated using (true);

-- items
create policy items_delete on public.items for delete to authenticated
  using (private.is_admin()
    or ((type = 'task'::text) and (created_by = private.me()) and (not private.has_time(id)))
    or ((type = 'subtask'::text) and (assigned_by = private.me()) and (not private.has_time(id))));
create policy items_insert on public.items for insert to authenticated
  with check (private.is_admin() or (type = any (array['task'::text, 'subtask'::text])));
create policy items_read on public.items for select to authenticated using (private.can_see_item(items.*));
create policy items_update on public.items for update to authenticated
  using (private.can_change_item(items.*))
  with check (private.is_admin() or (type = any (array['task'::text, 'subtask'::text])));

-- members
create policy members_admin_delete on public.members for delete to authenticated using (private.is_admin());
create policy members_admin_insert on public.members for insert to authenticated with check (private.is_admin());
create policy members_read on public.members for select to authenticated using (true);
create policy members_update on public.members for update to authenticated
  using (private.is_admin() or (id = private.me())) with check (private.is_admin() or (id = private.me()));

-- notifications
create policy notifications_mark_read on public.notifications for update to authenticated
  using (member_id = private.me()) with check (member_id = private.me());
create policy notifications_read_own on public.notifications for select to authenticated using (member_id = private.me());

-- snapshots
create policy snapshots_admin_delete on public.snapshots for delete to authenticated using (private.is_admin());
create policy snapshots_admin_read on public.snapshots for select to authenticated using (private.is_admin());
create policy snapshots_client_read on public.snapshots for select to authenticated using (private.client_sees_snapshot(entry_id));
create policy snapshots_insert on public.snapshots for insert to authenticated with check (member_id = private.me());
create policy snapshots_own_read on public.snapshots for select to authenticated using (member_id = private.me());

-- time_entries
create policy entries_client_read on public.time_entries for select to authenticated using (private.client_sees_entry(subtask_id, billing));
create policy entries_delete on public.time_entries for delete to authenticated using (private.is_admin());
create policy entries_insert on public.time_entries for insert to authenticated
  with check (private.is_admin() or ((member_id = private.me()) and (source = 'timer'::text) and (end_at is null)
    and ((start_at >= (now() - '00:02:00'::interval)) and (start_at <= (now() + '00:01:00'::interval)))
    and (exists (select 1 from public.items s
      where ((s.id = time_entries.subtask_id) and (s.type = 'subtask'::text) and (private.me() = any (s.assignees)))))));
create policy entries_read on public.time_entries for select to authenticated using (private.is_admin() or (member_id = private.me()));
create policy entries_update on public.time_entries for update to authenticated
  using (private.is_admin() or (member_id = private.me())) with check (private.is_admin() or (member_id = private.me()));

/* ============================== Storage ============================== */

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('snapshots', 'snapshots', false, 5242880, array['image/png','image/jpeg','image/webp']),
  ('avatars', 'avatars', true, 2097152, array['image/jpeg','image/png','image/webp']),
  ('attachments', 'attachments', false, 2097152, array['image/*','video/*','audio/*','application/pdf'])
on conflict (id) do nothing;

create policy "attachments: assignees read" on storage.objects for select to authenticated
  using ((bucket_id = 'attachments'::text) and ((select private.me()) is not null)
    and ((owner_id = ((select auth.uid()))::text) or private.can_see_attachment(name)));
create policy "attachments: delete own or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'attachments'::text) and ((owner_id = ((select auth.uid()))::text) or private.is_admin()));
create policy "attachments: team upload" on storage.objects for insert to authenticated
  with check ((bucket_id = 'attachments'::text) and ((select private.me()) is not null));

create policy "avatars: delete own or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'avatars'::text) and (((storage.foldername(name))[1] = ((select auth.uid()))::text) or private.is_admin()));
create policy "avatars: list own or admin" on storage.objects for select to authenticated
  using ((bucket_id = 'avatars'::text) and (((storage.foldername(name))[1] = ((select auth.uid()))::text) or private.is_admin()));
create policy "avatars: update own" on storage.objects for update to authenticated
  using ((bucket_id = 'avatars'::text) and ((storage.foldername(name))[1] = ((select auth.uid()))::text));
create policy "avatars: upload own" on storage.objects for insert to authenticated
  with check ((bucket_id = 'avatars'::text) and ((storage.foldername(name))[1] = ((select auth.uid()))::text));

create policy "client: no delete" on storage.objects as restrictive for delete to authenticated using (not (select private.is_client()));
create policy "client: no update" on storage.objects as restrictive for update to authenticated using (not (select private.is_client()));
create policy "client: no upload" on storage.objects as restrictive for insert to authenticated with check (not (select private.is_client()));
create policy "client: own screenshots only" on storage.objects as restrictive for select to authenticated
  using ((not (select private.is_client())) or ((bucket_id = 'snapshots'::text) and private.client_sees_file(name)));

create policy "snapshots: admin delete" on storage.objects for delete to authenticated
  using ((bucket_id = 'snapshots'::text) and private.is_admin());
create policy "snapshots: admin read" on storage.objects for select to authenticated
  using ((bucket_id = 'snapshots'::text) and private.is_admin());
create policy "snapshots: client read" on storage.objects for select to authenticated
  using ((bucket_id = 'snapshots'::text) and private.client_sees_file(name));
create policy "snapshots: read own" on storage.objects for select to authenticated
  using ((bucket_id = 'snapshots'::text) and (((storage.foldername(name))[1] = ((select auth.uid()))::text)
    or ((storage.foldername(name))[1] ~~ ('%-'::text || left(((select auth.uid()))::text, 8)))));
create policy "snapshots: upload own" on storage.objects for insert to authenticated
  with check ((bucket_id = 'snapshots'::text) and (((storage.foldername(name))[1] = ((select auth.uid()))::text)
    or ((storage.foldername(name))[1] ~~ ('%-'::text || left(((select auth.uid()))::text, 8)))));

/* ============================== Realtime ============================== */

alter publication supabase_realtime add table
  public.members, public.items, public.time_entries, public.activity, public.audit_log, public.holidays, public.notifications;

/* ============================== Organization settings ============================== */

-- What each organization chooses to show. Set by its admin on the Settings screen; everything is off until then.
-- Safe to run again.
create table if not exists public.org_settings (
  org_id uuid primary key default private.current_org() references public.organizations(id) on delete cascade,
  client_average_ids text[] not null default '{}', -- clients whose client hours show the daily averages
  project_average_ids text[] not null default '{}' -- projects that show them inside
);
-- For a database that already has an earlier version of this table.
alter table public.org_settings
  add column if not exists client_average_ids text[] not null default '{}',
  add column if not exists project_average_ids text[] not null default '{}';
alter table public.org_settings enable row level security;
grant select, insert, update on public.org_settings to authenticated, service_role;

drop policy if exists org_fence on public.org_settings;
create policy org_fence on public.org_settings as restrictive for all to authenticated
  using (org_id = (select private.current_org())) with check (org_id = (select private.current_org()));
drop policy if exists settings_read on public.org_settings;
create policy settings_read on public.org_settings for select to authenticated using (not (select private.is_client()));
drop policy if exists settings_admin_insert on public.org_settings;
create policy settings_admin_insert on public.org_settings for insert to authenticated with check (private.is_admin());
drop policy if exists settings_admin_update on public.org_settings;
create policy settings_admin_update on public.org_settings for update to authenticated using (private.is_admin()) with check (private.is_admin());

-- Open apps pick up a change straight away.
do $$
begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'org_settings') then
    alter publication supabase_realtime add table public.org_settings;
  end if;
end $$;

/* ============================== Scheduled job ============================== */

-- Stops screen-shared timers whose device stopped checking in for 3 minutes.
select cron.schedule('stop-abandoned-timers', '* * * * *', 'select private.stop_abandoned_timers()');
