begin;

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

commit;
