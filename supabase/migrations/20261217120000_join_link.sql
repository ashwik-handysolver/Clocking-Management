-- People join an organization through its join link (or the same link as a QR code), not by email invite.
-- One link per org; an admin can replace it, which stops the old link (and QR) from working.
-- Joining through the link makes you a team member; an admin can make you an admin afterwards.
-- Email invites already sent keep working until they expire.

create table private.org_join_links (
  org_id uuid primary key references public.organizations(id) on delete cascade,
  token text not null unique default encode(extensions.gen_random_bytes(24), 'hex'),
  created_at timestamptz not null default now()
);
revoke all on private.org_join_links from public, anon, authenticated;

-- Admin: the current org's join token. p_new: replace it with a fresh one.
create or replace function public.org_join_token(p_new boolean default false)
 returns text language plpgsql security definer set search_path to ''
as $function$
declare
  o uuid := private.current_org();
  t text;
begin
  if not private.is_admin() then raise exception 'Only an admin can see the join link'; end if;
  if p_new then
    delete from private.org_join_links where org_id = o;
  end if;
  insert into private.org_join_links (org_id) values (o) on conflict (org_id) do nothing;
  select token into t from private.org_join_links where org_id = o;
  return t;
end $function$;

-- Join the org a join link is for (as a team member), and switch to it.
create or replace function public.join_org(p_token text)
 returns uuid language plpgsql security definer set search_path to ''
as $function$
declare
  uid uuid := auth.uid();
  o uuid;
  u auth.users;
begin
  if uid is null then raise exception 'Sign in first'; end if;
  select org_id into o from private.org_join_links where token = p_token;
  if o is null then raise exception 'This link no longer works'; end if;
  select * into u from auth.users where id = uid;
  if u.email_confirmed_at is null then raise exception 'Confirm your email first'; end if;

  if not exists (select 1 from public.members where org_id = o and auth_user_id = uid) then
    if exists (select 1 from public.client_access where org_id = o and auth_user_id = uid) then
      raise exception 'This email has client access to this organization';
    end if;
    -- A person removed earlier (or added by email) comes back as the same member.
    insert into public.members (id, org_id, auth_user_id, name, email, color, is_admin)
    values ('m-' || replace(gen_random_uuid()::text, '-', ''), o, uid,
      coalesce(nullif(trim(u.raw_user_meta_data->>'name'), ''), split_part(u.email, '@', 1)),
      u.email, private.random_color(), false)
    on conflict (org_id, email) do update
      set auth_user_id = excluded.auth_user_id, removed_at = null
      where public.members.auth_user_id is null;
    if not exists (select 1 from public.members where org_id = o and auth_user_id = uid) then
      raise exception 'This email is already used in this organization';
    end if;
  end if;

  insert into private.user_state (user_id, current_org) values (uid, o)
    on conflict (user_id) do update set current_org = excluded.current_org;
  return o;
end $function$;

revoke execute on function public.org_join_token(boolean) from public, anon;
grant execute on function public.org_join_token(boolean) to authenticated, service_role;
revoke execute on function public.join_org(text) from public, anon;
grant execute on function public.join_org(text) to authenticated, service_role;

-- The app no longer invites by email. public.invite_members stays until every running copy of the app
-- has this version (older copies still call it); drop it then.
