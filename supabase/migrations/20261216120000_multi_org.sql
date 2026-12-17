-- Multi-org, step 1: every row belongs to an organization, and each person sees only the org they're in right now.
--
-- How it works
--   * organizations: one row per company.
--   * members stays the "person in an org" row (one per org a person belongs to), so every existing
--     reference to a member id keeps working. is_admin is now "admin of that org".
--   * private.user_state remembers which org each login is working in (switch_org changes it).
--   * private.current_org() is that org. Every table gets org_id (defaulting to it) and a restrictive
--     "org_fence" rule, so no read or write can reach another org's rows, whatever the other rules say.
--   * Foreign keys include org_id, so a row can never point at another org's row.
--   * Sign-up no longer joins anyone to a team: people create an org (create_org) or accept an invite (accept_invite).
--
-- Existing data (on live): everything is put into one org named "Handysolver".

/* ============================== Organizations ============================== */

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create table private.user_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  current_org uuid references public.organizations(id) on delete set null
);
alter table private.user_state enable row level security;
revoke all on private.user_state from public, anon, authenticated;

/* ============================== org_id on every table ============================== */

do $$
declare t text;
begin
  foreach t in array array['members','items','time_entries','activity','audit_log','client_access','clock_beats','holidays','notifications','snapshots'] loop
    execute format('alter table public.%I add column org_id uuid references public.organizations(id) on delete cascade', t);
  end loop;
end $$;

-- Existing rows all belong to the one team there was.
do $$
declare o uuid; t text;
begin
  if exists (select 1 from public.members) or exists (select 1 from public.items) or exists (select 1 from public.holidays) then
    insert into public.organizations (name) values ('Handysolver') returning id into o;
    foreach t in array array['members','items','time_entries','activity','audit_log','client_access','clock_beats','holidays','notifications','snapshots'] loop
      execute format('alter table public.%I disable trigger user', t);
      execute format('update public.%I set org_id = $1', t) using o;
      execute format('alter table public.%I enable trigger user', t);
    end loop;
    insert into private.user_state (user_id, current_org)
      select auth_user_id, o from public.members where auth_user_id is not null
      union select auth_user_id, o from public.client_access where auth_user_id is not null
    on conflict (user_id) do nothing;
  end if;
end $$;

/* ============================== Current org ============================== */

-- The org this login is working in: the one they picked (if they still belong to it), else their first.
create or replace function private.current_org()
 returns uuid
 language sql
 stable security definer
 set search_path to ''
as $function$
  select coalesce(
    (select s.current_org from private.user_state s
      where s.user_id = (select auth.uid())
        and (exists (select 1 from public.members m where m.org_id = s.current_org and m.auth_user_id = s.user_id)
          or exists (select 1 from public.client_access c where c.org_id = s.current_org and c.auth_user_id = s.user_id))),
    (select m.org_id from public.members m where m.auth_user_id = (select auth.uid()) order by m.created_at limit 1),
    (select c.org_id from public.client_access c where c.auth_user_id = (select auth.uid()) order by c.created_at limit 1)
  )
$function$;

do $$
declare t text;
begin
  foreach t in array array['members','items','time_entries','activity','audit_log','client_access','clock_beats','holidays','notifications','snapshots'] loop
    execute format('alter table public.%I alter column org_id set default private.current_org(), alter column org_id set not null', t);
  end loop;
end $$;

create index activity_org_idx on public.activity (org_id);
create index audit_log_org_idx on public.audit_log (org_id);
create index clock_beats_org_idx on public.clock_beats (org_id);
create index notifications_org_idx on public.notifications (org_id);
create index snapshots_org_idx on public.snapshots (org_id);

/* ============================== Keys: unique per org, references stay inside the org ============================== */

alter table public.members
  drop constraint members_email_key,
  drop constraint members_auth_user_id_key,
  add constraint members_org_email_key unique (org_id, email),
  add constraint members_org_auth_user_key unique (org_id, auth_user_id),
  add constraint members_org_id_id_key unique (org_id, id);
alter table public.items add constraint items_org_id_id_key unique (org_id, id);
alter table public.time_entries add constraint time_entries_org_id_id_key unique (org_id, id);
alter table public.client_access
  drop constraint client_access_email_key,
  drop constraint client_access_auth_user_id_key,
  add constraint client_access_org_email_key unique (org_id, email),
  add constraint client_access_org_auth_user_key unique (org_id, auth_user_id);
alter table public.holidays drop constraint holidays_pkey, add constraint holidays_pkey primary key (org_id, day);

alter table public.activity
  drop constraint activity_item_id_fkey, drop constraint activity_member_id_fkey,
  add constraint activity_item_id_fkey foreign key (org_id, item_id) references public.items(org_id, id) on delete cascade,
  add constraint activity_member_id_fkey foreign key (org_id, member_id) references public.members(org_id, id) on delete set null (member_id);

alter table public.audit_log
  drop constraint audit_log_by_member_fkey, drop constraint audit_log_member_id_fkey,
  add constraint audit_log_by_member_fkey foreign key (org_id, by_member) references public.members(org_id, id) on delete set null (by_member),
  add constraint audit_log_member_id_fkey foreign key (org_id, member_id) references public.members(org_id, id) on delete set null (member_id);

alter table public.client_access
  drop constraint client_access_client_id_fkey, drop constraint client_access_created_by_fkey,
  add constraint client_access_client_id_fkey foreign key (org_id, client_id) references public.items(org_id, id) on delete cascade,
  add constraint client_access_created_by_fkey foreign key (org_id, created_by) references public.members(org_id, id) on delete set null (created_by);

alter table public.clock_beats
  drop constraint clock_beats_entry_id_fkey, drop constraint clock_beats_member_id_fkey,
  add constraint clock_beats_entry_id_fkey foreign key (org_id, entry_id) references public.time_entries(org_id, id) on delete cascade,
  add constraint clock_beats_member_id_fkey foreign key (org_id, member_id) references public.members(org_id, id) on delete cascade;

alter table public.items
  drop constraint items_assigned_by_fkey, drop constraint items_created_by_fkey, drop constraint items_parent_id_fkey,
  add constraint items_assigned_by_fkey foreign key (org_id, assigned_by) references public.members(org_id, id) on delete set null (assigned_by),
  add constraint items_created_by_fkey foreign key (org_id, created_by) references public.members(org_id, id) on delete set null (created_by),
  add constraint items_parent_id_fkey foreign key (org_id, parent_id) references public.items(org_id, id) on delete cascade;

alter table public.notifications
  drop constraint notifications_actor_id_fkey, drop constraint notifications_item_id_fkey, drop constraint notifications_member_id_fkey,
  add constraint notifications_actor_id_fkey foreign key (org_id, actor_id) references public.members(org_id, id) on delete set null (actor_id),
  add constraint notifications_item_id_fkey foreign key (org_id, item_id) references public.items(org_id, id) on delete cascade,
  add constraint notifications_member_id_fkey foreign key (org_id, member_id) references public.members(org_id, id) on delete cascade;

alter table public.snapshots
  drop constraint snapshots_entry_id_fkey, drop constraint snapshots_member_id_fkey,
  add constraint snapshots_entry_id_fkey foreign key (org_id, entry_id) references public.time_entries(org_id, id) on delete set null (entry_id),
  add constraint snapshots_member_id_fkey foreign key (org_id, member_id) references public.members(org_id, id) on delete cascade;

alter table public.time_entries
  drop constraint time_entries_logged_by_fkey, drop constraint time_entries_member_id_fkey, drop constraint time_entries_subtask_id_fkey,
  add constraint time_entries_logged_by_fkey foreign key (org_id, logged_by) references public.members(org_id, id) on delete set null (logged_by),
  add constraint time_entries_member_id_fkey foreign key (org_id, member_id) references public.members(org_id, id) on delete cascade,
  add constraint time_entries_subtask_id_fkey foreign key (org_id, subtask_id) references public.items(org_id, id) on delete cascade;

/* ============================== Invites ============================== */

create table public.org_invites (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null default private.current_org() references public.organizations(id) on delete cascade,
  email text not null check (email = lower(btrim(email)) and email like '%_@_%'),
  is_admin boolean not null default false,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  invited_by text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  constraint org_invites_invited_by_fkey foreign key (org_id, invited_by) references public.members(org_id, id) on delete set null (invited_by)
);
create unique index org_invites_open_key on public.org_invites (org_id, email) where accepted_at is null;

/* ============================== Helper functions, now per org ============================== */

create or replace function private.me()
 returns text language sql stable security definer set search_path to ''
as $function$
  select id from public.members where auth_user_id = (select auth.uid()) and org_id = private.current_org()
$function$;

create or replace function private.is_admin()
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select coalesce((select is_admin from public.members where auth_user_id = (select auth.uid()) and org_id = private.current_org()), false)
$function$;

create or replace function private.is_client()
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.client_access where auth_user_id = (select auth.uid()) and org_id = private.current_org())
$function$;

create or replace function private.my_client()
 returns text language sql stable security definer set search_path to ''
as $function$
  select client_id from public.client_access where auth_user_id = (select auth.uid()) and org_id = private.current_org()
$function$;

-- A screenshot file that belongs to this org.
create or replace function private.file_in_my_org(p_path text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.snapshots s where s.storage_path = p_path and s.org_id = private.current_org())
$function$;

-- An avatar (folder = the person's login id) of someone in this org.
create or replace function private.avatar_in_my_org(p_path text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (select 1 from public.members m
    where m.org_id = private.current_org() and m.auth_user_id::text = (storage.foldername(p_path))[1])
$function$;

create or replace function private.can_see_attachment(object_name text)
 returns boolean language sql stable security definer set search_path to ''
as $function$
  select exists (
    select 1 from public.items i
    where i.org_id = private.current_org()
      and i.description like '%(attachment:' || object_name || ')%'
      and (
        private.is_admin()
        or (select private.me()) = any (i.assignees)
        or i.assigned_by = (select private.me())
        or i.created_by = (select private.me())
      )
  )
$function$;

/* ============================== Trigger functions ============================== */

create or replace function private.guard_item()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
declare
  admins text[] := array(select id from public.members where is_admin and org_id = new.org_id);
  people text[] := array(select id from public.members where org_id = new.org_id);
  parent_billing text;
  me text := private.me();
  keep text;
begin
  -- Automatic clean-up from the database itself (e.g. clearing "created by" when a person is deleted): let it through.
  if pg_trigger_depth() > 1 then return new; end if;
  -- Only people in this org. Nobody assigns work to the admin, except the admin to themself (kept if already there).
  new.assignees := array(select a from unnest(new.assignees) a
    where a = any(people)
      and (a <> all(admins)
        or (a = me and private.is_admin())
        or (tg_op = 'UPDATE' and a = any(coalesce(old.assignees, '{}')))));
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

create or replace function private.guard_member()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  new.org_id := old.org_id;
  if not private.is_admin() then
    new.is_admin := old.is_admin; new.auth_user_id := old.auth_user_id; new.removed_at := old.removed_at;
    new.email := old.email; new.hidden := old.hidden;
  end if;
  if new.is_admin is distinct from old.is_admin and old.id = private.me() then
    new.is_admin := old.is_admin;
  end if;
  return new;
end $function$;

-- Sign-up only creates the login. People join an org by creating one (create_org) or accepting an invite
-- (accept_invite); client access and member rows an admin set up for this email are linked straight away.
create or replace function private.handle_new_user()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
begin
  update public.client_access set auth_user_id = new.id where email = lower(new.email) and auth_user_id is null;
  update public.members set auth_user_id = new.id
    where lower(email) = lower(new.email) and auth_user_id is null and removed_at is null;
  return new;
end $function$;

create or replace function private.notify_assignees()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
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
  insert into public.notifications (org_id, member_id, kind, title, body, item_id, actor_id)
  select new.org_id, a, 'assigned',
         coalesce(actor_name, 'Someone') || ' assigned you “' || new.name || '”',
         coalesce(path, ''), new.id, actor
  from unnest(added) a;
  return new;
end $function$;

create or replace function private.notify_completed()
 returns trigger language plpgsql security definer set search_path to ''
as $function$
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
  insert into public.notifications (org_id, member_id, kind, title, body, item_id, actor_id)
  values (new.org_id, creator, 'completed', coalesce(actor_name, 'Someone') || ' completed “' || new.name || '”', coalesce(path, ''), new.id, actor);
  return new;
end $function$;

-- Runs from the scheduled job (no login, so no current org): takes the org from each timer.
create or replace function private.stop_abandoned_timers()
 returns integer language plpgsql security definer set search_path to ''
as $function$
declare n int;
begin
  with stale as (
    select e.id, e.org_id, e.member_id, e.subtask_id,
           greatest(e.start_at, coalesce(b.beat_at, e.start_at)) as ended
    from public.time_entries e
    left join public.clock_beats b on b.entry_id = e.id
    where e.end_at is null and e.screen_capture
      and coalesce(b.beat_at, e.start_at) < now() - interval '3 minutes'
  ), stopped as (
    update public.time_entries e set end_at = s.ended from stale s where e.id = s.id
    returning e.id, e.org_id, e.member_id, e.subtask_id
  )
  insert into public.activity (id, org_id, item_id, member_id, at, kind, text)
  select 'auto-' || id, org_id, subtask_id, member_id, now(), 'timer', 'timer stopped automatically (screen sharing ended)'
  from stopped;
  get diagnostics n = row_count;
  return n;
end $function$;
revoke execute on function private.stop_abandoned_timers() from public;

/* ============================== App functions, now per org ============================== */

-- A login is deleted only when it no longer belongs to any org.
create or replace function private.drop_login_if_orphaned(p_user uuid)
 returns void language sql security definer set search_path to ''
as $function$
  delete from auth.users u where u.id = p_user
    and not exists (select 1 from public.members m where m.auth_user_id = p_user)
    and not exists (select 1 from public.client_access c where c.auth_user_id = p_user)
$function$;
revoke execute on function private.drop_login_if_orphaned(uuid) from public;

create or replace function public.admin_delete_member(p_member text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare target public.members;
begin
  if not private.is_admin() then raise exception 'Only the admin can delete accounts'; end if;
  select * into target from public.members where id = p_member and org_id = private.current_org();
  if not found then raise exception 'No such team member'; end if;
  -- An admin can delete team members and their own account, but not another admin's.
  if target.is_admin and target.id <> private.me() then
    raise exception 'You can''t delete another admin''s account. They can delete their own.';
  end if;
  if target.is_admin and not exists (
    select 1 from public.members where org_id = target.org_id and is_admin and removed_at is null and id <> p_member
  ) then
    raise exception 'This is the only admin. Make someone else an admin first.';
  end if;

  update public.items set assignees = array_remove(assignees, p_member) where org_id = target.org_id and p_member = any(assignees);
  delete from public.members where id = p_member;  -- cascades: time entries, screenshots, notifications, check-ins
  if target.auth_user_id is not null then perform private.drop_login_if_orphaned(target.auth_user_id); end if;
end $function$;

create or replace function public.admin_remove_member(p_member text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare target public.members;
begin
  if not private.is_admin() then raise exception 'Only the admin can remove team members'; end if;
  select * into target from public.members where id = p_member and org_id = private.current_org();
  if not found then raise exception 'No such team member'; end if;
  if target.id = private.me() then raise exception 'You can''t remove yourself'; end if;
  if target.is_admin then raise exception 'Admins can''t be removed here'; end if;

  -- off any open work, and their running timer stopped
  update public.items set assignees = array_remove(assignees, p_member)
    where org_id = target.org_id and type = 'subtask' and p_member = any(assignees) and coalesce(status, '') <> 'Completed';
  update public.time_entries set end_at = now() where member_id = p_member and end_at is null;
  delete from public.notifications where member_id = p_member;

  update public.members set removed_at = now(), auth_user_id = null where id = p_member;
  if target.auth_user_id is not null then perform private.drop_login_if_orphaned(target.auth_user_id); end if;
end $function$;

create or replace function public.admin_grant_client_access(p_client text, p_email text)
 returns public.client_access language plpgsql security definer set search_path to ''
as $function$
declare
  o uuid := private.current_org();
  e text := lower(btrim(p_email));
  existing_user uuid;
  row public.client_access;
  other text;
begin
  if not private.is_admin() then raise exception 'Only the admin can give client access'; end if;
  if e not like '%_@_%' then raise exception 'Enter a valid email address'; end if;
  if not exists (select 1 from public.items where id = p_client and type = 'client' and org_id = o) then raise exception 'No such client'; end if;
  if exists (select 1 from public.members where org_id = o and lower(email) = e and removed_at is null) then
    raise exception 'This email belongs to a team member. Use a different email for the client.';
  end if;
  select c.name into other from public.client_access a join public.items c on c.id = a.client_id where a.org_id = o and a.email = e;
  if other is not null then raise exception 'This email already has access to %', other; end if;
  select u.id into existing_user from auth.users u where lower(u.email) = e
    and not exists (select 1 from public.members m where m.auth_user_id = u.id and m.org_id = o);
  insert into public.client_access (org_id, client_id, email, auth_user_id, created_by)
  values (o, p_client, e, existing_user, private.me())
  returning * into row;
  return row;
end $function$;

create or replace function public.admin_revoke_client_access(p_id text)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid;
begin
  if not private.is_admin() then raise exception 'Only the admin can remove client access'; end if;
  delete from public.client_access where id = p_id and org_id = private.current_org() returning auth_user_id into uid;
  if uid is not null then perform private.drop_login_if_orphaned(uid); end if;
end $function$;

create or replace function public.client_hours_entries()
 returns table(subtask_id text, start_at timestamp with time zone, end_at timestamp with time zone, billing text)
 language sql stable security definer set search_path to ''
as $function$
  select e.subtask_id, e.start_at, e.end_at, coalesce(e.billing, s.billing, 'billable')
  from public.time_entries e
  join public.items s on s.id = e.subtask_id
  join public.items t on t.id = s.parent_id
  join public.items p on p.id = t.parent_id
  join public.items c on c.id = p.parent_id
  where c.budget_hours is not null
    and c.org_id = private.current_org()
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

create or replace function public.client_team()
 returns table(id text, name text, color text, avatar_url text)
 language sql stable security definer set search_path to ''
as $function$
  select m.id, m.name, m.color, m.avatar_url
  from public.members m
  where private.my_client() is not null and not m.hidden and m.org_id = private.current_org()
    and (
      exists (select 1 from public.time_entries e where e.member_id = m.id and private.client_sees_entry(e.subtask_id, e.billing))
      or exists (select 1 from public.items s where s.type = 'subtask' and m.id = any(s.assignees) and private.client_of(s.id) = private.my_client())
    )
$function$;

/* ============================== New: orgs and invites ============================== */

create or replace function private.random_color()
 returns text language sql volatile set search_path to ''
as $function$
  select (array['#f97316','#2563eb','#0d9488','#9333ea','#db2777','#ca8a04','#059669'])[1 + floor(random() * 7)::int]
$function$;

-- Start a new org; the caller becomes its admin and switches to it.
create or replace function public.create_org(p_name text)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  u auth.users;
  o uuid;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  if length(btrim(coalesce(p_name, ''))) = 0 then raise exception 'Enter a name'; end if;
  if (select count(*) from public.organizations where created_by = uid) >= 5 then
    raise exception 'You can create up to 5 organizations';
  end if;
  select * into u from auth.users where id = uid;
  insert into public.organizations (name, created_by) values (btrim(p_name), uid) returning id into o;
  insert into public.members (id, org_id, auth_user_id, name, email, color, is_admin)
  values ('m-' || replace(gen_random_uuid()::text, '-', ''), o, uid,
    coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)),
    u.email, private.random_color(), true);
  insert into private.user_state (user_id, current_org) values (uid, o)
    on conflict (user_id) do update set current_org = excluded.current_org;
  return o;
end $function$;

-- Work in another org the caller belongs to.
create or replace function public.switch_org(p_org uuid)
 returns void language plpgsql security definer set search_path to ''
as $function$
declare uid uuid := auth.uid();
begin
  if not exists (select 1 from public.members where org_id = p_org and auth_user_id = uid)
     and not exists (select 1 from public.client_access where org_id = p_org and auth_user_id = uid) then
    raise exception 'You''re not in this organization';
  end if;
  insert into private.user_state (user_id, current_org) values (uid, p_org)
    on conflict (user_id) do update set current_org = excluded.current_org;
end $function$;

-- The orgs the caller belongs to (for the switcher).
create or replace function public.my_orgs()
 returns table(id uuid, name text, is_admin boolean, is_client boolean, is_current boolean)
 language sql stable security definer set search_path to ''
as $function$
  select o.id, o.name, coalesce(m.is_admin, false), c.id is not null, o.id = private.current_org()
  from public.organizations o
  left join public.members m on m.org_id = o.id and m.auth_user_id = (select auth.uid())
  left join public.client_access c on c.org_id = o.id and c.auth_user_id = (select auth.uid())
  where m.id is not null or c.id is not null
  order by o.name
$function$;

-- Invite many people at once. Returns what happened to each address.
create or replace function public.invite_members(p_emails text[], p_admin boolean default false)
 returns table(invite_email text, result text)
 language plpgsql security definer set search_path to ''
as $function$
declare
  o uuid := private.current_org();
  e text;
begin
  if not private.is_admin() then raise exception 'Only an admin can invite people'; end if;
  if coalesce(array_length(p_emails, 1), 0) > 200 then raise exception 'Up to 200 at a time'; end if;
  foreach e in array coalesce(p_emails, '{}') loop
    e := lower(btrim(e));
    continue when e = '';
    invite_email := e;
    if e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
      result := 'invalid';
    elsif exists (select 1 from public.members m where m.org_id = o and lower(m.email) = e and m.removed_at is null and m.auth_user_id is not null) then
      result := 'member';
    elsif exists (select 1 from public.org_invites i where i.org_id = o and i.email = e and i.accepted_at is null and i.expires_at > now()) then
      result := 'pending';
    else
      delete from public.org_invites i where i.org_id = o and i.email = e and i.accepted_at is null; -- an expired one
      insert into public.org_invites (org_id, email, is_admin, invited_by) values (o, e, p_admin, private.me());
      result := 'invited';
    end if;
    return next;
  end loop;
end $function$;

-- Join the org an invite is for. The signed-in email must be the invited one, and confirmed.
create or replace function public.accept_invite(p_token text)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  inv public.org_invites;
  u auth.users;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select * into inv from public.org_invites where token = p_token for update;
  if not found or inv.accepted_at is not null or inv.expires_at < now() then
    raise exception 'This invite has expired or was already used';
  end if;
  select * into u from auth.users where id = uid;
  if lower(u.email) <> inv.email then raise exception 'This invite is for a different email'; end if;
  if u.email_confirmed_at is null then raise exception 'Confirm your email first'; end if;
  if exists (select 1 from public.client_access where org_id = inv.org_id and auth_user_id = uid) then
    raise exception 'This email has client access to this organization';
  end if;

  -- A person removed earlier comes back as the same member (their history stays theirs).
  insert into public.members (id, org_id, auth_user_id, name, email, color, is_admin)
  values ('m-' || replace(gen_random_uuid()::text, '-', ''), inv.org_id, uid,
    coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)),
    u.email, private.random_color(), inv.is_admin)
  on conflict (org_id, email) do update
    set auth_user_id = excluded.auth_user_id, removed_at = null, is_admin = excluded.is_admin
    where public.members.auth_user_id is null;

  update public.org_invites set accepted_at = now() where id = inv.id;
  insert into private.user_state (user_id, current_org) values (uid, inv.org_id)
    on conflict (user_id) do update set current_org = excluded.current_org;
  return inv.org_id;
end $function$;

do $$
declare f text;
begin
  foreach f in array array['public.create_org(text)', 'public.switch_org(uuid)', 'public.my_orgs()',
                           'public.invite_members(text[], boolean)', 'public.accept_invite(text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

/* ============================== Access rules ============================== */

grant select, insert, update, delete on public.organizations, public.org_invites to authenticated, service_role;

alter table public.organizations enable row level security;
alter table public.org_invites enable row level security;

create policy organizations_read on public.organizations for select to authenticated
  using (id = (select private.current_org()));
create policy organizations_admin_update on public.organizations for update to authenticated
  using (id = (select private.current_org()) and private.is_admin())
  with check (id = (select private.current_org()) and private.is_admin());

create policy org_invites_admin_read on public.org_invites for select to authenticated using (private.is_admin());
create policy org_invites_admin_delete on public.org_invites for delete to authenticated using (private.is_admin());

-- The fence: on top of every other rule, a row is only reachable from its own org.
do $$
declare t text;
begin
  foreach t in array array['members','items','time_entries','activity','audit_log','client_access','clock_beats','holidays','notifications','snapshots','org_invites'] loop
    execute format('create policy org_fence on public.%I as restrictive for all to authenticated
      using (org_id = (select private.current_org())) with check (org_id = (select private.current_org()))', t);
  end loop;
end $$;

-- Storage: admins only reach files that belong to their own org.
drop policy "snapshots: admin read" on storage.objects;
drop policy "snapshots: admin delete" on storage.objects;
create policy "snapshots: admin read" on storage.objects for select to authenticated
  using ((bucket_id = 'snapshots'::text) and private.is_admin() and private.file_in_my_org(name));
create policy "snapshots: admin delete" on storage.objects for delete to authenticated
  using ((bucket_id = 'snapshots'::text) and private.is_admin() and private.file_in_my_org(name));

drop policy "avatars: delete own or admin" on storage.objects;
drop policy "avatars: list own or admin" on storage.objects;
create policy "avatars: delete own or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'avatars'::text) and (((storage.foldername(name))[1] = ((select auth.uid()))::text)
    or (private.is_admin() and private.avatar_in_my_org(name))));
create policy "avatars: list own or admin" on storage.objects for select to authenticated
  using ((bucket_id = 'avatars'::text) and (((storage.foldername(name))[1] = ((select auth.uid()))::text)
    or (private.is_admin() and private.avatar_in_my_org(name))));

drop policy "attachments: delete own or admin" on storage.objects;
create policy "attachments: delete own or admin" on storage.objects for delete to authenticated
  using ((bucket_id = 'attachments'::text) and ((owner_id = ((select auth.uid()))::text)
    or (private.is_admin() and private.can_see_attachment(name))));
