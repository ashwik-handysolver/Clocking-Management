-- One running timer per person across all their organizations.
-- one_running_timer (unique on member_id) only covers one org, because each org has its own member row.
-- This trigger refuses a running entry while the same login has one running in another org.

create or replace function private.one_timer_per_person()
returns trigger
language plpgsql
security definer -- sees the person's entries in their other orgs, which RLS hides
set search_path = ''
as $$
declare
  v_user uuid;
  v_org text;
begin
  if new.end_at is not null then
    return new;
  end if;

  select m.auth_user_id into v_user
  from public.members m
  where m.org_id = new.org_id and m.id = new.member_id;
  if v_user is null then
    return new; -- not linked to a login
  end if;

  -- Two tabs starting at once, in different orgs: one waits for the other.
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));

  select o.name into v_org
  from public.time_entries e
  join public.members m on m.org_id = e.org_id and m.id = e.member_id
  join public.organizations o on o.id = e.org_id
  where m.auth_user_id = v_user
    and e.end_at is null
    and e.org_id <> new.org_id
  limit 1;

  if v_org is not null then
    raise exception 'You''re clocked in to %', v_org using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke all on function private.one_timer_per_person() from public, anon, authenticated;

-- For the app: the org where you're clocked in, if it isn't the one you're in now (else null).
create or replace function public.running_elsewhere()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select o.name
  from public.time_entries e
  join public.members m on m.org_id = e.org_id and m.id = e.member_id
  join public.organizations o on o.id = e.org_id
  where m.auth_user_id = (select auth.uid())
    and e.end_at is null
    and e.org_id is distinct from private.current_org()
  limit 1;
$$;

revoke all on function public.running_elsewhere() from public, anon;
grant execute on function public.running_elsewhere() to authenticated;

drop trigger if exists one_timer_per_person on public.time_entries;
create trigger one_timer_per_person
  before insert or update of end_at, member_id on public.time_entries
  for each row execute function private.one_timer_per_person();
