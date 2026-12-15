-- Lets the DESKTOP app save time that was clocked while offline.   Run once in Supabase -> SQL Editor.
-- (Safe to run again: it replaces the two functions below. Nothing else is touched.)
--
-- It only ADDS two functions. The web app never calls them, so the web flow is untouched.
-- Until this is run, the desktop app still works but behaves like the web app (it can't back-date offline time).
--
-- Why it's needed: the database only accepts a clock-in that starts "now", and once an entry has ended it can't be
-- changed by its owner. Time worked offline is, by nature, in the past, so the app sends it here instead.
--
-- Time sent from a user's own computer can never be trusted blindly, so these rules are enforced HERE, in the
-- database, where the user can't edit them:
--
--   desktop_sync_entry
--     * only YOUR OWN time, on a subtask you are assigned to;
--     * end not before start, not in the future (2 min clock tolerance);
--     * one entry is at most 16 hours, and at most 16 hours in any rolling 24 hours;
--     * must be synced within 48 hours of when it happened (older time: ask the admin to log it manually);
--     * never overlaps another of your entries (running or finished);
--     * safe to repeat: an entry it already has is left alone, so there are never duplicates;
--     * an ended entry is never altered; a running one can only be stopped;
--     * the entry is labelled source = 'offline' (falls back to 'timer' if the column only allows that), and every
--       one is written to the change history ("Synced offline time ..."), including a note if the computer's clock
--       was more than 2 minutes away from the server's.
--
--   desktop_verify_entry   (called by the app once the screenshots of that clocking are uploaded)
--     * counts the clocking's screenshots and compares them with how many its project's interval implies;
--     * writes the result to the change history: "Offline time check passed ..." or "NEEDS REVIEW: ...".
--       The admin sees these next to the entry, so time without matching screenshots stands out.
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
end $$;

revoke execute on function public.desktop_sync_entry(jsonb) from public, anon;
grant execute on function public.desktop_sync_entry(jsonb) to authenticated;


create or replace function public.desktop_verify_entry(p_entry text) returns jsonb
  language plpgsql security definer
  set search_path to ''
as $$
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
  -- Only clockings that were saved through desktop_sync_entry, and only once.
  if not exists (select 1 from public.audit_log where id = 'off-' || p_entry) then return jsonb_build_object('status', 'skip'); end if;
  if exists (select 1 from public.audit_log where id = 'offv-' || p_entry) then return jsonb_build_object('status', 'checked'); end if;

  -- The screenshot interval of the project this subtask belongs to (2 minutes when it has none).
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
  -- Counted by time, not by clocking id: screenshots taken offline are filed under the clocking that was
  -- running when they were taken, which can be the one this entry continues.
  select count(*) into shots from public.snapshots
    where member_id::text = me and taken_at >= t.start_at - interval '1 minute' and taken_at <= t.end_at + interval '1 minute';

  -- Fewer than half the screenshots that the length of the clocking implies needs a look.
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
end $$;

revoke execute on function public.desktop_verify_entry(text) from public, anon;
grant execute on function public.desktop_verify_entry(text) to authenticated;

commit;

-- To undo: drop function public.desktop_sync_entry(jsonb); drop function public.desktop_verify_entry(text);
-- (nothing else was changed)
