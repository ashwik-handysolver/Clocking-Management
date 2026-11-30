-- Lets team members write a note on their own time entry (My work → Notes).
--
-- Run once in Supabase → SQL Editor. Until then the app keeps notes read-only for members.
--
-- What changes: private.guard_entry() put a member's note back to its old value on every update. Now a
-- member may change the note, and only the note, on their own entry while it runs and for 12 hours after
-- it ends. Every other rule is unchanged (who, when, which subtask, billing, stopping).
--
-- Before running: clients with portal access can already read the time_entries rows of their own work,
-- and that includes the note column. The portal doesn't show notes, but someone technical could read them.

begin;

create or replace function private.guard_entry() returns trigger
  language plpgsql security definer
  set search_path to ''
as $$
begin
  if private.is_admin() then return new; end if;
  if tg_op = 'INSERT' then
    new.billing := null; new.logged_by := null;
    return new;
  end if;
  -- A member's own note: while the entry runs, and for 12 hours after it ends.
  if old.member_id = private.me() and (old.end_at is null or old.end_at > now() - interval '12 hours') then
    new.note := left(coalesce(new.note, ''), 2000);
  else
    new.note := old.note;
  end if;
  -- Everything else stays as it was, except a running timer may be stopped (at a time between its start and now).
  new.member_id := old.member_id; new.source := old.source; new.billing := old.billing;
  new.subtask_id := old.subtask_id; new.start_at := old.start_at;
  new.screen_capture := old.screen_capture; new.logged_by := old.logged_by;
  if old.end_at is not null then
    new.end_at := old.end_at;
  elsif new.end_at is not null then
    new.end_at := least(greatest(new.end_at, old.start_at), now());
  end if;
  return new;
end $$;

-- The app asks this to know whether members may write notes.
create or replace function public.member_notes_enabled() returns boolean
  language sql stable
  set search_path to ''
as $$ select true $$;
revoke execute on function public.member_notes_enabled() from public, anon;
grant execute on function public.member_notes_enabled() to authenticated;

commit;

-- To undo: drop function public.member_notes_enabled(); then restore the old guard by replacing the
-- "A member's own note" block above with:  new.note := old.note;
