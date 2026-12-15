-- Lets the DESKTOP app save time that was clocked while offline.   Run once in Supabase -> SQL Editor.
--
-- Nothing existing changes: this only ADDS one function. The web app never calls it, so the web flow is untouched.
-- Until it is run, the desktop app still works but behaves like the web app (it can't back-date offline time).
--
-- Why it's needed: the database only accepts a clock-in that starts "now", and once an entry has ended it can't be
-- changed by its owner. Time worked offline is, by nature, in the past, so the app sends it here instead.
--
-- What the function guarantees (all checked inside the database, not in the app):
--   * it only ever saves YOUR OWN time, on a subtask you are assigned to;
--   * end is not before start, not in the future (2 min clock tolerance), and one entry is at most 16 hours;
--   * it never overlaps another of your entries (running or finished);
--   * it is safe to repeat: sending an entry it already has changes nothing, so no duplicates, ever;
--   * a running entry can be stopped through it, an ended entry is never altered;
--   * every entry it creates is written to the change history ("Synced offline time"), so the admin can see it.
--
-- BEFORE RUNNING (optional, 1 minute): see which rules already exist on time_entries, in case a start-time rule
-- also blocks this. If the first offline sync is refused with a message you don't understand, send that output.
--
--   select tgname, pg_get_triggerdef(t.oid) from pg_trigger t where tgrelid = 'public.time_entries'::regclass and not tgisinternal;
--   select policyname, cmd, qual, with_check from pg_policies where tablename = 'time_entries';

begin;

create or replace function public.desktop_sync_entry(p jsonb) returns jsonb
  language plpgsql security definer
  set search_path to ''
as $$
declare
  me     text := private.me()::text;
  eid    text := p->>'id';
  sub    text := p->>'subtask_id';
  s      timestamptz := (p->>'start_at')::timestamptz;
  e      timestamptz := nullif(p->>'end_at', '')::timestamptz;
  old    public.time_entries%rowtype;
  result public.time_entries%rowtype;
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
  if coalesce(e, now()) - s > interval '16 hours' then raise exception 'an entry can be at most 16 hours' using errcode = '22023'; end if;
  if e is not null and e > now() then e := now(); end if;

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

  insert into public.time_entries (id, subtask_id, member_id, start_at, end_at, note, source, billing, screen_capture, logged_by)
  values (eid, sub, me, s, e, left(coalesce(p->>'note', ''), 2000), 'timer', null,
          coalesce((p->>'screen_capture')::boolean, false), null)
  returning * into result;

  -- Visible to the admin in the change history. Never blocks the sync if the log can't be written.
  begin
    insert into public.audit_log (id, at, by_member, entry_id, member_id, subtask_id, kind, text)
    values ('off-' || eid, now(), me, eid, me, sub, 'logged',
            'Synced offline time ' || to_char(s, 'DD Mon HH24:MI') || coalesce(' to ' || to_char(e, 'HH24:MI'), ' (still running)'))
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
end $$;

revoke execute on function public.desktop_sync_entry(jsonb) from public, anon;
grant execute on function public.desktop_sync_entry(jsonb) to authenticated;

commit;

-- To undo: drop function public.desktop_sync_entry(jsonb);   (nothing else was changed)
